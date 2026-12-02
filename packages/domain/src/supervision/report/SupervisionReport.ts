import { z } from "zod";
import type { WeeklySlot } from "../../catalog/classGroupTeaching.js";
import { hasWrittenFeedback, type SupervisionRecord } from "../Supervision.js";
import { parseSupervisionNotes, type ParsedNotes } from "./reportText.js";
import { REPORT_SUMMARY_TOPICS, topTopics, type ReportTopic } from "./reportTopics.js";

/**
 * The monthly teacher report (OOC-174), frozen when generated: the PDF is
 * built from this on every download, never from today's supervisions. The
 * schema is strict on purpose — supervisor, scores, pyramid level and
 * incidents have no field here, so they cannot reach the teacher.
 */

const PointSchema = z.object({ topic: z.string().nullable(), text: z.string() }).strict();

const CardSchema = z
  .object({
    moduleLabel: z.string(),
    /** `HH:MM – HH:MM`, or empty when the run had no slot. */
    schedule: z.string(),
    sessionNumber: z.number().int(),
    /** The class day in Lima, `YYYY-MM-DD`. */
    sessionDate: z.string(),
    positives: z.array(PointSchema),
    improvements: z.array(PointSchema),
    closing: z.string().nullable(),
  })
  .strict();

export const SupervisionReportDataSchema = z
  .object({
    teacherName: z.string(),
    teacherFirstName: z.string(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    modules: z.array(z.string()),
    cards: z.array(CardSchema),
    summary: z.object({ strengths: z.array(z.string()), workOn: z.array(z.string()) }).strict(),
  })
  .strict();

export type ReportCard = z.infer<typeof CardSchema>;
export type SupervisionReportData = z.infer<typeof SupervisionReportDataSchema>;

export interface QualifiedSupervision {
  record: SupervisionRecord;
  parsed: ParsedNotes;
}

/** The words around the module number; the domain holds no copy. */
export interface ModuleLabels {
  module: (n: number) => string;
  fullCourse: string;
}

/**
 * The supervisions that make a card: written feedback (more than 3
 * characters, as the script counted) with at least one point left after
 * cleaning — a greeting-only text makes none. By class day, then record.
 */
export function qualifySupervisions(records: SupervisionRecord[]): QualifiedSupervision[] {
  return records
    .filter(hasWrittenFeedback)
    .map((record) => ({ record, parsed: parseSupervisionNotes(record.positiveNotes, record.improvementNotes) }))
    .filter(({ parsed }) => parsed.positives.length > 0 || parsed.improvements.length > 0)
    .sort(
      (a, b) =>
        a.record.sessionDate.localeCompare(b.record.sessionDate) || a.record.createdAt.getTime() - b.record.createdAt.getTime(),
    );
}

/** What the report was built from: a correction, a new or a removed supervision changes it. */
export function reportInputKey(qualified: QualifiedSupervision[]): string {
  return qualified
    .map(({ record }) => `${record.id}:${record.updatedAt.toISOString()}`)
    .sort()
    .join(",");
}

export function moduleLabelOf(r: Pick<SupervisionRecord, "courseName" | "module" | "fullCourse">, labels: ModuleLabels): string {
  if (r.fullCourse) return `${r.courseName} · ${labels.fullCourse}`;
  if (r.module !== null) return `${r.courseName} · ${labels.module(r.module)}`;
  return r.courseName;
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** The slot on the class's weekday, else the first one; `HH:MM – HH:MM`. */
export function scheduleForDay(slots: WeeklySlot[], sessionDate: string): string {
  const weekday = WEEKDAYS[new Date(`${sessionDate}T12:00:00Z`).getUTCDay()];
  const slot = slots.find((s) => s.weekday === weekday) ?? slots[0];
  return slot ? `${slot.startTime} – ${slot.endTime}` : "";
}

export function buildSupervisionReport(input: {
  teacherName: string;
  teacherFirstName: string;
  month: string;
  qualified: QualifiedSupervision[];
  topics: ReportTopic[];
  labels: ModuleLabels;
}): SupervisionReportData {
  const cards: ReportCard[] = input.qualified.map(({ record, parsed }) => ({
    moduleLabel: moduleLabelOf(record, input.labels),
    schedule: scheduleForDay(record.slots, record.sessionDate),
    sessionNumber: record.sessionNumber,
    sessionDate: record.sessionDate,
    positives: parsed.positives,
    improvements: parsed.improvements,
    closing: parsed.closing,
  }));
  return {
    teacherName: input.teacherName,
    teacherFirstName: input.teacherFirstName,
    month: input.month,
    modules: [...new Set(cards.map((c) => c.moduleLabel))],
    cards,
    summary: {
      strengths: topTopics(
        cards.map((c) => c.positives),
        input.topics,
        REPORT_SUMMARY_TOPICS,
      ),
      workOn: topTopics(
        cards.map((c) => c.improvements),
        input.topics,
        REPORT_SUMMARY_TOPICS,
      ),
    },
  };
}
