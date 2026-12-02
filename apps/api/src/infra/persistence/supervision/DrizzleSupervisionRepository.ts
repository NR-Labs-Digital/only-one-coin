import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  enrollments,
  platformSettings,
  supervisionAssignments,
  supervisionForms,
  supervisionScores,
  supervisions,
  teachers,
} from "@ooc/db";
import {
  SupervisionAlreadyRecordedError,
  classroomLinksOf,
  limaDayAndHour,
  type AgendaRun,
  type ClassGroupStatus,
  type ISupervisionRepository,
  type SupervisableModuleRun,
  type SupervisionArrival,
  type SupervisionDeviceIssue,
  type SupervisionFields,
  type SupervisionForm,
  type SupervisionRecord,
  type WeeklySlot,
} from "@ooc/domain";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { uniqueViolationOf } from "@/infra/persistence/document/DrizzleIssuedDocumentRepository.js";
import { monthRange } from "./monthRange.js";

/**
 * Class supervisions (OOC-168). The form version is append-only; a
 * supervision is corrected in place with its ratings replaced, and every
 * write carries its audit entry in the same transaction — ids and field
 * names only, never a rating or a text.
 */

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const teacherName = sql<string>`${teachers.firstName} || ' ' || ${teachers.lastName}`;
const supervisorName = sql<string | null>`(select u."name" from "user" u where u.id = ${supervisions.supervisorUserId})`;

/** A run can be supervised while its class group runs or has just finished, and it has a teacher. */
const supervisable: SQL = and(
  inArray(classGroups.status, ["in_progress", "finished"]),
  isNull(classGroups.deletedAt),
  isNull(classGroups.erasedAt),
  eq(classGroups.isDemo, false),
  isNull(classGroupModules.deletedAt),
  isNotNull(classGroupModules.teacherId),
)!;

/** The default time blocks (OOC-172) — migration 0088's column default; answers only if the settings row is missing. */
const DEFAULT_BLOCKS = ["07:00", "09:30", "11:00", "16:30", "17:45", "19:00", "20:10", "21:20", "22:30"];

const limaDay = (at: Date | null): string | null => (at === null ? null : limaDayAndHour(at).day);

const toForm = (row: typeof supervisionForms.$inferSelect): SupervisionForm => ({
  id: row.id,
  version: row.version,
  groups: row.criteria,
});

export class DrizzleSupervisionRepository implements ISupervisionRepository {
  constructor(private readonly db: Db) {}

  async currentForm(): Promise<SupervisionForm | null> {
    const [row] = await this.db
      .select()
      .from(supervisionForms)
      .orderBy(desc(supervisionForms.createdAt), desc(supervisionForms.id))
      .limit(1);
    return row ? toForm(row) : null;
  }

  async formById(id: string): Promise<SupervisionForm | null> {
    const [row] = await this.db.select().from(supervisionForms).where(eq(supervisionForms.id, id)).limit(1);
    return row ? toForm(row) : null;
  }

  /** Supervisable runs with a live assignment for this supervisor (OOC-169). */
  private runs(supervisorUserId: string, where: SQL) {
    return this.db
      .select({
        classGroupModuleId: classGroupModules.id,
        classGroupId: classGroups.id,
        classGroupCode: classGroups.code,
        courseName: courses.name,
        periodName: academicPeriods.name,
        teacherId: teachers.id,
        teacherName,
        module: classGroupModules.module,
        fullCourse: classGroupModules.fullCourse,
        slots: classGroupModules.slots,
      })
      .from(classGroupModules)
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(academicPeriods, eq(academicPeriods.id, classGroups.academicPeriodId))
      .innerJoin(teachers, eq(teachers.id, classGroupModules.teacherId))
      .innerJoin(
        supervisionAssignments,
        and(
          eq(supervisionAssignments.classGroupModuleId, classGroupModules.id),
          eq(supervisionAssignments.supervisorUserId, supervisorUserId),
          isNull(supervisionAssignments.deletedAt),
        ),
      )
      .where(and(supervisable, where));
  }

  async supervisableRuns(supervisorUserId: string): Promise<SupervisableModuleRun[]> {
    const rows = await this.runs(supervisorUserId, sql`true`).orderBy(asc(teacherName), asc(classGroups.code), asc(classGroupModules.module));
    return rows.map((row) => ({ ...row, classGroupCode: row.classGroupCode, slots: row.slots as WeeklySlot[] }));
  }

  async supervisableRun(classGroupModuleId: string, supervisorUserId: string): Promise<SupervisableModuleRun | null> {
    const [row] = await this.runs(supervisorUserId, eq(classGroupModules.id, classGroupModuleId)).limit(1);
    return row ? { ...row, classGroupCode: row.classGroupCode, slots: row.slots as WeeklySlot[] } : null;
  }

  async create(input: {
    form: SupervisionForm;
    run: SupervisableModuleRun;
    supervisorUserId: string;
    fields: SupervisionFields;
  }): Promise<{ id: string }> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(supervisions)
          .values({
            formId: input.form.id,
            supervisorUserId: input.supervisorUserId,
            classGroupModuleId: input.run.classGroupModuleId,
            teacherId: input.run.teacherId,
            module: input.run.module,
            fullCourse: input.run.fullCourse,
            slots: input.run.slots,
            ...columnsOf(input.fields),
          })
          .returning({ id: supervisions.id });
        const id = row!.id;
        await insertScores(tx, id, input.fields.scores);
        await tx.insert(auditLog).values({
          actorId: input.supervisorUserId,
          action: "supervision.recorded",
          targetId: id,
          metadata: { supervisionId: id, classGroupModuleId: input.run.classGroupModuleId, teacherId: input.run.teacherId },
        });
        return { id };
      });
    } catch (error) {
      if (uniqueViolationOf(error) === "supervisions_supervisor_run_day_uidx") throw new SupervisionAlreadyRecordedError();
      throw error;
    }
  }

  async findById(id: string): Promise<SupervisionRecord | null> {
    const [record] = await this.records(and(eq(supervisions.id, id), isNull(supervisions.deletedAt))!, 1, 0);
    return record ?? null;
  }

  async update(input: { id: string; actorId: string; fields: SupervisionFields; changed: string[] }): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(supervisions)
          .set({ ...columnsOf(input.fields), updatedAt: new Date() })
          .where(and(eq(supervisions.id, input.id), isNull(supervisions.deletedAt)));
        await tx.delete(supervisionScores).where(eq(supervisionScores.supervisionId, input.id));
        await insertScores(tx, input.id, input.fields.scores);
        await tx.insert(auditLog).values({
          actorId: input.actorId,
          action: "supervision.updated",
          targetId: input.id,
          metadata: { supervisionId: input.id, fields: input.changed },
        });
      });
    } catch (error) {
      if (uniqueViolationOf(error) === "supervisions_supervisor_run_day_uidx") throw new SupervisionAlreadyRecordedError();
      throw error;
    }
  }

  async list(input: {
    supervisorUserId: string | null;
    month?: string;
    teacherId?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: SupervisionRecord[]; total: number }> {
    const range = input.month === undefined ? null : monthRange(input.month);
    const where = and(
      isNull(supervisions.deletedAt),
      input.supervisorUserId === null ? undefined : eq(supervisions.supervisorUserId, input.supervisorUserId),
      input.teacherId === undefined ? undefined : eq(supervisions.teacherId, input.teacherId),
      range === null ? undefined : and(gte(supervisions.sessionDate, range[0]), lt(supervisions.sessionDate, range[1])),
    )!;
    const [items, [totals]] = await Promise.all([
      this.records(where, input.pageSize, (input.page - 1) * input.pageSize),
      this.db.select({ total: count() }).from(supervisions).where(where),
    ]);
    return { items, total: totals?.total ?? 0 };
  }

  async agendaRuns(supervisorUserId: string | null): Promise<AgendaRun[]> {
    const studentCount = sql<number>`(
      select count(*)::int from ${enrollments} e
      where e.class_group_module_id = ${classGroupModules.id}
        and e.seat_status = 'confirmed'
        and e.deleted_at is null
    )`;
    const rows = await this.db
      .select({
        run: classGroupModules,
        classGroupCode: classGroups.code,
        classGroupStatus: classGroups.status,
        startsOn: classGroups.startsOn,
        endsOn: classGroups.endsOn,
        courseName: courses.name,
        courseModules: courses.modules,
        teacherId: teachers.id,
        teacherName,
        supervisorUserId: supervisionAssignments.supervisorUserId,
        supervisorName: sql<string>`(select u."name" from "user" u where u.id = ${supervisionAssignments.supervisorUserId})`,
        studentCount,
      })
      .from(supervisionAssignments)
      .innerJoin(classGroupModules, eq(classGroupModules.id, supervisionAssignments.classGroupModuleId))
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(teachers, eq(teachers.id, classGroupModules.teacherId))
      .where(
        and(
          supervisable,
          isNull(supervisionAssignments.deletedAt),
          supervisorUserId === null ? undefined : eq(supervisionAssignments.supervisorUserId, supervisorUserId),
        ),
      )
      .orderBy(asc(classGroups.code), asc(classGroupModules.module), asc(supervisionAssignments.supervisorUserId));
    return rows.map((row) => ({
      classGroupModuleId: row.run.id,
      classGroupCode: row.classGroupCode,
      courseName: row.courseName,
      teacherId: row.teacherId,
      teacherName: row.teacherName,
      module: row.run.module,
      fullCourse: row.run.fullCourse,
      slots: row.run.slots as WeeklySlot[],
      classGroupStatus: row.classGroupStatus as ClassGroupStatus,
      startsOn: limaDay(row.startsOn),
      endsOn: limaDay(row.endsOn),
      moduleEndsOn: row.run.moduleEndsOn,
      studentCount: row.studentCount,
      classroomLinks: classroomLinksOf(row.run, row.courseModules),
      meetUrl: row.run.meetUrl,
      supervisorUserId: row.supervisorUserId,
      supervisorName: row.supervisorName,
    }));
  }

  async supervisionsOn(
    day: string,
    supervisorUserId: string | null,
  ): Promise<{ id: string; supervisorUserId: string; classGroupModuleId: string }[]> {
    return this.db
      .select({
        id: supervisions.id,
        supervisorUserId: supervisions.supervisorUserId,
        classGroupModuleId: supervisions.classGroupModuleId,
      })
      .from(supervisions)
      .where(
        and(
          isNull(supervisions.deletedAt),
          eq(supervisions.sessionDate, day),
          supervisorUserId === null ? undefined : eq(supervisions.supervisorUserId, supervisorUserId),
        ),
      );
  }

  async blocks(): Promise<string[]> {
    const [row] = await this.db.select({ blocks: platformSettings.supervisionBlocks }).from(platformSettings).limit(1);
    return row?.blocks ?? DEFAULT_BLOCKS;
  }

  async setBlocks(input: { actorId: string; blocks: string[] }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(platformSettings)
        .values({ id: true, supervisionBlocks: input.blocks, updatedBy: input.actorId })
        .onConflictDoUpdate({
          target: platformSettings.id,
          set: { supervisionBlocks: input.blocks, updatedBy: input.actorId, updatedAt: sql`now()` },
        });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.settings_updated",
        // The column, as the platform settings' own entries name theirs.
        targetId: "supervision_blocks",
        metadata: { fields: ["blocks"] },
      });
    });
  }

  async retire(input: { id: string; actorId: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisions)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(supervisions.id, input.id), isNull(supervisions.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.retired",
        targetId: input.id,
        metadata: { supervisionId: input.id },
      });
    });
  }

  async teachers(): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: teachers.id, name: teacherName })
      .from(teachers)
      .where(and(eq(teachers.status, "active"), eq(teachers.isDemo, false), isNull(teachers.deletedAt)))
      .orderBy(asc(teacherName));
  }

  /**
   * Every live supervision whose class day falls in the month, of a teacher
   * not marked demo — what the monthly teacher report reads (OOC-174).
   */
  async monthRecords(month: string): Promise<SupervisionRecord[]> {
    const [from, to] = monthRange(month);
    return this.records(
      and(isNull(supervisions.deletedAt), gte(supervisions.sessionDate, from), lt(supervisions.sessionDate, to), eq(teachers.isDemo, false))!,
      100_000,
      0,
    );
  }

  private async records(where: SQL, limit: number, offset: number): Promise<SupervisionRecord[]> {
    const rows = await this.db
      .select({
        supervision: supervisions,
        formVersion: supervisionForms.version,
        formGroups: supervisionForms.criteria,
        supervisorName,
        classGroupId: classGroups.id,
        classGroupCode: classGroups.code,
        courseName: courses.name,
        teacherName,
      })
      .from(supervisions)
      .innerJoin(supervisionForms, eq(supervisionForms.id, supervisions.formId))
      .innerJoin(classGroupModules, eq(classGroupModules.id, supervisions.classGroupModuleId))
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(teachers, eq(teachers.id, supervisions.teacherId))
      .where(where)
      .orderBy(desc(supervisions.sessionDate), desc(supervisions.createdAt), desc(supervisions.id))
      .limit(limit)
      .offset(offset);
    if (rows.length === 0) return [];

    const ratings = await this.db
      .select()
      .from(supervisionScores)
      .where(inArray(supervisionScores.supervisionId, rows.map((row) => row.supervision.id)));
    const scoresOf = new Map<string, Record<string, number>>();
    for (const rating of ratings) {
      const scores = scoresOf.get(rating.supervisionId) ?? {};
      scores[rating.criterionKey] = rating.score;
      scoresOf.set(rating.supervisionId, scores);
    }

    return rows.map(({ supervision: row, ...joined }) => ({
      id: row.id,
      formId: row.formId,
      formVersion: joined.formVersion,
      formGroups: joined.formGroups,
      supervisorUserId: row.supervisorUserId,
      supervisorName: joined.supervisorName,
      classGroupModuleId: row.classGroupModuleId,
      classGroupId: joined.classGroupId,
      classGroupCode: joined.classGroupCode,
      courseName: joined.courseName,
      teacherId: row.teacherId,
      teacherName: joined.teacherName,
      module: row.module,
      fullCourse: row.fullCourse,
      slots: row.slots as WeeklySlot[],
      sessionDate: row.sessionDate,
      sessionNumber: row.sessionNumber,
      studentsConnected: row.studentsConnected,
      classroomCount: row.classroomCount,
      deviceIssues: row.deviceIssues as SupervisionDeviceIssue[],
      arrival: row.arrival as SupervisionArrival,
      requiresFollowUp: row.requiresFollowUp,
      positiveNotes: row.positiveNotes,
      improvementNotes: row.improvementNotes,
      scores: scoresOf.get(row.id) ?? {},
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }
}

function columnsOf(fields: SupervisionFields) {
  return {
    sessionDate: fields.sessionDate,
    sessionNumber: fields.sessionNumber,
    studentsConnected: fields.studentsConnected,
    classroomCount: fields.classroomCount,
    deviceIssues: fields.deviceIssues,
    arrival: fields.arrival,
    requiresFollowUp: fields.requiresFollowUp,
    positiveNotes: fields.positiveNotes,
    improvementNotes: fields.improvementNotes,
  };
}

async function insertScores(tx: Tx, supervisionId: string, scores: Record<string, number>): Promise<void> {
  await tx
    .insert(supervisionScores)
    .values(Object.entries(scores).map(([criterionKey, score]) => ({ supervisionId, criterionKey, score })));
}
