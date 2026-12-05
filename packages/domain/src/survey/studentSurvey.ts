import type { EnrollmentEmailContext } from "../enrollment/EnrollmentEmailContextLookup.js";
import type { EmailNotification, Locale } from "../notification/EmailNotification.js";
import { enrollmentRecipients } from "../notification/enrollmentEmails.js";
import { StudentSurveyAnswerInvalidError, StudentSurveyRulesInvalidError } from "./errors.js";

/**
 * The students' survey of their teacher (OOC-165 — built on the ticket's
 * proposal and the client's answer of 01/12/2026, decisions with Miguel to be
 * confirmed with the owner).
 *
 * A module run (sub-turma) with an end day (`class_group_modules.module_ends_on`)
 * opens a survey window at 09:00 Lima, `daysBeforeEnd` days before that day,
 * for `openHours` hours. A run without an end day has no window. Every
 * enrollment with a confirmed seat in the run answers once per window — the
 * window is named by the end day, so an end day moved later opens a new one.
 * Nothing opens while the survey is switched off.
 */

/** The hour (Lima) a window opens: an e-mail at midnight is a push nobody wanted. */
export const SURVEY_OPENS_AT_HOUR = 9;

/** Lima is UTC−5 all year (no daylight saving). */
const LIMA_OFFSET_HOURS = 5;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const SURVEY_SCORE_MIN = 1;
export const SURVEY_SCORE_MAX = 5;
export const MAX_SURVEY_COMMENT_LENGTH = 2000;

/** A text of the survey in the three portal languages (data, CLAUDE.md §4). */
export interface SurveyText {
  "es-PE": string;
  "pt-BR": string;
  en: string;
}

export interface SurveyItem {
  key: string;
  label: SurveyText;
}

export interface SurveyGroup {
  key: string;
  label: SurveyText;
  items: SurveyItem[];
}

/** A published version of the survey (`student_survey_forms`). */
export interface SurveyForm {
  id: string;
  version: string;
  groups: SurveyGroup[];
}

export interface SurveyRules {
  enabled: boolean;
  /** 0–30: the window opens this many days before the module run's end day. */
  daysBeforeEnd: number;
  /** 1–336: how long the window stays open. */
  openHours: number;
}

export const SURVEY_RULE_BOUNDS = {
  daysBeforeEnd: { min: 0, max: 30 },
  openHours: { min: 1, max: 336 },
} as const;

export const SURVEY_RULE_FIELDS = ["enabled", "daysBeforeEnd", "openHours"] as const;
export type SurveyRuleField = (typeof SURVEY_RULE_FIELDS)[number];

/** Who answered: the student's own account, or the guardian's (OOC-147). */
export type SurveyRespondent = "student" | "guardian";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The window a module run ending on `endsOn` (a Lima calendar day) opens. */
export function surveyWindow(endsOn: string, rules: Pick<SurveyRules, "daysBeforeEnd" | "openHours">): { opensAt: Date; closesAt: Date } {
  if (!DAY.test(endsOn)) throw new Error(`Not a calendar day: ${endsOn}`);
  const opens = dayStart(endsOn) - rules.daysBeforeEnd * DAY_MS + (SURVEY_OPENS_AT_HOUR + LIMA_OFFSET_HOURS) * HOUR_MS;
  return { opensAt: new Date(opens), closesAt: new Date(opens + rules.openHours * HOUR_MS) };
}

export function isSurveyOpen(endsOn: string, rules: SurveyRules, now: Date): boolean {
  if (!rules.enabled) return false;
  const { opensAt, closesAt } = surveyWindow(endsOn, rules);
  return opensAt.getTime() <= now.getTime() && now.getTime() < closesAt.getTime();
}

/**
 * Every end day whose window is open at this instant — what a read asks the
 * database for (`module_ends_on in (…)`). Empty while the survey is off.
 */
export function openSurveyEndDays(now: Date, rules: SurveyRules): string[] {
  if (!rules.enabled) return [];
  // The window opens (days − 1) days and some hours before the end day's
  // midnight and lasts at most 14 days: every candidate sits between these.
  const first = dayStart(dayOf(now.getTime())) + (rules.daysBeforeEnd - Math.ceil(rules.openHours / 24) - 1) * DAY_MS;
  const last = dayStart(dayOf(now.getTime())) + (rules.daysBeforeEnd + 1) * DAY_MS;
  const days: string[] = [];
  for (let ms = first; ms <= last; ms += DAY_MS) {
    const day = dayOf(ms);
    if (isSurveyOpen(day, rules, now)) days.push(day);
  }
  return days;
}

export function surveyItemKeys(form: Pick<SurveyForm, "groups">): string[] {
  return form.groups.flatMap((group) => group.items.map((item) => item.key));
}

export interface SurveyAnswer {
  scores: Record<string, number>;
  comment: string | null;
}

/**
 * The answer as stored: exactly one whole rating from 1 to 5 per item of the
 * version (`scores` when the keys differ, `scores.<key>` for a value out of
 * range), and the comment trimmed — blank is null, over 2000 refused.
 */
export function normalizeSurveyAnswer(form: Pick<SurveyForm, "groups">, input: { scores: Record<string, unknown>; comment: unknown }): SurveyAnswer {
  const keys = surveyItemKeys(form);
  const given = Object.keys(input.scores ?? {});
  if (given.length !== keys.length || keys.some((key) => !given.includes(key))) {
    throw new StudentSurveyAnswerInvalidError({ path: "scores" });
  }
  const scores: Record<string, number> = {};
  for (const key of keys) {
    const value = input.scores[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < SURVEY_SCORE_MIN || value > SURVEY_SCORE_MAX) {
      throw new StudentSurveyAnswerInvalidError({ path: `scores.${key}` });
    }
    scores[key] = value;
  }
  let comment: string | null = null;
  if (input.comment !== null && input.comment !== undefined) {
    if (typeof input.comment !== "string") throw new StudentSurveyAnswerInvalidError({ path: "comment" });
    const trimmed = input.comment.trim();
    if (trimmed.length > MAX_SURVEY_COMMENT_LENGTH) throw new StudentSurveyAnswerInvalidError({ path: "comment" });
    comment = trimmed === "" ? null : trimmed;
  }
  return { scores, comment };
}

export function normalizeSurveyRules(input: SurveyRules): SurveyRules {
  if (typeof input.enabled !== "boolean") throw new StudentSurveyRulesInvalidError({ path: "enabled" });
  for (const field of ["daysBeforeEnd", "openHours"] as const) {
    const value = input[field];
    const { min, max } = SURVEY_RULE_BOUNDS[field];
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
      throw new StudentSurveyRulesInvalidError({ path: field });
    }
  }
  return { enabled: input.enabled, daysBeforeEnd: input.daysBeforeEnd, openHours: input.openHours };
}

export function changedSurveyRules(before: SurveyRules, after: SurveyRules): SurveyRuleField[] {
  return SURVEY_RULE_FIELDS.filter((field) => before[field] !== after[field]);
}

/**
 * "The survey of your teacher is open" — the student and, for a minor, the
 * guardian (who may answer from the child's profile). One per enrollment,
 * window and recipient: the hourly ticks of a window write once.
 */
export function surveyOpenEmails(
  facts: EnrollmentEmailContext & {
    enrollmentId: string;
    classGroupModuleId: string;
    moduleEndsOn: string;
    teacherName: string;
    closesAt: Date;
    surveyUrl: string;
  },
  locale: Locale,
): EmailNotification[] {
  const studentName = `${facts.student.firstName} ${facts.student.lastName}`;
  return enrollmentRecipients(facts).map((recipient) => ({
    templateKey: "student_survey_open",
    to: recipient.to,
    locale,
    vars: {
      recipientName: recipient.name,
      studentName,
      courseName: facts.courseName,
      teacherName: facts.teacherName,
      closesAt: facts.closesAt.toISOString(),
      surveyUrl: facts.surveyUrl,
    },
    dedupeKey: `student_survey_open:${facts.enrollmentId}:${facts.classGroupModuleId}:${facts.moduleEndsOn}:${recipient.kind}`,
  }));
}

/* ── Metrics (the supervision panel, OOC-175's Métricas tab) ─────────────── */

/** One answer as the metrics read it: never whose. */
export interface SurveyMetricsResponseInput {
  teacherId: string;
  teacherName: string;
  /** The groups of the version it was given with — for the labels. */
  groups: SurveyGroup[];
  scores: { key: string; score: number }[];
}

export interface SurveyItemAverage {
  key: string;
  label: SurveyText;
  groupKey: string;
  scoreSum: number;
  scoreCount: number;
}

export interface SurveyTotals {
  responses: number;
  scoreSum: number;
  scoreCount: number;
  /** Ratings of 4 or 5 — the automation's "% satisfied". */
  highCount: number;
}

export interface SurveyTeacherMetrics extends SurveyTotals {
  teacherId: string;
  teacherName: string;
  /** The two items with the lowest average, lowest first. */
  lowestItems: SurveyItemAverage[];
}

export interface SurveyMetricsMonth {
  totals: SurveyTotals;
  /** Every item with a rating, in the order of the newest version that has it. */
  items: SurveyItemAverage[];
  /** The three items with the lowest average, lowest first. */
  lowestItems: SurveyItemAverage[];
  teachers: SurveyTeacherMetrics[];
}

export const SURVEY_TEACHER_LOWEST = 2;
export const SURVEY_OVERALL_LOWEST = 3;
const HIGH_SCORE = 4;

/** a's average below b's, compared in integers (sum × count), never floats. */
function compareAverage(a: SurveyItemAverage, b: SurveyItemAverage): number {
  return a.scoreSum * b.scoreCount - b.scoreSum * a.scoreCount;
}

function emptyTotals(): SurveyTotals {
  return { responses: 0, scoreSum: 0, scoreCount: 0, highCount: 0 };
}

function addResponse(totals: SurveyTotals, response: SurveyMetricsResponseInput): void {
  totals.responses += 1;
  for (const { score } of response.scores) {
    totals.scoreSum += score;
    totals.scoreCount += 1;
    if (score >= HIGH_SCORE) totals.highCount += 1;
  }
}

/**
 * The month's numbers. `responses` comes oldest version first, so the label
 * of a key is the newest version's; the order of the items is that of the
 * newest version that has them.
 */
export function computeSurveyMetrics(responses: SurveyMetricsResponseInput[]): SurveyMetricsMonth {
  const labels = new Map<string, { label: SurveyText; groupKey: string; order: number }>();
  for (const response of responses) {
    let order = 0;
    for (const group of response.groups) {
      for (const item of group.items) labels.set(item.key, { label: item.label, groupKey: group.key, order: order++ });
    }
  }

  const itemAverages = (subset: SurveyMetricsResponseInput[]): SurveyItemAverage[] => {
    const byKey = new Map<string, SurveyItemAverage>();
    for (const response of subset) {
      for (const { key, score } of response.scores) {
        const known = labels.get(key);
        if (!known) continue;
        const entry = byKey.get(key) ?? { key, label: known.label, groupKey: known.groupKey, scoreSum: 0, scoreCount: 0 };
        entry.scoreSum += score;
        entry.scoreCount += 1;
        byKey.set(key, entry);
      }
    }
    return [...byKey.values()].sort((a, b) => labels.get(a.key)!.order - labels.get(b.key)!.order || a.key.localeCompare(b.key));
  };
  const lowest = (items: SurveyItemAverage[], n: number) =>
    [...items].sort((a, b) => compareAverage(a, b) || labels.get(a.key)!.order - labels.get(b.key)!.order).slice(0, n);

  const totals = emptyTotals();
  const byTeacher = new Map<string, { teacherName: string; totals: SurveyTotals; responses: SurveyMetricsResponseInput[] }>();
  for (const response of responses) {
    addResponse(totals, response);
    const teacher = byTeacher.get(response.teacherId) ?? { teacherName: response.teacherName, totals: emptyTotals(), responses: [] };
    addResponse(teacher.totals, response);
    teacher.responses.push(response);
    byTeacher.set(response.teacherId, teacher);
  }

  const items = itemAverages(responses);
  const teachers = [...byTeacher.entries()]
    .map(([teacherId, teacher]) => ({
      teacherId,
      teacherName: teacher.teacherName,
      ...teacher.totals,
      lowestItems: lowest(itemAverages(teacher.responses), SURVEY_TEACHER_LOWEST),
    }))
    // Lowest average first: the coordination reads the list from the top.
    .sort(
      (a, b) =>
        a.scoreSum * b.scoreCount - b.scoreSum * a.scoreCount || a.teacherName.localeCompare(b.teacherName, "es"),
    );

  return { totals, items, lowestItems: lowest(items, SURVEY_OVERALL_LOWEST), teachers };
}
