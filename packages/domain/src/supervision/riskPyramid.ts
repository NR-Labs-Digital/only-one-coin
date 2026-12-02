import { limaDayAndHour } from "../renewal/courseEndingRenewal.js";
import { SupervisionRiskRulesInvalidError } from "./errors.js";
import type { SupervisionArrival } from "./Supervision.js";

/**
 * The monthly risk pyramid (OOC-214): the client's Apps Script rule, read
 * from the month's supervisions and incidents. Pure: the repository hands
 * the month over and this decides each teacher's level. Factors and the
 * Destacado average are kept in integer hundredths and every limit is
 * compared in integers — never a float on a boundary.
 */

export const RISK_LEVELS = ["standout", "none", "low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_TRENDS = ["insufficient", "improved", "stable", "worsened"] as const;
export type RiskTrend = (typeof RISK_TRENDS)[number];
export type RiskCalcNote = "grave" | "lowered" | null;

/** high 4 · medium 3 · low 2 · none 1 · standout 0 — for sorting and counting. */
export function riskRank(level: RiskLevel): number {
  return RISK_LEVELS.indexOf(level);
}

export interface RiskRules {
  scoreThreshold: number;
  lateModeratePoints: number;
  lateMajorPoints: number;
  followUpPoints: number;
  lowPoints: number;
  mediumPoints: number;
  highPoints: number;
  respectCriterionKey: string;
  respectGraveScore: number;
  trendMinSupervisions: number;
  /** Hundredths: 60 = 0.60. */
  trendImprovedFactor: number;
  /** Hundredths: 167 = 1.67. */
  trendWorsenedFactor: number;
  lowerIfImproved: boolean;
  standoutMinSupervisions: number;
  /** Hundredths: 485 = 4.85. */
  standoutMinAverage: number;
}

/** The schema defaults (platform_settings) — for the migration and tests, never read as a rule. */
export const DEFAULT_RISK_RULES: RiskRules = {
  scoreThreshold: 3,
  lateModeratePoints: 1,
  lateMajorPoints: 2,
  followUpPoints: 2,
  lowPoints: 5,
  mediumPoints: 10,
  highPoints: 20,
  respectCriterionKey: "E3",
  respectGraveScore: 2,
  trendMinSupervisions: 4,
  trendImprovedFactor: 60,
  trendWorsenedFactor: 167,
  lowerIfImproved: true,
  standoutMinSupervisions: 2,
  standoutMinAverage: 485,
};

type NumericRiskRule = Exclude<keyof RiskRules, "respectCriterionKey" | "lowerIfImproved">;

/** [min, max] per numeric field — the spec's table; mirrored by the migration CHECKs. */
export const RISK_RULE_BOUNDS: Record<NumericRiskRule, readonly [number, number]> = {
  scoreThreshold: [1, 4],
  lateModeratePoints: [0, 100],
  lateMajorPoints: [0, 100],
  followUpPoints: [0, 100],
  lowPoints: [1, 1000],
  mediumPoints: [1, 1000],
  highPoints: [1, 1000],
  respectGraveScore: [1, 5],
  trendMinSupervisions: [2, 100],
  trendImprovedFactor: [1, 100],
  trendWorsenedFactor: [100, 1000],
  standoutMinSupervisions: [1, 100],
  standoutMinAverage: [100, 500],
};

const RISK_RULE_KEYS: (keyof RiskRules)[] = Object.keys(DEFAULT_RISK_RULES) as (keyof RiskRules)[];
const MAX_CRITERION_KEY_LENGTH = 20;

/** Integers within bounds, low < medium < high, key trimmed 1–20 chars and one of `criterionKeys`. */
export function normalizeRiskRules(rules: RiskRules, criterionKeys: readonly string[]): RiskRules {
  for (const [field, [min, max]] of Object.entries(RISK_RULE_BOUNDS) as [NumericRiskRule, readonly [number, number]][]) {
    const value = rules[field];
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
      throw new SupervisionRiskRulesInvalidError({ path: field });
    }
  }
  if (rules.lowPoints >= rules.mediumPoints) throw new SupervisionRiskRulesInvalidError({ path: "mediumPoints" });
  if (rules.mediumPoints >= rules.highPoints) throw new SupervisionRiskRulesInvalidError({ path: "highPoints" });
  if (typeof rules.lowerIfImproved !== "boolean") throw new SupervisionRiskRulesInvalidError({ path: "lowerIfImproved" });
  const key = typeof rules.respectCriterionKey === "string" ? rules.respectCriterionKey.trim() : "";
  if (key.length < 1 || key.length > MAX_CRITERION_KEY_LENGTH || !criterionKeys.includes(key)) {
    throw new SupervisionRiskRulesInvalidError({ path: "respectCriterionKey" });
  }
  return { ...rules, respectCriterionKey: key };
}

export function changedRiskRules(before: RiskRules, after: RiskRules): (keyof RiskRules)[] {
  return RISK_RULE_KEYS.filter((key) => before[key] !== after[key]);
}

export interface RiskSupervisionInput {
  teacherId: string;
  sessionDate: string;
  createdAt: Date;
  arrival: SupervisionArrival;
  requiresFollowUp: boolean;
  scores: Record<string, number>;
  /** The criteria of its form version, in form order (for labels and tie order). */
  criteria: { key: string; label: string }[];
}

export interface RiskIncidentInput {
  teacherId: string;
  points: number;
  grave: boolean;
}

export interface RiskTeacher {
  teacherId: string;
  teacherName: string;
}

/** A criterion's label is the client's data; the late one comes from the locale. */
export type RiskFailure = { kind: "criterion"; key: string; label: string; count: number } | { kind: "late"; count: number };

/**
 * One incident of a teacher's month as the pyramid shows it — the frozen
 * points and GRAVE, never the description or who recorded it.
 */
export interface RiskMonthIncident {
  /** `YYYY-MM-DD`, the day it happened. */
  incidentDate: string;
  typeName: string;
  points: number;
  grave: boolean;
}

export interface RiskAdjustment {
  teacherId: string;
  /** Null = back to the automatic level. */
  level: RiskLevel | null;
  reason: string;
  createdAt: Date;
  createdByName: string | null;
}

export interface RiskRow {
  teacherId: string;
  teacherName: string;
  supervisionCount: number;
  scoreSum: number;
  scoreCount: number;
  supervisionPoints: number;
  incidentPoints: number;
  totalPoints: number;
  grave: boolean;
  trend: RiskTrend;
  calcNote: RiskCalcNote;
  autoLevel: RiskLevel;
  topFailures: RiskFailure[];
  adjustedLevel: RiskLevel | null;
  adjustmentReason: string | null;
  finalLevel: RiskLevel;
}

export interface RiskMonthSnapshot {
  teachers: RiskTeacher[];
  supervisions: RiskSupervisionInput[];
  incidents: RiskIncidentInput[];
  /** Latest per teacher. */
  adjustments: RiskAdjustment[];
  rules: RiskRules;
}

const LATE_ARRIVALS: readonly SupervisionArrival[] = ["late_moderate", "late_major"];
const TOP_FAILURES = 3;

export function supervisionRiskPoints(s: RiskSupervisionInput, rules: RiskRules): number {
  let points = 0;
  for (const score of Object.values(s.scores)) {
    if (score <= rules.scoreThreshold) points += rules.scoreThreshold + 1 - score;
  }
  if (s.arrival === "late_moderate") points += rules.lateModeratePoints;
  if (s.arrival === "late_major") points += rules.lateMajorPoints;
  if (s.requiresFollowUp) points += rules.followUpPoints;
  return points;
}

function trendOf(points: number[], rules: RiskRules): RiskTrend {
  const n = points.length;
  if (n < rules.trendMinSupervisions) return "insufficient";
  const h = Math.floor(n / 2);
  const sum = (xs: number[]) => xs.reduce((acc, x) => acc + x, 0);
  const sumA = sum(points.slice(0, h));
  const sumB = sum(points.slice(h));
  // a = sumA / h, b = sumB / (n − h); cross-multiplied so nothing is a float.
  if (sumA > 0 && 100 * sumB * h <= rules.trendImprovedFactor * sumA * (n - h)) return "improved";
  if (sumB >= n - h && 100 * sumB * h >= rules.trendWorsenedFactor * sumA * (n - h)) return "worsened";
  return "stable";
}

function topFailuresOf(supervisions: RiskSupervisionInput[], rules: RiskRules): RiskFailure[] {
  // Form order: the criteria as the supervisions list them, first seen first.
  const order = new Map<string, { index: number; label: string; count: number }>();
  for (const s of supervisions) {
    for (const c of s.criteria) {
      if (!order.has(c.key)) order.set(c.key, { index: order.size, label: c.label, count: 0 });
    }
  }
  let late = 0;
  for (const s of supervisions) {
    for (const [key, score] of Object.entries(s.scores)) {
      if (score > rules.scoreThreshold) continue;
      let entry = order.get(key);
      if (!entry) {
        entry = { index: order.size, label: key, count: 0 };
        order.set(key, entry);
      }
      entry.count += 1;
    }
    if (LATE_ARRIVALS.includes(s.arrival)) late += 1;
  }
  const candidates: { failure: RiskFailure; index: number }[] = [...order.entries()]
    .filter(([, e]) => e.count > 0)
    .map(([key, e]) => ({ failure: { kind: "criterion", key, label: e.label, count: e.count }, index: e.index }));
  if (late > 0) candidates.push({ failure: { kind: "late", count: late }, index: Number.MAX_SAFE_INTEGER });
  return candidates
    .sort((x, y) => y.failure.count - x.failure.count || x.index - y.index)
    .slice(0, TOP_FAILURES)
    .map((c) => c.failure);
}

const LEVEL_BY_GRADE: readonly RiskLevel[] = ["none", "low", "medium", "high"];

/** One row per teacher with a supervision or incident; sorted finalLevel rank desc, total desc, name (localeCompare "es"). */
export function computeRiskMonth(snapshot: RiskMonthSnapshot): RiskRow[] {
  const { rules } = snapshot;
  const names = new Map(snapshot.teachers.map((t) => [t.teacherId, t.teacherName]));
  const teacherIds = new Set([...snapshot.supervisions.map((s) => s.teacherId), ...snapshot.incidents.map((i) => i.teacherId)]);

  const latestAdjustment = new Map<string, RiskAdjustment>();
  for (const a of snapshot.adjustments) {
    const current = latestAdjustment.get(a.teacherId);
    if (!current || a.createdAt.getTime() >= current.createdAt.getTime()) latestAdjustment.set(a.teacherId, a);
  }

  const rows: RiskRow[] = [...teacherIds].map((teacherId) => {
    const supervisions = snapshot.supervisions
      .filter((s) => s.teacherId === teacherId)
      .sort((x, y) => (x.sessionDate < y.sessionDate ? -1 : x.sessionDate > y.sessionDate ? 1 : x.createdAt.getTime() - y.createdAt.getTime()));
    const incidents = snapshot.incidents.filter((i) => i.teacherId === teacherId);

    const points = supervisions.map((s) => supervisionRiskPoints(s, rules));
    const supervisionPoints = points.reduce((acc, p) => acc + p, 0);
    const incidentPoints = incidents.reduce((acc, i) => acc + i.points, 0);
    const totalPoints = supervisionPoints + incidentPoints;

    let scoreSum = 0;
    let scoreCount = 0;
    for (const s of supervisions) {
      for (const score of Object.values(s.scores)) {
        scoreSum += score;
        scoreCount += 1;
      }
    }

    const grave =
      incidents.some((i) => i.grave) ||
      supervisions.some((s) => {
        const score = s.scores[rules.respectCriterionKey];
        return score !== undefined && score <= rules.respectGraveScore;
      });
    const trend = trendOf(points, rules);

    let grade = 0;
    if (grave || totalPoints >= rules.highPoints) grade = 3;
    else if (totalPoints >= rules.mediumPoints) grade = 2;
    else if (totalPoints >= rules.lowPoints) grade = 1;

    let calcNote: RiskCalcNote = grave ? "grave" : null;
    if (rules.lowerIfImproved && trend === "improved" && grade > 0 && !grave) {
      grade -= 1;
      calcNote = "lowered";
    }
    let autoLevel: RiskLevel = LEVEL_BY_GRADE[grade]!;
    if (
      totalPoints === 0 &&
      !grave &&
      supervisions.length >= rules.standoutMinSupervisions &&
      scoreCount > 0 &&
      100 * scoreSum >= rules.standoutMinAverage * scoreCount
    ) {
      autoLevel = "standout";
    }

    const adjustment = latestAdjustment.get(teacherId);
    const adjustedLevel = adjustment?.level ?? null;
    return {
      teacherId,
      teacherName: names.get(teacherId) ?? "",
      supervisionCount: supervisions.length,
      scoreSum,
      scoreCount,
      supervisionPoints,
      incidentPoints,
      totalPoints,
      grave,
      trend,
      calcNote,
      autoLevel,
      topFailures: topFailuresOf(supervisions, rules),
      adjustedLevel,
      adjustmentReason: adjustedLevel === null ? null : adjustment!.reason,
      finalLevel: adjustedLevel ?? autoLevel,
    };
  });

  return rows.sort(
    (x, y) =>
      riskRank(y.finalLevel) - riskRank(x.finalLevel) ||
      y.totalPoints - x.totalPoints ||
      x.teacherName.localeCompare(y.teacherName, "es"),
  );
}

export const RISK_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function previousMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, "0")}`;
}

/** The month of this instant in Lima. */
export function limaMonth(now: Date): string {
  return limaDayAndHour(now).day.slice(0, 7);
}

export const MAX_RISK_REASON_LENGTH = 1000;
