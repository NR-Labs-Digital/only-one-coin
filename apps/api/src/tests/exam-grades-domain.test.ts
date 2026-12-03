import {
  checkExamScores,
  computeExamGrade,
  examMaxPoints,
  examPoints,
  resolveGradeInput,
  type AssessmentScheme,
  type ExamScores,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";
import { ADULTS, KIDS } from "./fakes/assessment.js";

/**
 * OOC-181: the module's grade made from exams. Every row of the ticket's two
 * case tables — regular and intensive — for Kids and for Adults, and every
 * band at its edges.
 */

/** Each exam at its top score — what a perfect sheet types. */
function top(scheme: AssessmentScheme): ExamScores {
  return Object.fromEntries(scheme.exams.map((exam) => [exam.key, exam.maxInput]));
}

function missing(scheme: AssessmentScheme, keys: string[], base = top(scheme)): ExamScores {
  return { ...base, ...Object.fromEntries(keys.map((key) => [key, "not_sat" as const])) };
}

function allMissing(scheme: AssessmentScheme): ExamScores {
  return missing(
    scheme,
    scheme.exams.map((exam) => exam.key),
  );
}

describe.each([
  ["Adults", ADULTS, ["speaking_1", "reading_1"], "speaking_1"],
  ["Kids", KIDS, ["quiz_1", "video_2"], "quiz_1"],
] as const)("%s scheme", (_name, scheme, twoRegular, oneRegular) => {
  it("adds up to 20 at the top of every exam", () => {
    expect(scheme.exams.reduce((sum, exam) => sum + examMaxPoints(exam), 0)).toBe(20);
    expect(computeExamGrade(scheme, false, top(scheme)).value).toEqual({ kind: "score", score: 20 });
  });

  describe("regular group", () => {
    it("no exam sat → 0, not DA", () => {
      expect(computeExamGrade(scheme, false, allMissing(scheme))).toMatchObject({
        value: { kind: "score", score: 0 },
        reason: { kind: "none_sat" },
      });
    });

    it("two regular exams missed → DA, even with FWE and FOE sat", () => {
      expect(computeExamGrade(scheme, false, missing(scheme, [...twoRegular]))).toMatchObject({
        value: { kind: "did_not_sit" },
        reason: { kind: "did_not_sit", regularMissed: 2, finalMissed: 0 },
      });
    });

    it.each(["fwe", "foe"])("a final exam missed (%s) → DA", (key) => {
      expect(computeExamGrade(scheme, false, missing(scheme, [key]))).toMatchObject({
        value: { kind: "did_not_sit" },
        reason: { kind: "did_not_sit", regularMissed: 0, finalMissed: 1 },
      });
    });

    it("one regular exam missed → that exam is 0 and the grade is summed", () => {
      const exam = scheme.exams.find((candidate) => candidate.key === oneRegular)!;
      expect(computeExamGrade(scheme, false, missing(scheme, [oneRegular]))).toMatchObject({
        value: { kind: "score", score: 20 - examMaxPoints(exam) },
        reason: { kind: "computed", missed: 1 },
      });
    });

    it("everything sat: the sum, compared with the pass mark elsewhere", () => {
      const low = Object.fromEntries(scheme.exams.map((exam) => [exam.key, 0]));
      expect(computeExamGrade(scheme, false, low)).toMatchObject({
        value: { kind: "score", score: 0 },
        reason: { kind: "computed", missed: 0 },
      });
    });
  });

  describe("intensive group — never DA", () => {
    it("no exam sat → 0", () => {
      expect(computeExamGrade(scheme, true, allMissing(scheme))).toMatchObject({
        value: { kind: "score", score: 0 },
        reason: { kind: "none_sat" },
      });
    });

    it("regular and final exams missed are each 0, and the grade is summed", () => {
      const fwe = scheme.exams.find((exam) => exam.key === "fwe")!;
      const lost = examMaxPoints(fwe) + twoRegular.reduce((sum, key) => sum + examMaxPoints(scheme.exams.find((exam) => exam.key === key)!), 0);
      expect(computeExamGrade(scheme, true, missing(scheme, [...twoRegular, "fwe"]))).toMatchObject({
        value: { kind: "score", score: 20 - lost },
        reason: { kind: "computed", missed: 3 },
      });
    });

    it("everything sat: the sum", () => {
      expect(computeExamGrade(scheme, true, top(scheme)).value).toEqual({ kind: "score", score: 20 });
    });
  });
});

describe("participation (P)", () => {
  it("is the regular exams' points", () => {
    expect(computeExamGrade(ADULTS, false, top(ADULTS)).participation).toBe(12);
    expect(computeExamGrade(KIDS, false, top(KIDS)).participation).toBe(6);
  });
});

describe("bands", () => {
  const exam = (scheme: AssessmentScheme, key: string) => scheme.exams.find((candidate) => candidate.key === key)!;

  it.each([
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 1],
    [4, 2],
    [5, 2],
    [6, 3],
    [7, 3],
  ])("Adults Reading: %s → %s", (score, points) => expect(examPoints(exam(ADULTS, "reading_1"), score)).toBe(points));

  it.each([
    [0, 0],
    [9, 0],
    [10, 1],
    [20, 1],
    [21, 2],
    [40, 2],
    [41, 3],
    [60, 3],
    [61, 4],
    [80, 4],
  ])("Adults FWE: %s → %s", (score, points) => expect(examPoints(exam(ADULTS, "fwe"), score)).toBe(points));

  it.each([
    [0, 0],
    [13, 0],
    [14, 1],
    [20, 1],
  ])("Kids quiz: %s → %s (its own 14, not the pass mark)", (score, points) =>
    expect(examPoints(exam(KIDS, "quiz_1"), score)).toBe(points),
  );

  it.each([
    [0, 0],
    [20, 0],
    [21, 1],
    [30, 1],
    [31, 2],
    [50, 3],
    [51, 4],
    [70, 5],
    [71, 6],
    [90, 7],
    [91, 8],
    [100, 8],
  ])("Kids FWE: %s → %s", (score, points) => expect(examPoints(exam(KIDS, "fwe"), score)).toBe(points));

  it("a direct grade is its own points", () => {
    expect(examPoints(exam(ADULTS, "foe"), 3)).toBe(3);
    expect(examPoints(exam(KIDS, "video_1"), 2)).toBe(2);
  });
});

describe("checkExamScores", () => {
  it.each([
    ["a decimal", { fwe: 40.5 }],
    ["a negative score", { speaking_1: -1 }],
    ["Adults FWE above 80", { fwe: 81 }],
    ["Adults FOE above 4", { foe: 5 }],
  ])("refuses %s", (_label, override) => {
    expect(() => checkExamScores(ADULTS, { ...top(ADULTS), ...override })).toThrow(
      expect.objectContaining({ reason: "teaching.grade_exam_out_of_range" }),
    );
  });

  it("refuses an exam missing or one the scheme does not have", () => {
    const { foe: _dropped, ...withoutFoe } = top(ADULTS);
    expect(() => checkExamScores(ADULTS, withoutFoe)).toThrow(expect.objectContaining({ reason: "teaching.grade_exams_mismatch" }));
    expect(() => checkExamScores(ADULTS, { ...top(ADULTS), quiz_1: 3 })).toThrow(
      expect.objectContaining({ reason: "teaching.grade_exams_mismatch" }),
    );
  });

  it("refuses text other than not_sat", () => {
    expect(() => checkExamScores(ADULTS, { ...top(ADULTS), fwe: "da" as never })).toThrow(
      expect.objectContaining({ reason: "teaching.grade_exam_out_of_range" }),
    );
  });

  it("returns the scores in the scheme's order", () => {
    const reversed = Object.fromEntries(Object.entries(top(KIDS)).reverse());
    expect(Object.keys(checkExamScores(KIDS, reversed))).toEqual(KIDS.exams.map((exam) => exam.key));
  });
});

describe("resolveGradeInput", () => {
  it("takes only a final grade on a course without a scheme", () => {
    expect(resolveGradeInput(null, { kind: "final", value: { kind: "score", score: 13.5 } })).toEqual({
      value: { kind: "score", score: 13.5 },
      exams: null,
    });
    expect(() => resolveGradeInput(null, { kind: "exams", scores: top(ADULTS) })).toThrow(
      expect.objectContaining({ reason: "teaching.grade_exams_not_expected" }),
    );
  });

  it("takes only exams on a course with one, and computes the grade with the scheme frozen", () => {
    const assessment = { scheme: KIDS, intensive: true };
    expect(() => resolveGradeInput(assessment, { kind: "final", value: { kind: "score", score: 15 } })).toThrow(
      expect.objectContaining({ reason: "teaching.grade_exams_required" }),
    );
    expect(resolveGradeInput(assessment, { kind: "exams", scores: missing(KIDS, ["fwe"]) })).toEqual({
      value: { kind: "score", score: 12 },
      exams: { schemeId: KIDS.id, intensive: true, scores: missing(KIDS, ["fwe"]) },
    });
  });
});
