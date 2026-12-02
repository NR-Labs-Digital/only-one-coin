import type { WeeklySlot } from "../catalog/classGroupTeaching.js";
import { SupervisionMetricsAnalysisInvalidError, SupervisionMetricsSettingsInvalidError } from "./errors.js";
import { previousMonth } from "./riskPyramid.js";
import { MAX_SUPERVISION_SCORE, hasWrittenFeedback, type SupervisionFormGroup } from "./Supervision.js";

/**
 * The monthly supervision metrics (OOC-175): the numbers of the client's
 * DASHBOARD and CRITERIOS DEL MES tabs, read from the month's supervisions.
 * Pure: the repository hands the month over (live supervisions of non-demo
 * teachers whose class day falls in it) and this counts. Averages leave as
 * sum and count — the screen divides — and the institutional problem is
 * decided in integers, never a float on the boundary.
 */

/** One live supervision of the month, as the metrics read it. */
export interface MetricsSupervisionInput {
  id: string;
  teacherId: string;
  teacherName: string;
  supervisorUserId: string;
  supervisorName: string | null;
  module: number | null;
  fullCourse: boolean;
  /** `YYYY-MM-DD`, the class day in Lima. */
  sessionDate: string;
  positiveNotes: string | null;
  improvementNotes: string | null;
  formId: string;
  /** When the form version was published: the newest gives the labels and order. */
  formCreatedAt: Date;
  formGroups: SupervisionFormGroup[];
  /** Criterion key → rating 1 to 5. */
  scores: Record<string, number>;
}

export interface MetricsRules {
  /** `risk_score_threshold`: a rating at or below it is a weak point (the script's `umbral`). */
  scoreThreshold: number;
  /** `supervision_institutional_percent`, 1–100. */
  institutionalPercent: number;
}

export interface MetricsMonthTotals {
  supervisions: number;
  /** Distinct teachers with at least one supervision (an incident alone does not count). */
  teachers: number;
  scoreSum: number;
  scoreCount: number;
}

export interface MetricsCriterion {
  key: string;
  label: string;
  scoreSum: number;
  scoreCount: number;
}

export interface MetricsGroup {
  key: string;
  label: string;
  criteria: MetricsCriterion[];
}

export interface MetricsModuleCount {
  module: number | null;
  fullCourse: boolean;
  count: number;
}

export interface MetricsSupervisorCount {
  userId: string;
  name: string | null;
  total: number;
  withFeedback: number;
}

export interface MetricsWeakness {
  key: string;
  label: string;
  groupKey: string;
  groupLabel: string;
  /** Supervisions with a rating at or below the threshold on this criterion. */
  supervisions: number;
  /** Distinct teachers among them. */
  teachers: number;
  institutional: boolean;
}

export interface MetricsStrength {
  teacherId: string;
  teacherName: string;
  supervisions: number;
}

export interface MetricsMonthResult {
  totals: MetricsMonthTotals;
  groups: MetricsGroup[];
  modules: MetricsModuleCount[];
  supervisors: MetricsSupervisorCount[];
  weaknesses: MetricsWeakness[];
  strengths: MetricsStrength[];
}

/** A supervision of the trend: who supervised, when, and whether it says something. */
export interface MetricsActivityInput {
  supervisorUserId: string;
  supervisorName: string | null;
  sessionDate: string;
  positiveNotes: string | null;
  improvementNotes: string | null;
}

export interface MetricsTrendSupervisor {
  userId: string;
  name: string | null;
  /** One per month of `months`. */
  totals: number[];
  withFeedback: number[];
}

/** One supervision of a supervisor's list — never a rating. */
export interface MetricsLineInput {
  id: string;
  sessionDate: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  slots: WeeklySlot[];
  positiveNotes: string | null;
  improvementNotes: string | null;
}

export interface MetricsSupervisionLine {
  id: string;
  sessionDate: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  slots: WeeklySlot[];
  hasFeedback: boolean;
}

export const METRICS_TREND_MONTHS = 12;

const byName = (x: string | null, y: string | null) => (x ?? "").localeCompare(y ?? "", "es");

export function monthTotals(supervisions: readonly MetricsSupervisionInput[]): MetricsMonthTotals {
  let scoreSum = 0;
  let scoreCount = 0;
  for (const s of supervisions) {
    for (const score of Object.values(s.scores)) {
      scoreSum += score;
      scoreCount += 1;
    }
  }
  return {
    supervisions: supervisions.length,
    teachers: new Set(supervisions.map((s) => s.teacherId)).size,
    scoreSum,
    scoreCount,
  };
}

interface CriterionSlot {
  key: string;
  label: string;
  groupKey: string;
  groupLabel: string;
  /** Position across the merged form: groups in order, criteria in order. */
  index: number;
}

/**
 * The criteria of the month in form order: the newest version's groups and
 * criteria first, and a criterion only an older version has at the end of its
 * group, with that version's label (a group only an older version has goes
 * last, with its label too).
 */
function mergedForm(supervisions: readonly MetricsSupervisionInput[]): MetricsGroup[] {
  const forms = new Map<string, { createdAt: Date; groups: SupervisionFormGroup[] }>();
  for (const s of supervisions) forms.set(s.formId, { createdAt: s.formCreatedAt, groups: s.formGroups });
  const newestFirst = [...forms.entries()].sort(
    ([idX, x], [idY, y]) => y.createdAt.getTime() - x.createdAt.getTime() || (idY > idX ? 1 : idY < idX ? -1 : 0),
  );

  const groups: MetricsGroup[] = [];
  const seen = new Set<string>();
  for (const [, form] of newestFirst) {
    for (const group of form.groups) {
      let target = groups.find((g) => g.key === group.key);
      if (!target) {
        target = { key: group.key, label: group.label, criteria: [] };
        groups.push(target);
      }
      for (const criterion of group.criteria) {
        if (seen.has(criterion.key)) continue;
        seen.add(criterion.key);
        target.criteria.push({ key: criterion.key, label: criterion.label, scoreSum: 0, scoreCount: 0 });
      }
    }
  }
  return groups;
}

function criterionSlots(groups: readonly MetricsGroup[]): Map<string, CriterionSlot> {
  const slots = new Map<string, CriterionSlot>();
  for (const group of groups) {
    for (const criterion of group.criteria) {
      slots.set(criterion.key, {
        key: criterion.key,
        label: criterion.label,
        groupKey: group.key,
        groupLabel: group.label,
        index: slots.size,
      });
    }
  }
  return slots;
}

function moduleRank(m: MetricsModuleCount): [number, number] {
  // Module ascending; then the full course; then "no module".
  if (m.module !== null) return [0, m.module];
  return [1, m.fullCourse ? 0 : 1];
}

export function computeMetricsMonth(supervisions: readonly MetricsSupervisionInput[], rules: MetricsRules): MetricsMonthResult {
  const totals = monthTotals(supervisions);

  // Charts A–E: the average of each criterion inside its group.
  const groups = mergedForm(supervisions);
  const criteria = new Map(groups.flatMap((g) => g.criteria.map((c) => [c.key, c] as const)));
  for (const s of supervisions) {
    for (const [key, score] of Object.entries(s.scores)) {
      const criterion = criteria.get(key);
      if (!criterion) continue;
      criterion.scoreSum += score;
      criterion.scoreCount += 1;
    }
  }

  // Supervisions per module run kind, as frozen on the supervision.
  const moduleCounts = new Map<string, MetricsModuleCount>();
  for (const s of supervisions) {
    const fullCourse = s.module === null && s.fullCourse;
    const key = `${s.module ?? ""}|${fullCourse}`;
    const entry = moduleCounts.get(key) ?? { module: s.module, fullCourse, count: 0 };
    entry.count += 1;
    moduleCounts.set(key, entry);
  }
  const modules = [...moduleCounts.values()].sort((x, y) => {
    const [a1, a2] = moduleRank(x);
    const [b1, b2] = moduleRank(y);
    return a1 - b1 || a2 - b2;
  });

  // Per supervisor: total and with written feedback.
  const supervisorCounts = new Map<string, MetricsSupervisorCount>();
  for (const s of supervisions) {
    const entry = supervisorCounts.get(s.supervisorUserId) ?? {
      userId: s.supervisorUserId,
      name: s.supervisorName,
      total: 0,
      withFeedback: 0,
    };
    entry.total += 1;
    if (hasWrittenFeedback(s)) entry.withFeedback += 1;
    supervisorCounts.set(s.supervisorUserId, entry);
  }
  const supervisors = [...supervisorCounts.values()].sort(
    (x, y) => y.total - x.total || byName(x.name, y.name) || (x.userId < y.userId ? -1 : x.userId > y.userId ? 1 : 0),
  );

  // Weak points: a rating at or below the threshold, in supervisions and teachers.
  const slots = criterionSlots(groups);
  const weak = new Map<string, { supervisions: number; teachers: Set<string> }>();
  for (const s of supervisions) {
    for (const [key, score] of Object.entries(s.scores)) {
      if (score > rules.scoreThreshold || !slots.has(key)) continue;
      const entry = weak.get(key) ?? { supervisions: 0, teachers: new Set<string>() };
      entry.supervisions += 1;
      entry.teachers.add(s.teacherId);
      weak.set(key, entry);
    }
  }
  const weaknesses: MetricsWeakness[] = [...weak.entries()]
    .map(([key, entry]) => {
      const slot = slots.get(key)!;
      const teachers = entry.teachers.size;
      return {
        slot,
        weakness: {
          key,
          label: slot.label,
          groupKey: slot.groupKey,
          groupLabel: slot.groupLabel,
          supervisions: entry.supervisions,
          teachers,
          institutional: isInstitutional(teachers, totals.teachers, rules.institutionalPercent),
        },
      };
    })
    .sort(
      (x, y) =>
        y.weakness.teachers - x.weakness.teachers || y.weakness.supervisions - x.weakness.supervisions || x.slot.index - y.slot.index,
    )
    .map(({ weakness }) => weakness);

  // Strengths: teachers rated 5 on everything, in every supervision of the month.
  const byTeacher = new Map<string, { name: string; supervisions: number; allTop: boolean; rated: boolean }>();
  for (const s of supervisions) {
    const entry = byTeacher.get(s.teacherId) ?? { name: s.teacherName, supervisions: 0, allTop: true, rated: false };
    entry.supervisions += 1;
    for (const score of Object.values(s.scores)) {
      entry.rated = true;
      if (score !== MAX_SUPERVISION_SCORE) entry.allTop = false;
    }
    byTeacher.set(s.teacherId, entry);
  }
  const strengths = [...byTeacher.entries()]
    .filter(([, e]) => e.allTop && e.rated)
    .map(([teacherId, e]) => ({ teacherId, teacherName: e.name, supervisions: e.supervisions }))
    .sort((x, y) => x.teacherName.localeCompare(y.teacherName, "es") || (x.teacherId < y.teacherId ? -1 : 1));

  return { totals, groups, modules, supervisors, weaknesses, strengths };
}

/** `100 × teachers ≥ percent × supervised`, in integers; nobody supervised is never institutional. */
export function isInstitutional(teachers: number, supervised: number, percent: number): boolean {
  return supervised > 0 && 100 * teachers >= percent * supervised;
}

/** The `count` months that end at `month`, oldest first. */
export function monthsEnding(month: string, count: number = METRICS_TREND_MONTHS): string[] {
  const months = [month];
  while (months.length < count) months.unshift(previousMonth(months[0]!));
  return months;
}

/**
 * Per supervisor, the total and the supervisions with written feedback in
 * each of `months`. Ordered by the whole window's total desc, then name.
 */
export function computeTrend(activity: readonly MetricsActivityInput[], months: readonly string[]): MetricsTrendSupervisor[] {
  const index = new Map(months.map((m, i) => [m, i]));
  const rows = new Map<string, MetricsTrendSupervisor>();
  for (const a of activity) {
    const i = index.get(a.sessionDate.slice(0, 7));
    if (i === undefined) continue;
    const row = rows.get(a.supervisorUserId) ?? {
      userId: a.supervisorUserId,
      name: a.supervisorName,
      totals: months.map(() => 0),
      withFeedback: months.map(() => 0),
    };
    row.totals[i]! += 1;
    if (hasWrittenFeedback(a)) row.withFeedback[i]! += 1;
    rows.set(a.supervisorUserId, row);
  }
  const sum = (xs: number[]) => xs.reduce((acc, x) => acc + x, 0);
  return [...rows.values()].sort(
    (x, y) => sum(y.totals) - sum(x.totals) || byName(x.name, y.name) || (x.userId < y.userId ? -1 : x.userId > y.userId ? 1 : 0),
  );
}

export function toSupervisionLine(line: MetricsLineInput): MetricsSupervisionLine {
  const { positiveNotes, improvementNotes, ...rest } = line;
  return { ...rest, hasFeedback: hasWrittenFeedback({ positiveNotes, improvementNotes }) };
}

// The month's analysis --------------------------------------------------------

export const MONTH_ANALYSIS_FIELDS = ["mainMessage", "conclusions", "problems", "actions", "decisions"] as const;
export type MonthAnalysisField = (typeof MONTH_ANALYSIS_FIELDS)[number];
export type MonthAnalysisFields = Record<MonthAnalysisField, string | null>;
export const MAX_MONTH_ANALYSIS_LENGTH = 5000;

export const EMPTY_MONTH_ANALYSIS: MonthAnalysisFields = {
  mainMessage: null,
  conclusions: null,
  problems: null,
  actions: null,
  decisions: null,
};

/** Each field trimmed, blank → null, at most 5000 characters. */
export function normalizeMonthAnalysis(fields: MonthAnalysisFields): MonthAnalysisFields {
  const out = { ...EMPTY_MONTH_ANALYSIS };
  for (const field of MONTH_ANALYSIS_FIELDS) {
    const value: unknown = fields[field];
    if (value !== null && value !== undefined && typeof value !== "string") {
      throw new SupervisionMetricsAnalysisInvalidError({ path: field });
    }
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (trimmed.length > MAX_MONTH_ANALYSIS_LENGTH) throw new SupervisionMetricsAnalysisInvalidError({ path: field });
    out[field] = trimmed.length === 0 ? null : trimmed;
  }
  return out;
}

export function changedMonthAnalysis(before: MonthAnalysisFields, after: MonthAnalysisFields): MonthAnalysisField[] {
  return MONTH_ANALYSIS_FIELDS.filter((field) => before[field] !== after[field]);
}

// Settings ----------------------------------------------------------------------

export const INSTITUTIONAL_PERCENT_BOUNDS = [1, 100] as const;

export function normalizeInstitutionalPercent(value: unknown): number {
  const [min, max] = INSTITUTIONAL_PERCENT_BOUNDS;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new SupervisionMetricsSettingsInvalidError({ path: "institutionalPercent" });
  }
  return value;
}
