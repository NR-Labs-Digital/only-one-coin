import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  supervisionAssignments,
  supervisionForms,
  supervisionScores,
  supervisions,
  teachers,
} from "@ooc/db";
import {
  SupervisionAlreadyRecordedError,
  type ISupervisionRepository,
  type SupervisableModuleRun,
  type SupervisionArrival,
  type SupervisionDeviceIssue,
  type SupervisionFields,
  type SupervisionForm,
  type SupervisionRecord,
  type WeeklySlot,
} from "@ooc/domain";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { uniqueViolationOf } from "@/infra/persistence/document/DrizzleIssuedDocumentRepository.js";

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
    page: number;
    pageSize: number;
  }): Promise<{ items: SupervisionRecord[]; total: number }> {
    const where = and(
      isNull(supervisions.deletedAt),
      input.supervisorUserId === null ? undefined : eq(supervisions.supervisorUserId, input.supervisorUserId),
    )!;
    const [items, [totals]] = await Promise.all([
      this.records(where, input.pageSize, (input.page - 1) * input.pageSize),
      this.db.select({ total: count() }).from(supervisions).where(where),
    ]);
    return { items, total: totals?.total ?? 0 };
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
