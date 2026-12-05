import {
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  enrollments,
  outbox,
  platformSettings,
  studentSurveyForms,
  studentSurveyResponses,
  studentSurveyScores,
  students,
  teachers,
} from "@ooc/db";
import {
  StudentSurveyAlreadyAnsweredError,
  type EmailNotification,
  type IStudentSurveyRepository,
  type PortalSurveyCandidate,
  type SurveyAnswer,
  type SurveyCandidate,
  type SurveyForm,
  type SurveyMetricsResponseInput,
  type SurveyRespondent,
  type SurveyRuleField,
  type SurveyRules,
} from "@ooc/domain";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { isUniqueViolation } from "@/infra/db/isUniqueViolation.js";
import { pushStatusFor } from "@/infra/persistence/notification/DrizzleOutboxRepository.js";
import { DrizzleEnrollmentEmailContextLookup } from "@/infra/persistence/enrollment/DrizzleEnrollmentEmailContextLookup.js";
import { pickProfile, profilesOfAccount } from "@/infra/persistence/portal/accountProfiles.js";
import { reachesStudent } from "@/infra/persistence/portal/reachableStudents.js";
import { monthRange } from "@/infra/persistence/supervision/monthRange.js";

/**
 * The students' survey of their teacher (OOC-165): the settings in
 * platform_settings, the versions, the answers and the invitation's outbox
 * rows. Nothing here reads whose an answer is for the panel — the metrics
 * select the teacher and the ratings only.
 */

/** The audit target of a settings change: the settings row has no id of its own (as `supervision_blocks`). */
const SETTINGS_TARGET = "student_survey_settings";

const teacherName = sql<string>`${teachers.firstName} || ' ' || ${teachers.lastName}`;

/** The seat is in this module run now (the `enrollmentInModule` rule, as a join). */
const seatInRun: SQL = or(
  eq(enrollments.classGroupModuleId, classGroupModules.id),
  and(isNull(enrollments.classGroupModuleId), eq(enrollments.classGroupId, classGroupModules.id)),
)!;

/** A confirmed seat in a live run with a teacher, of a live non-demo class group in progress or finished, ending on one of the days. */
function candidateWhere(endDays: string[]): SQL {
  return and(
    inArray(classGroupModules.moduleEndsOn, endDays),
    isNull(classGroupModules.deletedAt),
    isNotNull(classGroupModules.teacherId),
    isNull(classGroups.deletedAt),
    eq(classGroups.isDemo, false),
    inArray(classGroups.status, ["in_progress", "finished"]),
    eq(enrollments.seatStatus, "confirmed"),
    isNull(enrollments.deletedAt),
  )!;
}

/** This window was answered. Written with full table names: see `classGroupModuleSql.ts` on unqualified columns. */
const answered = sql`exists (select 1 from "student_survey_responses" r
        where r."enrollment_id" = "enrollments"."id"
          and r."class_group_module_id" = "class_group_modules"."id"
          and r."module_ends_on" = "class_group_modules"."module_ends_on")`;

const candidateColumns = {
  enrollmentId: enrollments.id,
  studentId: enrollments.studentId,
  classGroupId: enrollments.classGroupId,
  classGroupModuleId: classGroupModules.id,
  moduleEndsOn: classGroupModules.moduleEndsOn,
  teacherId: teachers.id,
  teacherName,
  module: classGroupModules.module,
  fullCourse: classGroupModules.fullCourse,
  courseName: courses.name,
};

type CandidateRow = Omit<SurveyCandidate, "moduleEndsOn"> & { moduleEndsOn: string | null };

const toCandidate = <T extends CandidateRow>(row: T): T & { moduleEndsOn: string } => ({ ...row, moduleEndsOn: row.moduleEndsOn! });

export class DrizzleStudentSurveyRepository implements IStudentSurveyRepository {
  private readonly contexts: DrizzleEnrollmentEmailContextLookup;

  constructor(private readonly db: Db) {
    this.contexts = new DrizzleEnrollmentEmailContextLookup(db);
  }

  async rules(): Promise<SurveyRules> {
    const [row] = await this.db
      .select({
        enabled: platformSettings.studentSurveyEnabled,
        daysBeforeEnd: platformSettings.studentSurveyDaysBeforeEnd,
        openHours: platformSettings.studentSurveyOpenHours,
      })
      .from(platformSettings)
      .limit(1);
    // No fallback that looks real (CLAUDE.md §5): the row is seeded by 0014.
    if (!row) throw new Error("platform_settings row is missing: the survey settings cannot be read.");
    return row;
  }

  async currentForm(): Promise<SurveyForm | null> {
    const [row] = await this.db
      .select({ id: studentSurveyForms.id, version: studentSurveyForms.version, groups: studentSurveyForms.groups })
      .from(studentSurveyForms)
      .orderBy(desc(studentSurveyForms.createdAt), desc(studentSurveyForms.id))
      .limit(1);
    return row ?? null;
  }

  private candidateQuery(where: SQL) {
    return this.db
      .select({ ...candidateColumns, answered: sql<boolean>`${answered}` })
      .from(classGroupModules)
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(teachers, eq(teachers.id, classGroupModules.teacherId))
      .innerJoin(enrollments, and(eq(enrollments.classGroupId, classGroups.id), seatInRun))
      .where(where)
      .orderBy(asc(courses.name), asc(enrollments.id));
  }

  async candidatesOfProfile(input: { userId: string; profileId: string | null; endDays: string[] }): Promise<PortalSurveyCandidate[]> {
    if (input.endDays.length === 0) return [];
    const profile = pickProfile(await profilesOfAccount(this.db, input.userId), input.profileId);
    if (!profile) return [];
    const rows = await this.candidateQuery(and(candidateWhere(input.endDays), inArray(enrollments.studentId, profile.fileIds))!);
    return rows.map(toCandidate);
  }

  async candidateForAccount(input: {
    userId: string;
    enrollmentId: string;
    endDays: string[];
  }): Promise<(SurveyCandidate & { respondent: SurveyRespondent }) | null> {
    if (input.endDays.length === 0) return null;
    const [row] = await this.db
      .select({
        ...candidateColumns,
        // The file's own account is the student; any other account that
        // reaches it is the guardian's (`reachableStudentIdsSql`).
        respondent: sql<SurveyRespondent>`case when ${students.userId} = ${input.userId} then 'student' else 'guardian' end`,
      })
      .from(classGroupModules)
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(teachers, eq(teachers.id, classGroupModules.teacherId))
      .innerJoin(enrollments, and(eq(enrollments.classGroupId, classGroups.id), seatInRun))
      .innerJoin(students, eq(students.id, enrollments.studentId))
      .where(and(candidateWhere(input.endDays), eq(enrollments.id, input.enrollmentId), reachesStudent(input.userId)))
      .limit(1);
    return row ? toCandidate(row) : null;
  }

  async saveAnswer(input: { formId: string; candidate: SurveyCandidate; respondent: SurveyRespondent; answer: SurveyAnswer }): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(studentSurveyResponses)
          .values({
            formId: input.formId,
            enrollmentId: input.candidate.enrollmentId,
            classGroupModuleId: input.candidate.classGroupModuleId,
            teacherId: input.candidate.teacherId,
            module: input.candidate.module,
            fullCourse: input.candidate.fullCourse,
            moduleEndsOn: input.candidate.moduleEndsOn,
            respondent: input.respondent,
            comment: input.answer.comment,
          })
          .returning({ id: studentSurveyResponses.id });
        await tx
          .insert(studentSurveyScores)
          .values(Object.entries(input.answer.scores).map(([itemKey, score]) => ({ responseId: row!.id, itemKey, score })));
      });
    } catch (error) {
      if (isUniqueViolation(error, "student_survey_responses_window_uidx")) throw new StudentSurveyAlreadyAnsweredError();
      throw error;
    }
  }

  async candidates(endDays: string[]): Promise<SurveyCandidate[]> {
    if (endDays.length === 0) return [];
    const rows = await this.candidateQuery(and(candidateWhere(endDays), sql`not ${answered}`)!);
    return rows.map(({ answered: _answered, ...row }) => toCandidate(row));
  }

  findEmailContext(params: { studentId: string; classGroupId: string }) {
    return this.contexts.find(params);
  }

  async queue(emails: EmailNotification[]): Promise<number> {
    const rows = await this.db
      .insert(outbox)
      .values(
        emails.map((email) => ({
          channel: "email",
          templateKey: email.templateKey,
          recipient: email.to,
          locale: email.locale,
          vars: email.vars,
          dedupeKey: email.dedupeKey,
          pushStatus: pushStatusFor(email.templateKey),
        })),
      )
      .onConflictDoNothing({ target: outbox.dedupeKey })
      .returning({ id: outbox.id });
    return rows.length;
  }

  async monthResponses(month: string): Promise<SurveyMetricsResponseInput[]> {
    const [from, to] = monthRange(month);
    const rows = await this.db
      .select({
        id: studentSurveyResponses.id,
        teacherId: studentSurveyResponses.teacherId,
        teacherName,
        groups: studentSurveyForms.groups,
      })
      .from(studentSurveyResponses)
      .innerJoin(teachers, eq(teachers.id, studentSurveyResponses.teacherId))
      .innerJoin(studentSurveyForms, eq(studentSurveyForms.id, studentSurveyResponses.formId))
      .where(
        and(
          eq(teachers.isDemo, false),
          gte(studentSurveyResponses.moduleEndsOn, from),
          lt(studentSurveyResponses.moduleEndsOn, to),
        ),
      )
      .orderBy(asc(studentSurveyForms.createdAt), asc(studentSurveyResponses.id));
    if (rows.length === 0) return [];

    const scores = await this.db
      .select({ responseId: studentSurveyScores.responseId, key: studentSurveyScores.itemKey, score: studentSurveyScores.score })
      .from(studentSurveyScores)
      .where(
        inArray(
          studentSurveyScores.responseId,
          rows.map((row) => row.id),
        ),
      );
    const byResponse = new Map<string, { key: string; score: number }[]>();
    for (const score of scores) {
      const list = byResponse.get(score.responseId) ?? [];
      list.push({ key: score.key, score: score.score });
      byResponse.set(score.responseId, list);
    }
    return rows.map((row) => ({
      teacherId: row.teacherId,
      teacherName: row.teacherName,
      groups: row.groups,
      scores: byResponse.get(row.id) ?? [],
    }));
  }

  async runsWithoutEndDay(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(distinct ${classGroupModules.id})::int` })
      .from(classGroupModules)
      .innerJoin(classGroups, eq(classGroups.id, classGroupModules.classGroupId))
      .innerJoin(enrollments, and(eq(enrollments.classGroupId, classGroups.id), seatInRun))
      .where(
        and(
          isNull(classGroupModules.moduleEndsOn),
          isNull(classGroupModules.deletedAt),
          isNull(classGroups.deletedAt),
          eq(classGroups.isDemo, false),
          eq(classGroups.status, "in_progress"),
          eq(enrollments.seatStatus, "confirmed"),
          isNull(enrollments.deletedAt),
        ),
      );
    return row?.count ?? 0;
  }

  async updateRules(input: { actorId: string; rules: SurveyRules; changed: SurveyRuleField[] }): Promise<void> {
    const values = {
      studentSurveyEnabled: input.rules.enabled,
      studentSurveyDaysBeforeEnd: input.rules.daysBeforeEnd,
      studentSurveyOpenHours: input.rules.openHours,
    };
    await this.db.transaction(async (tx) => {
      await tx
        .insert(platformSettings)
        .values({ id: true, ...values, updatedBy: input.actorId })
        .onConflictDoUpdate({ target: platformSettings.id, set: { ...values, updatedBy: input.actorId, updatedAt: sql`now()` } });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "student_survey.settings_updated",
        targetId: SETTINGS_TARGET,
        metadata: { fields: input.changed },
      });
    });
  }
}
