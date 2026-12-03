import { UnableToProcessEntryError } from "../shared/base/errors/UnableToProcessEntryError.js";
import type { GradeValue } from "./Grade.js";
import {
  computeExamGrade,
  isValidExamScore,
  type AssessmentScheme,
  type ExamScores,
  type GradeAssessment,
  type GradeExams,
} from "./examGrade.js";

export * from "./examGrade.js";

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
