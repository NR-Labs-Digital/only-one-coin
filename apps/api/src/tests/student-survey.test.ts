import { describe, expect, it } from "vitest";
import {
  GetSurveyMetricsUseCase,
  ListPortalSurveysUseCase,
  SendSurveyInvitationsUseCase,
  StudentSurveyAnswerInvalidError,
  StudentSurveyNotOpenError,
  StudentSurveyOutdatedError,
  StudentSurveyRulesInvalidError,
  SubmitSurveyAnswerUseCase,
  UpdateSurveyRulesUseCase,
  computeSurveyMetrics,
  isSurveyOpen,
  normalizeSurveyAnswer,
  normalizeSurveyRules,
  openSurveyEndDays,
  surveyWindow,
  type EmailNotification,
  type EnrollmentEmailContext,
  type IStudentSurveyRepository,
  type PortalSurveyCandidate,
  type SurveyAnswer,
  type SurveyCandidate,
  type SurveyForm,
  type SurveyMetricsResponseInput,
  type SurveyRespondent,
  type SurveyRuleField,
  type SurveyRules,
} from "@ooc/domain";

/** The students' survey of their teacher (OOC-165). */

const RULES: SurveyRules = { enabled: true, daysBeforeEnd: 4, openHours: 48 };

const text = (es: string) => ({ "es-PE": es, "pt-BR": es, en: es });

const FORM: SurveyForm = {
  id: "form-2027",
  version: "2027",
  groups: [
    { key: "A", label: text("Dominio"), items: [{ key: "A1", label: text("Domina"), }, { key: "A2", label: text("Ejemplos") }] },
    { key: "B", label: text("Clase"), items: [{ key: "B1", label: text("Dinámica") }] },
  ],
};

describe("the survey window", () => {
  it("opens at 09:00 Lima, days before the end day, and lasts the hours configured", () => {
    // Ends on the 20th: opens on the 16th at 09:00 Lima (14:00 UTC), closes 48 h later.
    expect(surveyWindow("2026-12-20", RULES)).toEqual({
      opensAt: new Date("2026-12-16T14:00:00Z"),
      closesAt: new Date("2026-12-18T14:00:00Z"),
    });
  });

  it("is open from the first instant and closed at the last", () => {
    expect(isSurveyOpen("2026-12-20", RULES, new Date("2026-12-16T13:59:59Z"))).toBe(false);
    expect(isSurveyOpen("2026-12-20", RULES, new Date("2026-12-16T14:00:00Z"))).toBe(true);
    expect(isSurveyOpen("2026-12-20", RULES, new Date("2026-12-18T13:59:59Z"))).toBe(true);
    expect(isSurveyOpen("2026-12-20", RULES, new Date("2026-12-18T14:00:00Z"))).toBe(false);
  });

  it("never opens while the survey is off", () => {
    expect(isSurveyOpen("2026-12-20", { ...RULES, enabled: false }, new Date("2026-12-17T00:00:00Z"))).toBe(false);
    expect(openSurveyEndDays(new Date("2026-12-17T00:00:00Z"), { ...RULES, enabled: false })).toEqual([]);
  });

  it("lists the end days whose window is open now", () => {
    // 17th, 10:00 Lima: the 20th opened yesterday, the 21st opened an hour ago.
    expect(openSurveyEndDays(new Date("2026-12-17T15:00:00Z"), RULES)).toEqual(["2026-12-20", "2026-12-21"]);
    // 17th, 08:00 Lima: the 21st has not opened yet; the 19th closed at 09:00 today.
    expect(openSurveyEndDays(new Date("2026-12-17T13:00:00Z"), RULES)).toEqual(["2026-12-19", "2026-12-20"]);
  });

  it("follows the settings: a longer window holds more days, zero days opens on the end day", () => {
    expect(openSurveyEndDays(new Date("2026-12-17T15:00:00Z"), { ...RULES, openHours: 96 })).toEqual([
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
    ]);
    expect(openSurveyEndDays(new Date("2026-12-17T15:00:00Z"), { ...RULES, daysBeforeEnd: 0, openHours: 24 })).toEqual(["2026-12-17"]);
  });

  it("crosses months and years", () => {
    expect(openSurveyEndDays(new Date("2026-12-29T15:00:00Z"), RULES)).toEqual(["2027-01-01", "2027-01-02"]);
  });
});

describe("an answer", () => {
  it("takes exactly one whole rating from 1 to 5 per item and trims the comment", () => {
    expect(normalizeSurveyAnswer(FORM, { scores: { A1: 5, A2: 1, B1: 3 }, comment: "  Muy buena  " })).toEqual({
      scores: { A1: 5, A2: 1, B1: 3 },
      comment: "Muy buena",
    });
    expect(normalizeSurveyAnswer(FORM, { scores: { A1: 5, A2: 1, B1: 3 }, comment: "   " }).comment).toBeNull();
    expect(normalizeSurveyAnswer(FORM, { scores: { A1: 5, A2: 1, B1: 3 }, comment: null }).comment).toBeNull();
  });

  it("refuses a missing, extra or out-of-range rating, naming it", () => {
    const pathOf = (scores: Record<string, unknown>, comment: unknown = null) => {
      try {
        normalizeSurveyAnswer(FORM, { scores, comment });
      } catch (error) {
        expect(error).toBeInstanceOf(StudentSurveyAnswerInvalidError);
        return (error as StudentSurveyAnswerInvalidError).path;
      }
      return null;
    };
    expect(pathOf({ A1: 5, A2: 1 })).toBe("scores");
    expect(pathOf({ A1: 5, A2: 1, B1: 3, Z9: 1 })).toBe("scores");
    expect(pathOf({ A1: 5, A2: 0, B1: 3 })).toBe("scores.A2");
    expect(pathOf({ A1: 5, A2: 6, B1: 3 })).toBe("scores.A2");
    expect(pathOf({ A1: 4.5, A2: 1, B1: 3 })).toBe("scores.A1");
    expect(pathOf({ A1: "5", A2: 1, B1: 3 })).toBe("scores.A1");
    expect(pathOf({ A1: 5, A2: 1, B1: 3 }, "x".repeat(2001))).toBe("comment");
  });
});

describe("the settings", () => {
  it("are kept within their bounds", () => {
    expect(normalizeSurveyRules({ enabled: false, daysBeforeEnd: 0, openHours: 336 })).toEqual({
      enabled: false,
      daysBeforeEnd: 0,
      openHours: 336,
    });
    expect(() => normalizeSurveyRules({ ...RULES, daysBeforeEnd: 31 })).toThrow(StudentSurveyRulesInvalidError);
    expect(() => normalizeSurveyRules({ ...RULES, openHours: 0 })).toThrow(StudentSurveyRulesInvalidError);
    expect(() => normalizeSurveyRules({ ...RULES, openHours: 1.5 })).toThrow(StudentSurveyRulesInvalidError);
  });
});

const response = (teacherId: string, scores: Record<string, number>): SurveyMetricsResponseInput => ({
  teacherId,
  teacherName: teacherId === "t1" ? "Ana Torres" : "Beto Ruiz",
  groups: FORM.groups,
  scores: Object.entries(scores).map(([key, score]) => ({ key, score })),
});

describe("the month's numbers", () => {
  it("count answers, average in sums and counts, and count the 4s and 5s", () => {
    const month = computeSurveyMetrics([response("t1", { A1: 5, A2: 4, B1: 3 }), response("t1", { A1: 5, A2: 2, B1: 1 })]);
    expect(month.totals).toEqual({ responses: 2, scoreSum: 20, scoreCount: 6, highCount: 3 });
    expect(month.items.map((item) => [item.key, item.scoreSum, item.scoreCount])).toEqual([
      ["A1", 10, 2],
      ["A2", 6, 2],
      ["B1", 4, 2],
    ]);
  });

  it("names the lowest items, overall (three) and per teacher (two), lowest first", () => {
    const month = computeSurveyMetrics([
      response("t1", { A1: 5, A2: 4, B1: 1 }),
      response("t2", { A1: 2, A2: 5, B1: 5 }),
      response("t2", { A1: 3, A2: 5, B1: 4 }),
    ]);
    expect(month.lowestItems.map((item) => item.key)).toEqual(["A1", "B1", "A2"]);
    const [first, second] = month.teachers;
    // The teacher with the lowest average comes first.
    expect(first!.teacherId).toBe("t1");
    expect(first!.lowestItems.map((item) => item.key)).toEqual(["B1", "A2"]);
    expect(second!.lowestItems.map((item) => item.key)).toEqual(["A1", "B1"]);
    expect(second!.responses).toBe(2);
  });

  it("is empty with no answers", () => {
    expect(computeSurveyMetrics([])).toEqual({
      totals: { responses: 0, scoreSum: 0, scoreCount: 0, highCount: 0 },
      items: [],
      lowestItems: [],
      teachers: [],
    });
  });
});

const CONTEXT: EnrollmentEmailContext = {
  student: { firstName: "Rosa", lastName: "Quispe", email: "rosa@gmail.com", birthDate: new Date("2014-05-01T00:00:00Z") },
  guardian: { firstName: "Carmen", email: "carmen@example.com" },
  courseName: "Inglés Básico",
  classGroupStartsOn: new Date("2026-09-01T05:00:00Z"),
};

const CANDIDATE: SurveyCandidate = {
  enrollmentId: "enr-1",
  studentId: "stu-1",
  classGroupId: "cg-1",
  classGroupModuleId: "run-1",
  moduleEndsOn: "2026-12-20",
  teacherId: "t1",
  teacherName: "Ana Torres",
  module: 2,
  fullCourse: false,
  courseName: "Inglés Básico",
};

class FakeRepository implements IStudentSurveyRepository {
  rulesValue: SurveyRules = RULES;
  endDaysAsked: string[][] = [];
  saved: { formId: string; candidate: SurveyCandidate; respondent: SurveyRespondent; answer: SurveyAnswer }[] = [];
  queued: EmailNotification[] = [];
  updated: { rules: SurveyRules; changed: SurveyRuleField[] }[] = [];
  candidate: (SurveyCandidate & { respondent: SurveyRespondent }) | null = { ...CANDIDATE, respondent: "guardian" };

  rules() {
    return Promise.resolve(this.rulesValue);
  }
  currentForm() {
    return Promise.resolve(FORM);
  }
  candidatesOfProfile(input: { endDays: string[] }): Promise<PortalSurveyCandidate[]> {
    this.endDaysAsked.push(input.endDays);
    return Promise.resolve([{ ...CANDIDATE, answered: false }]);
  }
  candidateForAccount(input: { endDays: string[] }) {
    this.endDaysAsked.push(input.endDays);
    return Promise.resolve(this.candidate);
  }
  saveAnswer(input: { formId: string; candidate: SurveyCandidate; respondent: SurveyRespondent; answer: SurveyAnswer }) {
    this.saved.push(input);
    return Promise.resolve();
  }
  candidates(endDays: string[]) {
    this.endDaysAsked.push(endDays);
    return Promise.resolve([CANDIDATE]);
  }
  findEmailContext() {
    return Promise.resolve(CONTEXT);
  }
  queue(emails: EmailNotification[]) {
    this.queued.push(...emails);
    return Promise.resolve(emails.length);
  }
  monthResponses() {
    return Promise.resolve([response("t1", { A1: 5, A2: 4, B1: 3 })]);
  }
  runsWithoutEndDay() {
    return Promise.resolve(3);
  }
  updateRules(input: { rules: SurveyRules; changed: SurveyRuleField[] }) {
    this.updated.push(input);
    return Promise.resolve();
  }
}

const DURING = () => new Date("2026-12-17T15:00:00Z");

describe("the portal", () => {
  it("lists the open surveys with the window's close and the version in force", async () => {
    const repo = new FakeRepository();
    const view = await new ListPortalSurveysUseCase(repo, DURING).run({ userId: "u1", profileId: null });
    expect(repo.endDaysAsked).toEqual([["2026-12-20", "2026-12-21"]]);
    expect(view.form?.version).toBe("2027");
    expect(view.surveys).toEqual([
      {
        enrollmentId: "enr-1",
        courseName: "Inglés Básico",
        teacherName: "Ana Torres",
        module: 2,
        fullCourse: false,
        closesAt: new Date("2026-12-18T14:00:00Z"),
        answered: false,
      },
    ]);
  });

  it("asks nothing while the survey is off", async () => {
    const repo = new FakeRepository();
    repo.rulesValue = { ...RULES, enabled: false };
    expect(await new ListPortalSurveysUseCase(repo, DURING).run({ userId: "u1", profileId: null })).toEqual({ form: null, surveys: [] });
    expect(repo.endDaysAsked).toEqual([]);
  });

  it("saves an answer with who answered", async () => {
    const repo = new FakeRepository();
    await new SubmitSurveyAnswerUseCase(repo, DURING).run({
      userId: "u1",
      enrollmentId: "enr-1",
      formVersion: "2027",
      scores: { A1: 5, A2: 4, B1: 3 },
      comment: "",
    });
    expect(repo.saved).toEqual([
      { formId: "form-2027", candidate: CANDIDATE, respondent: "guardian", answer: { scores: { A1: 5, A2: 4, B1: 3 }, comment: null } },
    ]);
  });

  it("refuses an enrollment with no open survey, and an outdated version", async () => {
    const repo = new FakeRepository();
    repo.candidate = null;
    const answer = { userId: "u1", enrollmentId: "enr-1", formVersion: "2027", scores: { A1: 5, A2: 4, B1: 3 }, comment: null };
    await expect(new SubmitSurveyAnswerUseCase(repo, DURING).run(answer)).rejects.toBeInstanceOf(StudentSurveyNotOpenError);
    repo.candidate = { ...CANDIDATE, respondent: "student" };
    await expect(new SubmitSurveyAnswerUseCase(repo, DURING).run({ ...answer, formVersion: "2026" })).rejects.toBeInstanceOf(
      StudentSurveyOutdatedError,
    );
    repo.rulesValue = { ...RULES, enabled: false };
    await expect(new SubmitSurveyAnswerUseCase(repo, DURING).run(answer)).rejects.toBeInstanceOf(StudentSurveyNotOpenError);
    expect(repo.saved).toEqual([]);
  });
});

describe("the invitation", () => {
  it("writes the student and, for a minor, the guardian, once per window", async () => {
    const repo = new FakeRepository();
    const { queued } = await new SendSurveyInvitationsUseCase(repo, "https://student.example/portal/surveys").run({
      locale: "es-PE",
      now: DURING(),
    });
    expect(queued).toBe(2);
    expect(repo.queued.map((email) => [email.to, email.dedupeKey])).toEqual([
      ["rosa@gmail.com", "student_survey_open:enr-1:run-1:2026-12-20:student"],
      ["carmen@example.com", "student_survey_open:enr-1:run-1:2026-12-20:guardian"],
    ]);
    expect(repo.queued[0]!.vars).toEqual({
      recipientName: "Rosa",
      studentName: "Rosa Quispe",
      courseName: "Inglés Básico",
      teacherName: "Ana Torres",
      closesAt: "2026-12-18T14:00:00.000Z",
      surveyUrl: "https://student.example/portal/surveys",
    });
  });

  it("writes nothing while the survey is off", async () => {
    const repo = new FakeRepository();
    repo.rulesValue = { ...RULES, enabled: false };
    expect(await new SendSurveyInvitationsUseCase(repo, "x").run({ locale: "es-PE", now: DURING() })).toEqual({ queued: 0 });
  });
});

describe("the panel", () => {
  it("reads the previous month by default and says how many runs have no end day", async () => {
    const view = await new GetSurveyMetricsUseCase(new FakeRepository(), DURING).run({});
    expect(view.month).toBe("2026-11");
    expect(view.enabled).toBe(true);
    expect(view.runsWithoutEndDay).toBe(3);
    expect(view.totals.responses).toBe(1);
  });

  it("writes the settings only when something changed, naming the fields", async () => {
    const repo = new FakeRepository();
    await new UpdateSurveyRulesUseCase(repo).run({ actorId: "a", rules: RULES });
    expect(repo.updated).toEqual([]);
    await new UpdateSurveyRulesUseCase(repo).run({ actorId: "a", rules: { ...RULES, enabled: false, openHours: 72 } });
    expect(repo.updated).toEqual([{ actorId: "a", rules: { ...RULES, enabled: false, openHours: 72 }, changed: ["enabled", "openHours"] }]);
  });
});
