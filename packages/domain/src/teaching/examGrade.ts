import type { GradeValue } from "./Grade.js";

/**
 * The pure half of grading by exam — types and the calculation, with no
 * runtime import, so the app's client screens can run the same rule the API
 * runs (`@ooc/domain/assessment`). The checks that throw domain errors live
 * in `assessment.ts`, which re-exports all of this.
 *
 * Grades by exam (OOC-181, decisions of 03/12/2026 with Miguel — to confirm
 * with the client). A course may follow an assessment scheme: the module's
 * grade is then the sum of its exams, each converted from what the teacher
 * types (a direct grade, or a Forms score) to points. Exams, bands and maxima
 * are data (`assessment_schemes`), never code — another language's scheme is
 * one more row.
 */

/** A regular exam counts in P (participation); a final one stands on its own (FWE, FOE). */
export const ASSESSMENT_SECTIONS = ["regular", "final"] as const;
export type AssessmentSection = (typeof ASSESSMENT_SECTIONS)[number];

/** Scores from `from` to `to`, both included, are worth `points`. */
export interface ScoreBand {
  from: number;
  to: number;
  points: number;
}

export interface AssessmentExam {
  /** Stable id within the scheme — the key of `exam_scores`. */
  key: string;
  /** The exam's own name ("Speaking 1", "FWE") — data, like a course's name. */
  label: string;
  section: AssessmentSection;
  /** The highest score the teacher may type; the lowest is 0. Integers only. */
  maxInput: number;
  /** How a score turns into points; null = the score is the points (a direct grade). */
  bands: ScoreBand[] | null;
}

export interface AssessmentScheme {
  id: string;
  key: string;
  /** "Adultos", "Kids" — catalog data, like a course's name. */
  name: string;
  /** In the order the sheet shows them. */
  exams: AssessmentExam[];
}

/** How a course grades today: its scheme, and whether its groups are intensive (no DA). */
export interface GradeAssessment {
  scheme: AssessmentScheme;
  intensive: boolean;
}

/** What the teacher typed for one exam: the score, or "not_sat" (*No rindió*). */
export type ExamScore = number | "not_sat";
export type ExamScores = Record<string, ExamScore>;

/** A grade's exams as recorded, with the scheme and the intensive flag frozen on it. */
export interface GradeExams {
  schemeId: string;
  intensive: boolean;
  scores: ExamScores;
}

/** Why the final grade is what it is — the sheet says it in the user's language. */
export type ExamGradeReason =
  /** No exam sat: the grade is 0 (it wins over a final exam missed — OOC-181 proposal). */
  | { kind: "none_sat" }
  /** A regular group missed a final exam, or two or more regular ones. */
  | { kind: "did_not_sit"; finalMissed: number; regularMissed: number }
  /** Summed; each exam not sat counted as 0. */
  | { kind: "computed"; missed: number };

export interface ExamGradeResult {
  value: GradeValue;
  /** Points per exam key; an exam not sat is 0. */
  points: Record<string, number>;
  /** P: the regular exams' points. */
  participation: number;
  reason: ExamGradeReason;
}

/** The most an exam is worth. */
export function examMaxPoints(exam: AssessmentExam): number {
  return exam.bands === null ? exam.maxInput : Math.max(0, ...exam.bands.map((band) => band.points));
}

/** The points a score is worth on this exam — the score itself, or its band's. */
export function examPoints(exam: AssessmentExam, score: number): number {
  if (exam.bands === null) return score;
  const band = exam.bands.find((candidate) => score >= candidate.from && score <= candidate.to);
  if (!band) throw new Error(`score ${score} falls in no band of exam ${exam.key}`);
  return band.points;
}

/** An integer from 0 to the exam's highest score. */
export function isValidExamScore(exam: AssessmentExam, score: number): boolean {
  return Number.isInteger(score) && score >= 0 && score <= exam.maxInput;
}

/**
 * The final grade of a set of exam scores, with OOC-181's rules:
 *
 * - no exam sat → 0, regular and intensive alike;
 * - an intensive group never gets DA: each exam not sat is worth 0;
 * - a regular group is DA when it missed a final exam, or two or more regular
 *   ones; one regular exam missed is worth 0 and the grade is summed.
 *
 * Expects scores already checked (`checkExamScores`); pure, so the sheet runs
 * it on screen before saving and the API runs it again to write.
 */
export function computeExamGrade(scheme: AssessmentScheme, intensive: boolean, scores: ExamScores): ExamGradeResult {
  const points: Record<string, number> = {};
  let participation = 0;
  let total = 0;
  let regularMissed = 0;
  let finalMissed = 0;

  for (const exam of scheme.exams) {
    const score = scores[exam.key];
    const earned = score === undefined || score === "not_sat" ? 0 : examPoints(exam, score);
    if (score === undefined || score === "not_sat") {
      if (exam.section === "regular") regularMissed += 1;
      else finalMissed += 1;
    }
    points[exam.key] = earned;
    total += earned;
    if (exam.section === "regular") participation += earned;
  }

  const missed = regularMissed + finalMissed;
  if (missed === scheme.exams.length) {
    return { value: { kind: "score", score: 0 }, points, participation, reason: { kind: "none_sat" } };
  }
  if (!intensive && (finalMissed > 0 || regularMissed >= 2)) {
    return {
      value: { kind: "did_not_sit" },
      points,
      participation,
      reason: { kind: "did_not_sit", finalMissed, regularMissed },
    };
  }
  return { value: { kind: "score", score: total }, points, participation, reason: { kind: "computed", missed } };
}

