import type { WeeklySlot } from "../catalog/classGroupTeaching.js";
import {
  SupervisionFieldInvalidError,
  SupervisionScoresMismatchError,
  SupervisionSessionDateInFutureError,
} from "./errors.js";

/**
 * One class supervision (OOC-168): a supervisor watches a class of a module
 * run and rates its teacher on the criteria of a form version. The form is
 * data — the 2027 version is seeded by migration 0086 — and every supervision
 * keeps the version it was filled in with.
 */

/** When the teacher entered the class, as the 2027 form offers it. */
export const SUPERVISION_ARRIVALS = ["early", "on_time", "late_minor", "late_moderate", "late_major"] as const;
export type SupervisionArrival = (typeof SUPERVISION_ARRIVALS)[number];

/** Device problems seen in the class; `none` stands alone. */
export const SUPERVISION_DEVICE_ISSUES = ["audio", "camera", "connection", "device", "none"] as const;
export type SupervisionDeviceIssue = (typeof SUPERVISION_DEVICE_ISSUES)[number];

export const MAX_SUPERVISION_NOTES_LENGTH = 5000;
export const MIN_SUPERVISION_SCORE = 1;
export const MAX_SUPERVISION_SCORE = 5;

export interface SupervisionFormCriterion {
  key: string;
  /** The client's text, in Spanish: data of the version, not a locale string. */
  label: string;
}

export interface SupervisionFormGroup {
  key: string;
  label: string;
  criteria: SupervisionFormCriterion[];
}

export interface SupervisionForm {
  id: string;
  version: string;
  groups: SupervisionFormGroup[];
}

/** What the person fills in — the same body for recording and correcting. */
export interface SupervisionFields {
  /** The day of the class in Lima, `YYYY-MM-DD` — not the day of the record. */
  sessionDate: string;
  sessionNumber: number;
  studentsConnected: number;
  classroomCount: number;
  deviceIssues: SupervisionDeviceIssue[];
  arrival: SupervisionArrival;
  requiresFollowUp: boolean;
  positiveNotes: string | null;
  improvementNotes: string | null;
  /** Criterion key → rating 1 to 5, exactly the keys of the version. */
  scores: Record<string, number>;
}

/** A module run a supervisor may pick: in progress or finished, with a teacher. */
export interface SupervisableModuleRun {
  classGroupModuleId: string;
  classGroupId: string;
  classGroupCode: string;
  courseName: string;
  periodName: string;
  teacherId: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  slots: WeeklySlot[];
}

export interface SupervisionRecord extends SupervisionFields {
  id: string;
  formId: string;
  formVersion: string;
  /** The groups and criteria of that version: what the person rated against. */
  formGroups: SupervisionFormGroup[];
  supervisorUserId: string;
  supervisorName: string | null;
  classGroupModuleId: string;
  classGroupId: string;
  classGroupCode: string;
  courseName: string;
  /** Frozen from the module run when recorded: the class that happened. */
  teacherId: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  slots: WeeklySlot[];
  createdAt: Date;
  updatedAt: Date;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Postgres' `integer`: a count past it is a typo, refused as the field's error rather than a failed insert. */
const MAX_COUNT = 2_147_483_647;

const isWholeAtLeast = (value: number, min: number) => Number.isInteger(value) && value >= min && value <= MAX_COUNT;

function notes(value: string | null, path: "positiveNotes" | "improvementNotes"): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) return null;
  if (trimmed.length > MAX_SUPERVISION_NOTES_LENGTH) throw new SupervisionFieldInvalidError({ path });
  return trimmed;
}

/**
 * Checks a filled-in form against its version and returns it normalized
 * (feedback trimmed, blank → null). `today` is Lima's calendar day: a class
 * cannot be supervised before it happens.
 */
export function normalizeSupervisionFields(
  fields: SupervisionFields,
  form: SupervisionForm,
  today: string,
): SupervisionFields {
  if (!DATE.test(fields.sessionDate) || Number.isNaN(Date.parse(`${fields.sessionDate}T00:00:00Z`))) {
    throw new SupervisionFieldInvalidError({ path: "sessionDate" });
  }
  if (fields.sessionDate > today) throw new SupervisionSessionDateInFutureError();
  if (!isWholeAtLeast(fields.sessionNumber, 1)) throw new SupervisionFieldInvalidError({ path: "sessionNumber" });
  if (!isWholeAtLeast(fields.studentsConnected, 0)) throw new SupervisionFieldInvalidError({ path: "studentsConnected" });
  if (!isWholeAtLeast(fields.classroomCount, 1)) throw new SupervisionFieldInvalidError({ path: "classroomCount" });

  const issues = new Set(fields.deviceIssues);
  if (
    issues.size === 0 ||
    issues.size !== fields.deviceIssues.length ||
    [...issues].some((issue) => !SUPERVISION_DEVICE_ISSUES.includes(issue)) ||
    (issues.has("none") && issues.size > 1)
  ) {
    throw new SupervisionFieldInvalidError({ path: "deviceIssues" });
  }
  if (!SUPERVISION_ARRIVALS.includes(fields.arrival)) throw new SupervisionFieldInvalidError({ path: "arrival" });

  const expected = form.groups.flatMap((group) => group.criteria.map((criterion) => criterion.key));
  const given = Object.keys(fields.scores);
  if (given.length !== expected.length || expected.some((key) => !(key in fields.scores))) {
    throw new SupervisionScoresMismatchError();
  }
  for (const key of expected) {
    const score = fields.scores[key]!;
    if (!Number.isInteger(score) || score < MIN_SUPERVISION_SCORE || score > MAX_SUPERVISION_SCORE) {
      throw new SupervisionFieldInvalidError({ path: `scores.${key}` });
    }
  }

  return {
    ...fields,
    deviceIssues: SUPERVISION_DEVICE_ISSUES.filter((issue) => issues.has(issue)),
    positiveNotes: notes(fields.positiveNotes, "positiveNotes"),
    improvementNotes: notes(fields.improvementNotes, "improvementNotes"),
    scores: Object.fromEntries(expected.map((key) => [key, fields.scores[key]!])),
  };
}

const COMPARED: (keyof SupervisionFields)[] = [
  "sessionDate",
  "sessionNumber",
  "studentsConnected",
  "classroomCount",
  "deviceIssues",
  "arrival",
  "requiresFollowUp",
  "positiveNotes",
  "improvementNotes",
  "scores",
];

const sameValue = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && [...a].sort().join() === [...b].sort().join();
  if (a && b && typeof a === "object" && typeof b === "object") {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    return [...keys].every((key) => left[key] === right[key]);
  }
  return a === b;
};

/** The names of the fields a correction changes (`scores` as one), for the audit log. */
export function changedSupervisionFields(before: SupervisionFields, after: SupervisionFields): string[] {
  return COMPARED.filter((field) => !sameValue(before[field], after[field]));
}

/** A supervision has written feedback when either text says something (as the Apps Script counted it). */
export function hasWrittenFeedback(record: Pick<SupervisionFields, "positiveNotes" | "improvementNotes">): boolean {
  return [record.positiveNotes, record.improvementNotes].some((text) => (text?.trim().length ?? 0) > 3);
}
