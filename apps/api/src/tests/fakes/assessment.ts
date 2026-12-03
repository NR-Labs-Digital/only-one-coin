import type { AssessmentScheme, GradeAssessment, IAssessmentSchemeRepository } from "@ooc/domain";

/** The two schemes 0095 seeds (OOC-181), as the tests read them. */
export const ADULTS: AssessmentScheme = {
  id: "018f2b5c-1810-7000-8000-000000000001",
  key: "adults",
  name: "Adultos",
  exams: [
    { key: "speaking_1", label: "Speaking 1", section: "regular", maxInput: 3, bands: null },
    {
      key: "reading_1",
      label: "Reading 1",
      section: "regular",
      maxInput: 7,
      bands: [
        { from: 0, to: 1, points: 0 },
        { from: 2, to: 3, points: 1 },
        { from: 4, to: 5, points: 2 },
        { from: 6, to: 7, points: 3 },
      ],
    },
    {
      key: "reading_2",
      label: "Reading 2",
      section: "regular",
      maxInput: 7,
      bands: [
        { from: 0, to: 1, points: 0 },
        { from: 2, to: 3, points: 1 },
        { from: 4, to: 5, points: 2 },
        { from: 6, to: 7, points: 3 },
      ],
    },
    { key: "writing", label: "Writing", section: "regular", maxInput: 3, bands: null },
    {
      key: "fwe",
      label: "FWE",
      section: "final",
      maxInput: 80,
      bands: [
        { from: 0, to: 9, points: 0 },
        { from: 10, to: 20, points: 1 },
        { from: 21, to: 40, points: 2 },
        { from: 41, to: 60, points: 3 },
        { from: 61, to: 80, points: 4 },
      ],
    },
    { key: "foe", label: "FOE", section: "final", maxInput: 4, bands: null },
  ],
};

export const KIDS: AssessmentScheme = {
  id: "018f2b5c-1810-7000-8000-000000000002",
  key: "kids",
  name: "Kids",
  exams: [
    {
      key: "quiz_1",
      label: "Quiz 1",
      section: "regular",
      maxInput: 20,
      bands: [
        { from: 0, to: 13, points: 0 },
        { from: 14, to: 20, points: 1 },
      ],
    },
    {
      key: "quiz_2",
      label: "Quiz 2",
      section: "regular",
      maxInput: 20,
      bands: [
        { from: 0, to: 13, points: 0 },
        { from: 14, to: 20, points: 1 },
      ],
    },
    { key: "video_1", label: "Video 1", section: "regular", maxInput: 2, bands: null },
    { key: "video_2", label: "Video 2", section: "regular", maxInput: 2, bands: null },
    {
      key: "fwe",
      label: "FWE",
      section: "final",
      maxInput: 100,
      bands: [
        { from: 0, to: 20, points: 0 },
        { from: 21, to: 30, points: 1 },
        { from: 31, to: 40, points: 2 },
        { from: 41, to: 50, points: 3 },
        { from: 51, to: 60, points: 4 },
        { from: 61, to: 70, points: 5 },
        { from: 71, to: 80, points: 6 },
        { from: 81, to: 90, points: 7 },
        { from: 91, to: 100, points: 8 },
      ],
    },
    { key: "foe", label: "FOE", section: "final", maxInput: 6, bands: null },
  ],
};

export class FakeAssessmentSchemes implements IAssessmentSchemeRepository {
  /** How the class group's course grades today; null = a single final grade. */
  course: GradeAssessment | null = null;

  async list() {
    return [ADULTS, KIDS];
  }

  async byId(id: string) {
    return [ADULTS, KIDS].find((scheme) => scheme.id === id) ?? null;
  }

  async ofClassGroup() {
    return this.course;
  }
}
