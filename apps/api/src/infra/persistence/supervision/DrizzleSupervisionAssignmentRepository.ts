import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  enrollments,
  supervisionAssignments,
  teachers,
} from "@ooc/db";
import type {
  AssignableModuleRun,
  AssignableRunFilter,
  AssignedSupervisor,
  BlockWindow,
  ClassGroupStatus,
  ISupervisionAssignmentRepository,
  Role,
  StaffAccountRef,
  WeeklySlot,
} from "@ooc/domain";
import { and, asc, count, desc, eq, exists, inArray, isNull, ne, not, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";

/**
 * Supervision assignments (OOC-169). A change adds the missing live rows and
 * retires the live ones to remove, with one audit entry — ids only — in the
 * same transaction. Better Auth's "user" is read with raw SQL, as
 * ListStaffQuery does.
 */

/** A run can be assigned while it lives in a class group that is not closed, retired, erased or demo. */
const assignable: SQL = and(
  isNull(classGroupModules.deletedAt),
  ne(classGroups.status, "closed"),
  isNull(classGroups.deletedAt),
  isNull(classGroups.erasedAt),
  eq(classGroups.isDemo, false),
)!;

const liveAssignment = (supervisorUserId?: string): SQL =>
  and(
    eq(supervisionAssignments.classGroupModuleId, classGroupModules.id),
    isNull(supervisionAssignments.deletedAt),
    supervisorUserId === undefined ? undefined : eq(supervisionAssignments.supervisorUserId, supervisorUserId),
  )!;

const teacherName = sql<string | null>`case when ${teachers.id} is null then null else ${teachers.firstName} || ' ' || ${teachers.lastName} end`;

const studentCount = sql<number>`(
  select count(*)::int from ${enrollments} e
  where e.class_group_module_id = ${classGroupModules.id}
    and e.seat_status = 'confirmed'
    and e.deleted_at is null
)`;

/** `HH:MM` of a slot field, in minutes. */
const slotMinutes = (field: "startTime" | "endTime") =>
  sql`(split_part(s.value->>${field}, ':', 1)::int * 60 + split_part(s.value->>${field}, ':', 2)::int)`;

/** Some slot of the run occupies the block — `slotInBlockWindow` in SQL. */
function inBlock(window: BlockWindow): SQL {
  const twiceStart = sql`(2 * ${slotMinutes("startTime")})`;
  const afterLower = window.twiceAfter === null ? sql`true` : sql`${twiceStart} > ${window.twiceAfter}`;
  const atMostUpper = window.twiceAtMost === null ? sql`true` : sql`${twiceStart} <= ${window.twiceAtMost}`;
  return sql`exists (
    select 1 from jsonb_array_elements(${classGroupModules.slots}) s
    where case when ${afterLower} then ${atMostUpper} else ${window.minutes} < ${slotMinutes("endTime")} end
  )`;
}

interface StaffRow extends Record<string, unknown> {
  userId: string;
  name: string;
  email: string;
  role: Role;
  profileId: string | null;
}

/** Live staff: not a student or guardian, not banned, not erased, not a demo teacher's account. */
const liveStaff = sql`
  u."role" not in ('student', 'guardian')
  and u."deletedAt" is null
  and not coalesce(u."banned", false)
  and not exists (select 1 from "teachers" t where t."user_id" = u."id" and t."is_demo")
`;

export class DrizzleSupervisionAssignmentRepository implements ISupervisionAssignmentRepository {
  constructor(private readonly db: Db) {}

  async staffAccounts(): Promise<StaffAccountRef[]> {
    const result = await this.db.execute<StaffRow>(sql`
      select u."id" as "userId", u."name" as "name", u."email" as "email", u."role" as "role", u."profile_id" as "profileId"
      from "user" u
      where ${liveStaff}
    `);
    return result.rows.map(toAccount);
  }

  async staffAccount(userId: string): Promise<StaffAccountRef | null> {
    const result = await this.db.execute<StaffRow>(sql`
      select u."id" as "userId", u."name" as "name", u."email" as "email", u."role" as "role", u."profile_id" as "profileId"
      from "user" u
      where u."id" = ${userId} and ${liveStaff}
    `);
    const [row] = result.rows;
    return row ? toAccount(row) : null;
  }

  async assignableRuns(filter: AssignableRunFilter): Promise<{ items: AssignableModuleRun[]; total: number }> {
    const where = and(
      assignable,
      filter.periodId === undefined ? undefined : eq(classGroups.academicPeriodId, filter.periodId),
      filter.teacherId === undefined ? undefined : eq(classGroupModules.teacherId, filter.teacherId),
      filter.supervisorUserId === undefined
        ? undefined
        : exists(this.db.select({ one: sql`1` }).from(supervisionAssignments).where(liveAssignment(filter.supervisorUserId))),
      filter.unassigned ? not(exists(this.db.select({ one: sql`1` }).from(supervisionAssignments).where(liveAssignment()))) : undefined,
      filter.block === undefined ? undefined : inBlock(filter.block),
    )!;

    const base = () =>
      this.db
        .select({
          classGroupModuleId: classGroupModules.id,
          classGroupId: classGroups.id,
          classGroupCode: classGroups.code,
          classGroupStatus: classGroups.status,
          courseName: courses.name,
          periodId: academicPeriods.id,
          periodName: academicPeriods.name,
          teacherId: teachers.id,
          teacherName,
          module: classGroupModules.module,
          fullCourse: classGroupModules.fullCourse,
          slots: classGroupModules.slots,
          studentCount,
        })
        .from(classGroupModules)
        .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
        .innerJoin(courses, eq(courses.id, classGroups.courseId))
        .innerJoin(academicPeriods, eq(academicPeriods.id, classGroups.academicPeriodId))
        .leftJoin(teachers, eq(teachers.id, classGroupModules.teacherId));

    const [rows, [totals]] = await Promise.all([
      base()
        .where(where)
        .orderBy(desc(academicPeriods.startsOn), asc(classGroups.code), asc(classGroupModules.module), asc(classGroupModules.id))
        .limit(filter.pageSize)
        .offset((filter.page - 1) * filter.pageSize),
      this.db
        .select({ total: count() })
        .from(classGroupModules)
        .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
        .where(where),
    ]);

    const supervisorsOf = await this.supervisorsOf(rows.map((row) => row.classGroupModuleId));
    return {
      total: totals?.total ?? 0,
      items: rows.map((row) => ({
        ...row,
        classGroupStatus: row.classGroupStatus as ClassGroupStatus,
        slots: row.slots as WeeklySlot[],
        supervisors: supervisorsOf.get(row.classGroupModuleId) ?? [],
      })),
    };
  }

  async assignableRunIds(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .select({ id: classGroupModules.id })
      .from(classGroupModules)
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .where(and(assignable, inArray(classGroupModules.id, ids)));
    return new Set(rows.map((row) => row.id));
  }

  async change(input: {
    actorId: string;
    supervisorUserId: string;
    add: string[];
    remove: string[];
  }): Promise<{ added: string[]; removed: string[] }> {
    return this.db.transaction(async (tx) => {
      const added =
        input.add.length === 0
          ? []
          : (
              await tx
                .insert(supervisionAssignments)
                .values(
                  [...new Set(input.add)].map((classGroupModuleId) => ({
                    supervisorUserId: input.supervisorUserId,
                    classGroupModuleId,
                    assignedByUserId: input.actorId,
                  })),
                )
                // A pair already live — or a concurrent request that got there first — is not an error.
                .onConflictDoNothing({
                  target: [supervisionAssignments.supervisorUserId, supervisionAssignments.classGroupModuleId],
                  where: isNull(supervisionAssignments.deletedAt),
                })
                .returning({ id: supervisionAssignments.classGroupModuleId })
            ).map((row) => row.id);
      const removed =
        input.remove.length === 0
          ? []
          : (
              await tx
                .update(supervisionAssignments)
                .set({ deletedAt: new Date(), updatedAt: new Date() })
                .where(
                  and(
                    eq(supervisionAssignments.supervisorUserId, input.supervisorUserId),
                    inArray(supervisionAssignments.classGroupModuleId, input.remove),
                    isNull(supervisionAssignments.deletedAt),
                  ),
                )
                .returning({ id: supervisionAssignments.classGroupModuleId })
            ).map((row) => row.id);
      if (added.length > 0 || removed.length > 0) {
        await tx.insert(auditLog).values({
          actorId: input.actorId,
          action: "supervision.assignment.changed",
          targetId: input.supervisorUserId,
          metadata: { supervisorUserId: input.supervisorUserId, added, removed },
        });
      }
      return { added, removed };
    });
  }

  /** The live supervisors of each run, by name; `eligible` is the use case's to set. */
  private async supervisorsOf(runIds: string[]): Promise<Map<string, AssignedSupervisor[]>> {
    const byRun = new Map<string, AssignedSupervisor[]>();
    if (runIds.length === 0) return byRun;
    const result = await this.db.execute<StaffRow & { classGroupModuleId: string; active: boolean }>(sql`
      select a.class_group_module_id as "classGroupModuleId", u."id" as "userId", u."name" as "name",
             u."email" as "email", u."role" as "role", u."profile_id" as "profileId",
             (u."deletedAt" is null and not coalesce(u."banned", false)) as "active"
      from ${supervisionAssignments} a
      join "user" u on u."id" = a.supervisor_user_id
      where a.deleted_at is null and a.class_group_module_id in (${sql.join(
        runIds.map((id) => sql`${id}`),
        sql`, `,
      )})
      order by u."name", u."id"
    `);
    for (const row of result.rows) {
      const list = byRun.get(row.classGroupModuleId) ?? [];
      list.push({
        userId: row.userId,
        name: row.name,
        role: row.role,
        profileId: row.profileId,
        active: row.active,
        eligible: true,
      });
      byRun.set(row.classGroupModuleId, list);
    }
    return byRun;
  }
}

function toAccount(row: StaffRow): StaffAccountRef {
  return { userId: row.userId, name: row.name, email: row.email, role: row.role, profileId: row.profileId };
}
