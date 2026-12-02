import {
  auditLog,
  platformSettings,
  supervisionForms,
  supervisionIncidentTypes,
  supervisionIncidents,
  supervisionRiskAdjustments,
  supervisionRiskMonths,
  supervisionRiskResults,
  supervisionScores,
  supervisions,
  teachers,
  type SupervisionFormGroupJson,
} from "@ooc/db";
import {
  SupervisionRiskMonthClosedError,
  riskRank,
  type ISupervisionRiskRepository,
  type RiskAdjustment,
  type RiskCalcNote,
  type RiskClosedMonth,
  type RiskLevel,
  type RiskMonthIncident,
  type RiskMonthSnapshot,
  type RiskRow,
  type RiskRules,
  type RiskTrend,
} from "@ooc/domain";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { isUniqueViolation } from "@/infra/db/isUniqueViolation.js";
import { monthRange } from "./monthRange.js";

/**
 * The risk pyramid (OOC-214): the month's live inputs for the pure rule,
 * the manual adjustments, the closed months and their frozen rows, and the
 * rules in platform_settings. Adjusting and closing take the month's
 * advisory lock, so an adjustment never slips past a concurrent close.
 * Every write carries its audit entry in the same transaction — ids and
 * field names only, never a level or a reason.
 */

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Executor = Db | Tx;

const teacherName = sql<string>`${teachers.firstName} || ' ' || ${teachers.lastName}`;
const adjustedByName = sql<
  string | null
>`(select u."name" from "user" u where u.id = ${supervisionRiskAdjustments.createdByUserId})`;
const closedByName = sql<string | null>`(select u."name" from "user" u where u.id = ${supervisionRiskMonths.closedByUserId})`;

/** The audit target of a rules change: the settings row has no id of its own (as `supervision_blocks`). */
const RULES_TARGET = "supervision_risk_rules";

const flattenCriteria = (groups: SupervisionFormGroupJson[]): { key: string; label: string }[] =>
  groups.flatMap((group) =>
    group.criteria.map((criterion) => ({
      key: criterion.key,
      label: criterion.label,
    })),
  );

const rulesColumns = {
  scoreThreshold: platformSettings.riskScoreThreshold,
  lateModeratePoints: platformSettings.riskLateModeratePoints,
  lateMajorPoints: platformSettings.riskLateMajorPoints,
  followUpPoints: platformSettings.riskFollowUpPoints,
  lowPoints: platformSettings.riskLowPoints,
  mediumPoints: platformSettings.riskMediumPoints,
  highPoints: platformSettings.riskHighPoints,
  respectCriterionKey: platformSettings.riskRespectCriterionKey,
  respectGraveScore: platformSettings.riskRespectGraveScore,
  trendMinSupervisions: platformSettings.riskTrendMinSupervisions,
  trendImprovedFactor: platformSettings.riskTrendImprovedFactor,
  trendWorsenedFactor: platformSettings.riskTrendWorsenedFactor,
  lowerIfImproved: platformSettings.riskLowerIfImproved,
  standoutMinSupervisions: platformSettings.riskStandoutMinSupervisions,
  standoutMinAverage: platformSettings.riskStandoutMinAverage,
};

const rulesValues = (rules: RiskRules) => ({
  riskScoreThreshold: rules.scoreThreshold,
  riskLateModeratePoints: rules.lateModeratePoints,
  riskLateMajorPoints: rules.lateMajorPoints,
  riskFollowUpPoints: rules.followUpPoints,
  riskLowPoints: rules.lowPoints,
  riskMediumPoints: rules.mediumPoints,
  riskHighPoints: rules.highPoints,
  riskRespectCriterionKey: rules.respectCriterionKey,
  riskRespectGraveScore: rules.respectGraveScore,
  riskTrendMinSupervisions: rules.trendMinSupervisions,
  riskTrendImprovedFactor: rules.trendImprovedFactor,
  riskTrendWorsenedFactor: rules.trendWorsenedFactor,
  riskLowerIfImproved: rules.lowerIfImproved,
  riskStandoutMinSupervisions: rules.standoutMinSupervisions,
  riskStandoutMinAverage: rules.standoutMinAverage,
});

const toAdjustment = (row: {
  teacherId: string;
  level: string | null;
  reason: string;
  createdAt: Date;
  createdByName: string | null;
}): RiskAdjustment => ({
  teacherId: row.teacherId,
  level: row.level as RiskLevel | null,
  reason: row.reason,
  createdAt: row.createdAt,
  createdByName: row.createdByName,
});

const adjustmentColumns = {
  teacherId: supervisionRiskAdjustments.teacherId,
  level: supervisionRiskAdjustments.level,
  reason: supervisionRiskAdjustments.reason,
  createdAt: supervisionRiskAdjustments.createdAt,
  createdByName: adjustedByName,
};

// The close transaction deliberately stays READ COMMITTED. Under REPEATABLE READ the snapshot is taken at the
// first statement — this lock call, before it waits — so a close queued behind an in-flight adjustment would
// not see that adjustment once the lock is granted. READ COMMITTED takes a fresh snapshot per statement, so
// every read after the lock sees what the previous holder committed.
async function lockMonth(tx: Tx, month: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`supervision_risk:${month}`}))`);
}

async function isClosed(tx: Executor, month: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: supervisionRiskMonths.id })
    .from(supervisionRiskMonths)
    .where(eq(supervisionRiskMonths.month, month))
    .limit(1);
  return row !== undefined;
}

const MONTH_UNIQUE_INDEX = "supervision_risk_months_month_uidx";

async function readRules(db: Executor): Promise<RiskRules> {
  const [row] = await db.select(rulesColumns).from(platformSettings).limit(1);
  // No fallback that looks real (CLAUDE.md §5): the row is seeded by 0014, and a close must never freeze a constant.
  if (!row) throw new Error("platform_settings row is missing: the risk rules cannot be read.");
  return row;
}

async function readSnapshot(db: Executor, month: string): Promise<RiskMonthSnapshot> {
  const [from, to] = monthRange(month);
  const nonDemo = eq(teachers.isDemo, false);

  // One after another: close() reads this inside its transaction, on one client.
  const supervisionRows = await db
    .select({
      id: supervisions.id,
      teacherId: supervisions.teacherId,
      sessionDate: supervisions.sessionDate,
      createdAt: supervisions.createdAt,
      arrival: supervisions.arrival,
      requiresFollowUp: supervisions.requiresFollowUp,
      groups: supervisionForms.criteria,
    })
    .from(supervisions)
    .innerJoin(teachers, eq(teachers.id, supervisions.teacherId))
    .innerJoin(supervisionForms, eq(supervisionForms.id, supervisions.formId))
    .where(and(isNull(supervisions.deletedAt), nonDemo, gte(supervisions.sessionDate, from), lt(supervisions.sessionDate, to)))
    .orderBy(asc(supervisions.sessionDate), asc(supervisions.createdAt), asc(supervisions.id));
  const incidentRows = await db
    .select({
      teacherId: supervisionIncidents.teacherId,
      points: supervisionIncidents.points,
      grave: supervisionIncidents.grave,
    })
    .from(supervisionIncidents)
    .innerJoin(teachers, eq(teachers.id, supervisionIncidents.teacherId))
    .where(
      and(
        isNull(supervisionIncidents.deletedAt),
        nonDemo,
        gte(supervisionIncidents.incidentDate, from),
        lt(supervisionIncidents.incidentDate, to),
      ),
    )
    .orderBy(asc(supervisionIncidents.incidentDate), asc(supervisionIncidents.createdAt), asc(supervisionIncidents.id));
  // The newest row per teacher is the one in force; id breaks a same-instant tie (uuidv7).
  const adjustmentRows = await db
    .selectDistinctOn([supervisionRiskAdjustments.teacherId], adjustmentColumns)
    .from(supervisionRiskAdjustments)
    .where(eq(supervisionRiskAdjustments.month, month))
    .orderBy(
      supervisionRiskAdjustments.teacherId,
      desc(supervisionRiskAdjustments.createdAt),
      desc(supervisionRiskAdjustments.id),
    );
  const rules = await readRules(db);

  const scoreRows =
    supervisionRows.length === 0
      ? []
      : await db
          .select({
            supervisionId: supervisionScores.supervisionId,
            key: supervisionScores.criterionKey,
            score: supervisionScores.score,
          })
          .from(supervisionScores)
          .where(
            inArray(
              supervisionScores.supervisionId,
              supervisionRows.map((row) => row.id),
            ),
          );
  const scores = new Map<string, Record<string, number>>();
  for (const row of scoreRows) {
    const forSupervision = scores.get(row.supervisionId) ?? {};
    forSupervision[row.key] = row.score;
    scores.set(row.supervisionId, forSupervision);
  }

  const teacherIds = [...new Set([...supervisionRows.map((s) => s.teacherId), ...incidentRows.map((i) => i.teacherId)])];
  const teacherRows =
    teacherIds.length === 0
      ? []
      : await db
          .select({ teacherId: teachers.id, teacherName })
          .from(teachers)
          .where(inArray(teachers.id, teacherIds))
          .orderBy(asc(teacherName), asc(teachers.id));

  return {
    teachers: teacherRows,
    supervisions: supervisionRows.map((row) => ({
      teacherId: row.teacherId,
      sessionDate: row.sessionDate,
      createdAt: row.createdAt,
      arrival: row.arrival as RiskMonthSnapshot["supervisions"][number]["arrival"],
      requiresFollowUp: row.requiresFollowUp,
      scores: scores.get(row.id) ?? {},
      criteria: flattenCriteria(row.groups),
    })),
    incidents: incidentRows,
    adjustments: adjustmentRows.map(toAdjustment),
    rules,
  };
}

export class DrizzleSupervisionRiskRepository implements ISupervisionRiskRepository {
  constructor(private readonly db: Db) {}

  rules(): Promise<RiskRules> {
    return readRules(this.db);
  }

  async currentCriteria(): Promise<{ key: string; label: string }[]> {
    const [row] = await this.db
      .select({ groups: supervisionForms.criteria })
      .from(supervisionForms)
      .orderBy(desc(supervisionForms.createdAt), desc(supervisionForms.id))
      .limit(1);
    return row ? flattenCriteria(row.groups) : [];
  }

  async updateRules(input: { actorId: string; rules: RiskRules; changed: string[] }): Promise<void> {
    const values = rulesValues(input.rules);
    await this.db.transaction(async (tx) => {
      await tx
        .insert(platformSettings)
        .values({ id: true, ...values, updatedBy: input.actorId })
        .onConflictDoUpdate({
          target: platformSettings.id,
          set: { ...values, updatedBy: input.actorId, updatedAt: sql`now()` },
        });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.risk_rules_updated",
        targetId: RULES_TARGET,
        metadata: { fields: input.changed },
      });
    });
  }

  snapshot(month: string): Promise<RiskMonthSnapshot> {
    return readSnapshot(this.db, month);
  }

  async closedMonth(month: string): Promise<RiskClosedMonth | null> {
    const [closed] = await this.db
      .select({
        id: supervisionRiskMonths.id,
        rules: supervisionRiskMonths.rules,
        closedAt: supervisionRiskMonths.closedAt,
        closedByName,
      })
      .from(supervisionRiskMonths)
      .where(eq(supervisionRiskMonths.month, month))
      .limit(1);
    if (!closed) return null;

    const results = await this.db.select().from(supervisionRiskResults).where(eq(supervisionRiskResults.monthId, closed.id));
    const rows: RiskRow[] = results.map((row) => ({
      teacherId: row.teacherId,
      teacherName: row.teacherName,
      supervisionCount: row.supervisionCount,
      scoreSum: row.scoreSum,
      scoreCount: row.scoreCount,
      supervisionPoints: row.supervisionPoints,
      incidentPoints: row.incidentPoints,
      totalPoints: row.totalPoints,
      grave: row.grave,
      trend: row.trend as RiskTrend,
      calcNote: row.calcNote as RiskCalcNote,
      autoLevel: row.autoLevel as RiskLevel,
      topFailures: row.topFailures,
      adjustedLevel: row.adjustedLevel as RiskLevel | null,
      adjustmentReason: row.adjustmentReason,
      finalLevel: row.finalLevel as RiskLevel,
    }));
    // The order computeRiskMonth gives: level, total, then name as the screen reads it.
    rows.sort(
      (x, y) =>
        riskRank(y.finalLevel) - riskRank(x.finalLevel) ||
        y.totalPoints - x.totalPoints ||
        x.teacherName.localeCompare(y.teacherName, "es"),
    );

    return {
      month,
      closedAt: closed.closedAt,
      closedByName: closed.closedByName,
      rules: closed.rules,
      rows,
    };
  }

  async adjustmentHistory(month: string, teacherId: string): Promise<RiskAdjustment[]> {
    const rows = await this.db
      .select(adjustmentColumns)
      .from(supervisionRiskAdjustments)
      .where(and(eq(supervisionRiskAdjustments.month, month), eq(supervisionRiskAdjustments.teacherId, teacherId)))
      .orderBy(desc(supervisionRiskAdjustments.createdAt), desc(supervisionRiskAdjustments.id));
    return rows.map(toAdjustment);
  }

  async monthIncidents(month: string, teacherId: string): Promise<RiskMonthIncident[]> {
    const [from, to] = monthRange(month);
    // The type's name as it reads today (a retired type keeps its name); the
    // points and GRAVE are the incident's frozen ones.
    return this.db
      .select({
        incidentDate: supervisionIncidents.incidentDate,
        typeName: supervisionIncidentTypes.name,
        points: supervisionIncidents.points,
        grave: supervisionIncidents.grave,
      })
      .from(supervisionIncidents)
      .innerJoin(supervisionIncidentTypes, eq(supervisionIncidentTypes.id, supervisionIncidents.typeId))
      .where(
        and(
          eq(supervisionIncidents.teacherId, teacherId),
          isNull(supervisionIncidents.deletedAt),
          gte(supervisionIncidents.incidentDate, from),
          lt(supervisionIncidents.incidentDate, to),
        ),
      )
      .orderBy(desc(supervisionIncidents.incidentDate), desc(supervisionIncidents.createdAt), desc(supervisionIncidents.id));
  }

  async adjust(input: {
    actorId: string;
    month: string;
    teacherId: string;
    level: RiskLevel | null;
    reason: string;
  }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockMonth(tx, input.month);
      if (await isClosed(tx, input.month)) throw new SupervisionRiskMonthClosedError();
      const [row] = await tx
        .insert(supervisionRiskAdjustments)
        .values({
          month: input.month,
          teacherId: input.teacherId,
          level: input.level,
          reason: input.reason,
          createdByUserId: input.actorId,
        })
        .returning({ id: supervisionRiskAdjustments.id });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.risk_adjusted",
        targetId: row!.id,
        metadata: { month: input.month, teacherId: input.teacherId },
      });
    });
  }

  async close(input: {
    actorId: string;
    month: string;
    compute: (s: RiskMonthSnapshot) => RiskRow[];
  }): Promise<{ teachers: number }> {
    try {
      return await this.db.transaction(async (tx) => {
        await lockMonth(tx, input.month);
        if (await isClosed(tx, input.month)) throw new SupervisionRiskMonthClosedError();
        const snapshot = await readSnapshot(tx, input.month);
        const rows = input.compute(snapshot);
        const [closed] = await tx
          .insert(supervisionRiskMonths)
          .values({
            month: input.month,
            rules: snapshot.rules,
            closedByUserId: input.actorId,
          })
          .returning({ id: supervisionRiskMonths.id });
        const monthId = closed!.id;
        if (rows.length > 0) {
          await tx.insert(supervisionRiskResults).values(
            rows.map((row) => ({
              monthId,
              teacherId: row.teacherId,
              teacherName: row.teacherName,
              supervisionCount: row.supervisionCount,
              scoreSum: row.scoreSum,
              scoreCount: row.scoreCount,
              supervisionPoints: row.supervisionPoints,
              incidentPoints: row.incidentPoints,
              totalPoints: row.totalPoints,
              grave: row.grave,
              trend: row.trend,
              calcNote: row.calcNote,
              autoLevel: row.autoLevel,
              adjustedLevel: row.adjustedLevel,
              adjustmentReason: row.adjustmentReason,
              finalLevel: row.finalLevel,
              topFailures: row.topFailures,
            })),
          );
        }
        await tx.insert(auditLog).values({
          actorId: input.actorId,
          action: "supervision.risk_month_closed",
          targetId: monthId,
          metadata: { month: input.month, teachers: rows.length },
        });
        return { teachers: rows.length };
      });
    } catch (error) {
      // The lock already serialises closes; the unique index is the last word.
      if (!(error instanceof SupervisionRiskMonthClosedError) && isUniqueViolation(error, MONTH_UNIQUE_INDEX)) {
        throw new SupervisionRiskMonthClosedError({ cause: error });
      }
      throw error;
    }
  }

  async lateRecords(month: string, closedAt: Date): Promise<number> {
    const [from, to] = monthRange(month);
    const [supervisionCount, incidentCount] = await Promise.all([
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(supervisions)
        .innerJoin(teachers, eq(teachers.id, supervisions.teacherId))
        .where(
          and(
            eq(teachers.isDemo, false),
            gte(supervisions.sessionDate, from),
            lt(supervisions.sessionDate, to),
            or(gt(supervisions.createdAt, closedAt), gt(supervisions.updatedAt, closedAt), gt(supervisions.deletedAt, closedAt)),
          ),
        ),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(supervisionIncidents)
        .innerJoin(teachers, eq(teachers.id, supervisionIncidents.teacherId))
        .where(
          and(
            eq(teachers.isDemo, false),
            gte(supervisionIncidents.incidentDate, from),
            lt(supervisionIncidents.incidentDate, to),
            or(
              gt(supervisionIncidents.createdAt, closedAt),
              gt(supervisionIncidents.updatedAt, closedAt),
              gt(supervisionIncidents.deletedAt, closedAt),
            ),
          ),
        ),
    ]);
    return (supervisionCount[0]?.total ?? 0) + (incidentCount[0]?.total ?? 0);
  }
}
