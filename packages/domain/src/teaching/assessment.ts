import { UnableToProcessEntryError } from "../shared/base/errors/UnableToProcessEntryError.js";
import type { GradeValue } from "./Grade.js";

/**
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

/**
 * Checks what the client sent against the scheme: every exam once, nothing
 * else, each an integer within the exam's range or "not_sat". Returns the
 * scores in the scheme's order — the shape that is stored and compared.
 */
export function checkExamScores(scheme: AssessmentScheme, scores: ExamScores): ExamScores {
  const keys = new Set(scheme.exams.map((exam) => exam.key));
  const sent = Object.keys(scores);
  if (sent.length !== keys.size || sent.some((key) => !keys.has(key))) {
    throw new UnableToProcessEntryError({
      reason: "teaching.grade_exams_mismatch",
      message: "Every exam of the course's scheme, once — a score or not sat.",
    });
  }
  const checked: ExamScores = {};
  for (const exam of scheme.exams) {
    const score = scores[exam.key];
    if (score !== "not_sat" && (typeof score !== "number" || !isValidExamScore(exam, score))) {
      throw new UnableToProcessEntryError({
        reason: "teaching.grade_exam_out_of_range",
        message: `Exam ${exam.label} takes a whole score from 0 to ${exam.maxInput}.`,
      });
    }
    checked[exam.key] = score;
  }
  return checked;
}

export function sameExamScores(a: ExamScores | null, b: ExamScores | null): boolean {
  if (a === null || b === null) return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** What a grade posting or change carries: the final grade typed, or the exams (OOC-181). */
export type GradeInput = { kind: "final"; value: GradeValue } | { kind: "exams"; scores: ExamScores };

/** A grade input resolved against how it is graded: the final value, and the exams behind it. */
export interface ResolvedGrade {
  value: GradeValue;
  exams: GradeExams | null;
}

/**
 * Resolves an input against how this grade is graded: with a scheme, only by
 * exams, and the final grade is computed; without one, only the final grade.
 * For a posting the assessment is the course's today; for a change, the one
 * frozen on the grade — a grade keeps the shape it was posted with.
 */
export function resolveGradeInput(assessment: GradeAssessment | null, input: GradeInput): ResolvedGrade {
  if (assessment === null) {
    if (input.kind === "exams") {
      throw new UnableToProcessEntryError({
        reason: "teaching.grade_exams_not_expected",
        message: "This grade is a single final grade — the course has no assessment scheme.",
      });
    }
    return { value: input.value, exams: null };
  }
  if (input.kind === "final") {
    throw new UnableToProcessEntryError({
      reason: "teaching.grade_exams_required",
      message: "This course is graded by exam: send each exam's score.",
    });
  }
  const scores = checkExamScores(assessment.scheme, input.scores);
  const { value } = computeExamGrade(assessment.scheme, assessment.intensive, scores);
  return { value, exams: { schemeId: assessment.scheme.id, intensive: assessment.intensive, scores } };
}

/** Reads assessment schemes and which one a class group's course follows. */
export interface IAssessmentSchemeRepository {
  /** Every scheme, oldest first — the course form's list. */
  list(): Promise<AssessmentScheme[]>;
  byId(id: string): Promise<AssessmentScheme | null>;
  /** The scheme and intensive flag of the class group's course today; null = graded by a single final grade. */
  ofClassGroup(classGroupId: string): Promise<GradeAssessment | null>;
}

/**
 * How a grade already posted is changed (OOC-181): by exam with the scheme and
 * intensive flag frozen on it, or by a single final grade when it was posted
 * that way — whatever the course follows today.
 */
export async function assessmentOfGrade(
  assessments: IAssessmentSchemeRepository,
  exams: GradeExams | null,
): Promise<GradeAssessment | null> {
  if (exams === null) return null;
  const scheme = await assessments.byId(exams.schemeId);
  if (!scheme) throw new Error(`assessment scheme ${exams.schemeId} of a recorded grade is missing`);
  return { scheme, intensive: exams.intensive };
}

/**
 * Every scheme a sheet needs to draw its grades: the course's today and the
 * ones frozen on grades already posted (a grade keeps its own), each once.
 */
export async function schemesOfGrades(
  assessments: IAssessmentSchemeRepository,
  grades: ReadonlyArray<{ exams: GradeExams | null }>,
  assessment: GradeAssessment | null,
): Promise<AssessmentScheme[]> {
  const ids = new Set(grades.flatMap((grade) => (grade.exams ? [grade.exams.schemeId] : [])));
  if (assessment) ids.delete(assessment.scheme.id);
  const frozen = await Promise.all([...ids].map((id) => assessments.byId(id)));
  return [...(assessment ? [assessment.scheme] : []), ...frozen.filter((scheme): scheme is AssessmentScheme => scheme !== null)];
}
