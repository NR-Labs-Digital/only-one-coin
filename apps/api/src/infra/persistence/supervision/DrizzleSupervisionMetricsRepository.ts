import { auditLog, platformSettings, supervisionForms, supervisionMonthAnalyses, supervisionScores, supervisions, teachers } from "@ooc/db";
import type {
  ISupervisionMetricsRepository,
  MetricsActivityInput,
  MetricsLineInput,
  MetricsRules,
  MetricsSupervisionInput,
  MonthAnalysisField,
  MonthAnalysisFields,
  StoredMonthAnalysis,
  WeeklySlot,
} from "@ooc/domain";
import { and, asc, eq, gte, inArray, isNull, lt, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { monthRange } from "./monthRange.js";

/**
 * The supervision metrics panel (OOC-175): the month's live supervisions of
 * non-demo teachers (by class day) with their ratings and form version, the
 * per-supervisor activity of the trend, a supervisor's list, the month's
 * analysis and the institutional percentage in platform_settings. Every
 * write carries its audit entry in the same transaction — the month and the
 * names of the fields, never the text.
 */

const teacherName = sql<string>`${teachers.firstName} || ' ' || ${teachers.lastName}`;
const supervisorName = sql<string | null>`(select u."name" from "user" u where u.id = ${supervisions.supervisorUserId})`;
const analysisUpdatedByName = sql<
  string | null
>`(select u."name" from "user" u where u.id = ${supervisionMonthAnalyses.updatedByUserId})`;

/** The audit target of a settings change: the settings row has no id of its own (as `supervision_blocks`). */
const SETTINGS_TARGET = "supervision_metrics_settings";

/** Live supervisions of non-demo teachers whose class day falls in [from, to). */
const liveInRange = (from: string, to: string): SQL =>
  and(isNull(supervisions.deletedAt), eq(teachers.isDemo, false), gte(supervisions.sessionDate, from), lt(supervisions.sessionDate, to))!;

export class DrizzleSupervisionMetricsRepository implements ISupervisionMetricsRepository {
  constructor(private readonly db: Db) {}

  async rules(): Promise<MetricsRules> {
    const [row] = await this.db
      .select({
        scoreThreshold: platformSettings.riskScoreThreshold,
        institutionalPercent: platformSettings.supervisionInstitutionalPercent,
      })
      .from(platformSettings)
      .limit(1);
    // No fallback that looks real (CLAUDE.md §5): the row is seeded by 0014.
    if (!row) throw new Error("platform_settings row is missing: the metrics rules cannot be read.");
    return row;
  }

  async monthSupervisions(month: string): Promise<MetricsSupervisionInput[]> {
    const [from, to] = monthRange(month);
    const rows = await this.db
      .select({
        id: supervisions.id,
        teacherId: supervisions.teacherId,
        teacherName,
        supervisorUserId: supervisions.supervisorUserId,
        supervisorName,
        module: supervisions.module,
        fullCourse: supervisions.fullCourse,
        sessionDate: supervisions.sessionDate,
        positiveNotes: supervisions.positiveNotes,
        improvementNotes: supervisions.improvementNotes,
        formId: supervisions.formId,
        formCreatedAt: supervisionForms.createdAt,
        formGroups: supervisionForms.criteria,
      })
      .from(supervisions)
      .innerJoin(teachers, eq(teachers.id, supervisions.teacherId))
      .innerJoin(supervisionForms, eq(supervisionForms.id, supervisions.formId))
      .where(liveInRange(from, to))
      .orderBy(asc(supervisions.sessionDate), asc(supervisions.createdAt), asc(supervisions.id));
    if (rows.length === 0) return [];

    const scoreRows = await this.db
      .select({
        supervisionId: supervisionScores.supervisionId,
        key: supervisionScores.criterionKey,
        score: supervisionScores.score,
      })
      .from(supervisionScores)
      .where(
        inArray(
          supervisionScores.supervisionId,
          rows.map((row) => row.id),
        ),
      );
    const scores = new Map<string, Record<string, number>>();
    for (const row of scoreRows) {
      const forSupervision = scores.get(row.supervisionId) ?? {};
      forSupervision[row.key] = row.score;
      scores.set(row.supervisionId, forSupervision);
    }
    return rows.map((row) => ({ ...row, scores: scores.get(row.id) ?? {} }));
  }

  async activity(input: { fromMonth: string; toMonth: string; supervisorUserId?: string }): Promise<MetricsActivityInput[]> {
    const [from] = monthRange(input.fromMonth);
    const [, to] = monthRange(input.toMonth);
    const conditions = [liveInRange(from, to)];
    if (input.supervisorUserId !== undefined) conditions.push(eq(supervisions.supervisorUserId, input.supervisorUserId));
    return this.db
      .select({
        supervisorUserId: supervisions.supervisorUserId,
        supervisorName,
        sessionDate: supervisions.sessionDate,
        positiveNotes: supervisions.positiveNotes,
        improvementNotes: supervisions.improvementNotes,
      })
      .from(supervisions)
      .innerJoin(teachers, eq(teachers.id, supervisions.teacherId))
      .where(and(...conditions))
      .orderBy(asc(supervisions.sessionDate), asc(supervisions.createdAt), asc(supervisions.id));
  }

  async supervisorLines(input: { month: string; supervisorUserId: string }): Promise<MetricsLineInput[]> {
    const [from, to] = monthRange(input.month);
    const rows = await this.db
      .select({
        id: supervisions.id,
        sessionDate: supervisions.sessionDate,
        teacherName,
        module: supervisions.module,
        fullCourse: supervisions.fullCourse,
        slots: supervisions.slots,
        positiveNotes: supervisions.positiveNotes,
        improvementNotes: supervisions.improvementNotes,
      })
      .from(supervisions)
      .innerJoin(teachers, eq(teachers.id, supervisions.teacherId))
      .where(and(liveInRange(from, to), eq(supervisions.supervisorUserId, input.supervisorUserId)))
      .orderBy(asc(supervisions.sessionDate), asc(supervisions.createdAt), asc(supervisions.id));
    return rows.map((row) => ({ ...row, slots: row.slots as WeeklySlot[] }));
  }

  async analysis(month: string): Promise<StoredMonthAnalysis | null> {
    const [row] = await this.db
      .select({
        month: supervisionMonthAnalyses.month,
        mainMessage: supervisionMonthAnalyses.mainMessage,
        conclusions: supervisionMonthAnalyses.conclusions,
        problems: supervisionMonthAnalyses.problems,
        actions: supervisionMonthAnalyses.actions,
        decisions: supervisionMonthAnalyses.decisions,
        updatedAt: supervisionMonthAnalyses.updatedAt,
        updatedByName: analysisUpdatedByName,
      })
      .from(supervisionMonthAnalyses)
      .where(eq(supervisionMonthAnalyses.month, month))
      .limit(1);
    return row ?? null;
  }

  async saveAnalysis(input: {
    actorId: string;
    month: string;
    fields: MonthAnalysisFields;
    changed: MonthAnalysisField[];
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(supervisionMonthAnalyses)
        .values({ month: input.month, ...input.fields, updatedByUserId: input.actorId })
        .onConflictDoUpdate({
          target: supervisionMonthAnalyses.month,
          set: { ...input.fields, updatedByUserId: input.actorId, updatedAt: sql`now()` },
        })
        .returning({ id: supervisionMonthAnalyses.id });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.month_analysis_updated",
        targetId: row!.id,
        metadata: { month: input.month, fields: input.changed },
      });
    });
  }

  async updateInstitutionalPercent(input: { actorId: string; institutionalPercent: number }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(platformSettings)
        .values({ id: true, supervisionInstitutionalPercent: input.institutionalPercent, updatedBy: input.actorId })
        .onConflictDoUpdate({
          target: platformSettings.id,
          set: { supervisionInstitutionalPercent: input.institutionalPercent, updatedBy: input.actorId, updatedAt: sql`now()` },
        });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.metrics_settings_updated",
        targetId: SETTINGS_TARGET,
        metadata: { fields: ["institutionalPercent"] },
      });
    });
  }
}
