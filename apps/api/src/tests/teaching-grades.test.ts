import {
  CorrectClassGroupGradeUseCase,
  GetOwnClassGroupUseCase,
  RecordClassGroupGradesUseCase,
  RecordOwnClassGroupGradesUseCase,
  EditOwnClassGroupGradeUseCase,
  Teacher,
  isValidScore,
  type ExamScores,
  type GradeEntryInput,
  type GradeInput,
  type GradeValue,
  type IGradeRepository,
  type RecordedGrade,
  type ITeacherRepository,
  type ITeachingReader,
  type IPlatformSettingsRepository,
  type EmailNotification,
  type TeachingClassGroup,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";
import { FakeAssessmentSchemes } from "./fakes/assessment.js";

/**
 * OOC-38: posting final grades. The scope (the teacher of the class group,
 * from the session) is shared with every `/teaching` read; here, what is
 * particular to posting — when, for whom, what a grade is, and what a retry
 * and a second, different grade do.
 */

const ACCOUNT = "usr_ooc38";
const TEACHER = "018f2b5c-3800-7000-8000-0000000000a1";
const GROUP = "018f2b5c-3800-7000-8000-000000000011";
const SEAT_A = "018f2b5c-3800-7000-8000-0000000000e1";
const SEAT_B = "018f2b5c-3800-7000-8000-0000000000e2";
const STRANGER = "018f2b5c-3800-7000-8000-0000000000e9";

function file(): Teacher {
  return new Teacher({
    ...Teacher.create({
      firstName: "Ana",
      lastName: "Docente",
      nationalIdType: "DNI",
      nationalId: "38234567",
      personalEmail: "ana@example.com",
      phone: "+51900000038",
      nationality: "PE",
      country: "PE",
      region: "Lima",
      city: "Lima",
      addressLine: "Av. Prueba 38",
      languages: ["Inglés"],
      availability: [],
    }),
    id: TEACHER,
    userId: ACCOUNT,
  });
}

/**
 * The teacher's module run. By default the one 0058 made from the class group,
 * under the class group's own id; `run` names a later run (OOC-156).
 */
function group(status: TeachingClassGroup["status"], run: string = GROUP): TeachingClassGroup {
  return {
    id: run,
    classGroupId: GROUP,
    teacherId: TEACHER,
    code: "A-00038",
    courseName: "Inglés Básico",
    language: "Inglés",
    academicPeriodName: "Ciclo 2026-II",
    slots: [],
    startsOn: new Date("2026-10-01T05:00:00.000Z"),
    endsOn: new Date("2026-11-30T05:00:00.000Z"),
    capacity: 20,
    seatsTaken: 2,
    students: 0,
    status,
    retired: false,
    classroomLinks: [],
    meetUrl: null,
    module: 1,
    moduleMaterialUrl: null,
    fullCourse: false,
    courseMaterialUrls: [],
  };
}

class FakeGrades implements IGradeRepository {
  posted = new Map<string, GradeValue>();
  /** The exams each posting carried (OOC-181); absent = a single final grade. */
  postedExams = new Map<string, { schemeId: string; intensive: boolean; scores: ExamScores }>();
  /** The exams of the last change per seat. */
  changedExams = new Map<string, ExamScores | null>();
  /** The corrections per seat, oldest first — the last one is the grade that counts. */
  corrections = new Map<string, Array<{ id: string; value: GradeValue; reason: string }>>();
  audits: Array<{ action: string; metadata?: unknown }> = [];
  emails: EmailNotification[] = [];
  status: TeachingClassGroup["status"] = "finished";
  /** Every confirmed seat of the class group, across its runs — what the write counts to finish it. */
  classGroupSeats: string[] = [SEAT_A, SEAT_B];
  /** Where the last batch went. */
  recordedInto: string | null = null;
  /** Set to make the next correction lose a race with somebody else's. */
  raceNextCorrection = false;
  /** The open register's status (OOC-180): the teacher posts and edits only while it is theirs. */
  registerStatus: "draft" | "in_review" | "returned" | "official" = "draft";
  /** The teacher's edits per seat. */
  edits = new Map<string, Array<{ id: string; value: GradeValue }>>();

  async listForClassGroup(): Promise<RecordedGrade[]> {
    return [...this.posted.keys()].map((enrollmentId) => {
      const frozen = this.postedExams.get(enrollmentId) ?? null;
      const changed = this.changedExams.get(enrollmentId);
      return {
        enrollmentId,
        value: this.current(enrollmentId)!,
        exams: frozen ? { ...frozen, scores: changed ?? frozen.scores } : null,
        recordedAt: new Date(),
        correctedAt: null,
        changedBy: null,
        registerStatus: this.registerStatus,
        official: this.registerStatus === "official",
      };
    });
  }

  currentExams(enrollmentId: string): ExamScores | null {
    return this.changedExams.has(enrollmentId)
      ? (this.changedExams.get(enrollmentId) ?? null)
      : (this.postedExams.get(enrollmentId)?.scores ?? null);
  }

  sameAsCurrent(enrollmentId: string, value: GradeValue, exams: ExamScores | null): boolean {
    return (
      JSON.stringify(this.current(enrollmentId)) === JSON.stringify(value) &&
      JSON.stringify(this.currentExams(enrollmentId)) === JSON.stringify(exams)
    );
  }

  async listWithHistory() {
    return [];
  }

  current(enrollmentId: string) {
    return (
      this.corrections.get(enrollmentId)?.at(-1)?.value ??
      this.edits.get(enrollmentId)?.at(-1)?.value ??
      this.posted.get(enrollmentId)
    );
  }

  async edit(params: Parameters<IGradeRepository["edit"]>[0]) {
    if (!this.posted.has(params.enrollmentId)) return { kind: "not_graded" as const };
    if (this.registerStatus !== "draft" && this.registerStatus !== "returned") return { kind: "locked" as const };
    if (this.sameAsCurrent(params.enrollmentId, params.value, params.exams)) {
      return { kind: "same_value" as const };
    }
    this.changedExams.set(params.enrollmentId, params.exams);
    const list = this.edits.get(params.enrollmentId) ?? [];
    const id = `018f2b5c-1030-7000-8000-${String(list.length + 1).padStart(12, "0")}`;
    list.push({ id, value: params.value });
    this.edits.set(params.enrollmentId, list);
    this.audits.push(params.audit(id));
    this.emails.push(...params.emails(id));
    return { kind: "edited" as const, editId: id };
  }

  async correct(params: Parameters<IGradeRepository["correct"]>[0]) {
    if (!this.posted.has(params.enrollmentId)) return { kind: "not_graded" as const };
    if (this.sameAsCurrent(params.enrollmentId, params.value, params.exams)) {
      return { kind: "same_value" as const };
    }
    this.changedExams.set(params.enrollmentId, params.exams);
    if (this.raceNextCorrection) return { kind: "concurrent" as const };
    const list = this.corrections.get(params.enrollmentId) ?? [];
    const id = `018f2b5c-1020-7000-8000-${String(list.length + 1).padStart(12, "0")}`;
    list.push({ id, value: params.value, reason: params.reason });
    this.corrections.set(params.enrollmentId, list);
    this.audits.push(params.audit(id));
    this.emails.push(...params.emails(id));
    return { kind: "corrected" as const, correctionId: id };
  }

  async emailFacts(_classGroupId: string, enrollmentIds: string[]) {
    return enrollmentIds
      .filter((id) => id === SEAT_A || id === SEAT_B)
      .map((enrollmentId) => ({
        enrollmentId,
        classGroupModuleId: GROUP,
        attempt: 1,
        student: {
          firstName: enrollmentId === SEAT_A ? "Rosa" : "Luis",
          lastName: "Quispe",
          email: `${enrollmentId === SEAT_A ? "rosa" : "luis"}@gmail.com`,
          // Luis is a minor: his guardian hears it too.
          birthDate: enrollmentId === SEAT_A ? new Date("2000-01-01") : new Date(Date.now() - 12 * 365 * 86_400_000),
        },
        guardian: enrollmentId === SEAT_B ? { firstName: "Carmen", email: "carmen@example.com" } : null,
        courseName: "Inglés Básico",
      }));
  }

  async record(params: Parameters<IGradeRepository["record"]>[0]) {
    this.recordedInto = params.classGroupId;
    const opensNew = params.entries.some((entry) => !this.posted.has(entry.enrollmentId));
    if (opensNew && params.byTeacher && this.registerStatus !== "draft" && this.registerStatus !== "returned") {
      return { locked: true as const };
    }
    const conflicts = params.entries.filter((entry) => {
      const posted = this.posted.get(entry.enrollmentId);
      return (
        posted &&
        (JSON.stringify(posted) !== JSON.stringify(entry.value) ||
          JSON.stringify(this.postedExams.get(entry.enrollmentId)?.scores ?? null) !==
            JSON.stringify(entry.exams?.scores ?? null))
      );
    });
    if (conflicts.length > 0) return { conflicts: conflicts.map((entry) => entry.enrollmentId) };
    const fresh = params.entries.filter((entry) => !this.posted.has(entry.enrollmentId));
    for (const entry of fresh) {
      this.posted.set(entry.enrollmentId, entry.value);
      if (entry.exams) this.postedExams.set(entry.enrollmentId, entry.exams);
    }
    let finished = false;
    if (fresh.length > 0) {
      this.audits.push(params.audit(fresh));
      this.emails.push(...params.emails(fresh));
      if (this.status === "in_progress" && this.classGroupSeats.every((id) => this.posted.has(id))) {
        this.status = "finished";
        this.audits.push(params.finishAudit());
        finished = true;
      }
    }
    return { recorded: fresh.length, alreadyRecorded: params.entries.length - fresh.length, finished };
  }
}

const ROSA = { enrollmentId: SEAT_A, firstName: "Rosa", lastName: "Quispe" };
const LUIS = { enrollmentId: SEAT_B, firstName: "Luis", lastName: "Huamán" };

function setUp(status: TeachingClassGroup["status"] = "finished", run: string = GROUP) {
  const teachers = { findByUserId: async () => file() } as unknown as ITeacherRepository;
  const reader = {
    findClassGroup: async () => group(status, run),
    // A later run holds Rosa only; the run 0058 made holds both.
    listStudents: async () => (run === GROUP ? [ROSA, LUIS] : [ROSA]),
    findGradingClassGroup: async (id: string) => (id === GROUP ? { id: GROUP, status } : null),
    listClassGroupStudents: async () => [ROSA, LUIS],
  } as unknown as ITeachingReader;
  const grades = new FakeGrades();
  grades.status = status;
  const settings = { get: async () => ({ passingGrade: 12 }) } as unknown as IPlatformSettingsRepository;
  const assessments = new FakeAssessmentSchemes();
  const useCase = new RecordOwnClassGroupGradesUseCase(
    new GetOwnClassGroupUseCase(teachers, reader),
    reader,
    grades,
    settings,
    assessments,
  );
  return {
    useCase,
    grades,
    assessments,
    supervision: new RecordClassGroupGradesUseCase(reader, grades, settings, assessments),
    edit: new EditOwnClassGroupGradeUseCase(
      new GetOwnClassGroupUseCase(teachers, reader),
      reader,
      grades,
      settings,
      assessments,
    ),
    correct: new CorrectClassGroupGradeUseCase(reader, grades, settings, assessments),
  };
}

const final = (value: GradeValue): GradeInput => ({ kind: "final", value });
const post = (entries: GradeEntryInput[], run: string = GROUP) => ({ userId: ACCOUNT, classGroupId: run, entries });
const score = (enrollmentId: string, value: number): GradeEntryInput => ({
  enrollmentId,
  input: final({ kind: "score", score: value }),
});
const da = (enrollmentId: string): GradeEntryInput => ({ enrollmentId, input: final({ kind: "did_not_sit" }) });

describe("Grades from a module run (OOC-156)", () => {
  const RUN = "018f2b5c-3800-7000-8000-000000000022";

  it("posts into the class group, for the seats of the teacher's own run only", async () => {
    const { useCase, grades } = setUp("finished", RUN);
    await expect(useCase.run(post([score(SEAT_A, 15)], RUN))).resolves.toMatchObject({ recorded: 1 });
    expect(grades.recordedInto).toBe(GROUP);
    expect(grades.audits.at(-1)).toMatchObject({ targetId: GROUP, metadata: { classGroupId: GROUP } });

    // Luis is in the class group, in another run: not this teacher's to grade.
    await expect(useCase.run(post([score(SEAT_B, 15)], RUN))).rejects.toMatchObject({
      reason: "teaching.grade_unknown_enrollment",
    });
  });

  it("finishes the class group only once every run's seats are graded", async () => {
    const { useCase, supervision, grades } = setUp("in_progress", RUN);
    await expect(useCase.run(post([score(SEAT_A, 15)], RUN))).resolves.toMatchObject({ finished: false });
    expect(grades.status).toBe("in_progress");

    await expect(
      supervision.run({ actorId: "usr_sup", classGroupId: GROUP, entries: [score(SEAT_B, 14)] }),
    ).resolves.toMatchObject({ finished: true });
  });
});

describe("RecordOwnClassGroupGradesUseCase", () => {
  it("posts a batch — grades and DA — and audits the seats, never the grades", async () => {
    const { useCase, grades } = setUp();

    await expect(useCase.run(post([score(SEAT_A, 13.5), da(SEAT_B)]))).resolves.toEqual({
      recorded: 2,
      alreadyRecorded: 0,
      finished: false,
    });
    expect(grades.audits).toEqual([
      expect.objectContaining({
        actorId: ACCOUNT,
        action: "teaching.grades_recorded",
        targetId: GROUP,
        metadata: { classGroupId: GROUP, enrollmentIds: [SEAT_A, SEAT_B], didNotSit: 1 },
      }),
    ]);
    expect(JSON.stringify(grades.audits)).not.toContain("13.5");
  });

  it("treats the same grade sent again as done: a retry after a lost connection", async () => {
    const { useCase, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 15)]));

    await expect(useCase.run(post([score(SEAT_A, 15), score(SEAT_B, 9)]))).resolves.toEqual({
      recorded: 1,
      alreadyRecorded: 1,
      finished: false,
    });
    expect(grades.audits).toHaveLength(2);
  });

  it("e-mails each grade written to the student, and a minor's guardian, with the configured pass mark", async () => {
    const { useCase, grades } = setUp();

    await useCase.run(post([score(SEAT_A, 13.5), da(SEAT_B)]));

    expect(grades.emails.map((email) => [email.templateKey, email.to])).toEqual([
      ["grade_posted", "rosa@gmail.com"],
      ["grade_did_not_sit", "luis@gmail.com"],
      ["grade_did_not_sit", "carmen@example.com"],
    ]);
    expect(grades.emails[0]).toMatchObject({
      locale: "es-PE",
      vars: { recipientName: "Rosa", courseName: "Inglés Básico", grade: 13.5, passingGrade: 12 },
      dedupeKey: `grade_posted:${GROUP}:1:${SEAT_A}:student`,
    });
  });

  it("e-mails nobody on a retry that writes nothing", async () => {
    const { useCase, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 15)]));
    const sent = grades.emails.length;

    await useCase.run(post([score(SEAT_A, 15)]));

    expect(grades.emails).toHaveLength(sent);
  });

  it("refuses a different grade on a posted seat: changing one is an edit, not a second posting", async () => {
    const { useCase } = setUp();
    await useCase.run(post([score(SEAT_A, 15)]));

    await expect(useCase.run(post([score(SEAT_A, 16)]))).rejects.toMatchObject({
      status: 409,
      reason: "teaching.grade_already_recorded",
    });
    await expect(useCase.run(post([da(SEAT_A)]))).rejects.toMatchObject({ status: 409 });
  });

  it.each(["draft", "enrolling", "closed"] as const)("refuses posting in a class group that is %s", async (status) => {
    const { useCase, grades } = setUp(status);
    await expect(useCase.run(post([score(SEAT_A, 15)]))).rejects.toMatchObject({
      status: expect.any(Number),
    });
    expect(grades.posted.size).toBe(0);
  });

  it("answers not-found while the class group is only enrolling: it is not in the teacher's portal yet", async () => {
    const { useCase } = setUp("enrolling");
    await expect(useCase.run(post([score(SEAT_A, 15)]))).rejects.toMatchObject({
      status: 404,
      reason: "catalog.class_group_not_found",
    });
  });

  it("posts while running, too", async () => {
    const { useCase } = setUp("in_progress");
    await expect(useCase.run(post([score(SEAT_A, 15)]))).resolves.toMatchObject({ recorded: 1 });
  });

  it.each([
    ["a seat that is not a confirmed one here", [score(STRANGER, 15)], "teaching.grade_unknown_enrollment"],
    ["the same student twice", [score(SEAT_A, 15), da(SEAT_A)], "teaching.grade_duplicate_enrollment"],
    ["three decimals", [score(SEAT_A, 13.555)], "teaching.grade_out_of_range"],
    ["a negative grade", [score(SEAT_A, -1)], "teaching.grade_out_of_range"],
    ["nothing", [], "teaching.no_grades"],
  ])("refuses %s, writing nothing", async (_label, entries, reason) => {
    const { useCase, grades } = setUp();
    await expect(useCase.run(post(entries))).rejects.toMatchObject({ status: 422, reason });
    expect(grades.posted.size).toBe(0);
  });
});

describe("finishing the module when the grades are sent (OOC-102)", () => {
  it("moves an in-progress class group to finished when the batch grades the last seat", async () => {
    const { useCase, grades } = setUp("in_progress");

    await expect(useCase.run(post([score(SEAT_A, 15)]))).resolves.toMatchObject({ finished: false });
    expect(grades.status).toBe("in_progress");

    await expect(useCase.run(post([da(SEAT_B)]))).resolves.toMatchObject({ recorded: 1, finished: true });
    expect(grades.status).toBe("finished");
    expect(grades.audits.at(-1)).toEqual(
      expect.objectContaining({
        actorId: ACCOUNT,
        action: "catalog.class_group.status_changed",
        targetId: GROUP,
        metadata: { from: "in_progress", to: "finished", cause: "grades_completed" },
      }),
    );
  });

  it("does not finish again a class group that is already finished", async () => {
    const { useCase, grades } = setUp("finished");
    await expect(useCase.run(post([score(SEAT_A, 15), score(SEAT_B, 16)]))).resolves.toMatchObject({
      finished: false,
    });
    expect(grades.audits.map((entry) => entry.action)).toEqual(["teaching.grades_recorded"]);
  });
});

describe("RecordClassGroupGradesUseCase — the supervision posts (OOC-102)", () => {
  it("posts the missing grades under the same rules, e-mailing the student", async () => {
    const { supervision, grades } = setUp();
    await expect(
      supervision.run({ actorId: "usr_supervisor", classGroupId: GROUP, entries: [score(SEAT_A, 12)] }),
    ).resolves.toMatchObject({ recorded: 1 });
    expect(grades.audits[0]).toMatchObject({ actorId: "usr_supervisor", action: "teaching.grades_recorded" });
    expect(grades.emails.map((email) => email.templateKey)).toEqual(["grade_posted"]);
  });

  it("still refuses a different value on a posted seat: changing it is a correction", async () => {
    const { useCase, supervision } = setUp();
    await useCase.run(post([score(SEAT_A, 15)]));
    await expect(
      supervision.run({ actorId: "usr_supervisor", classGroupId: GROUP, entries: [score(SEAT_A, 16)] }),
    ).rejects.toMatchObject({ status: 409, reason: "teaching.grade_already_recorded" });
  });
});

describe("CorrectClassGroupGradeUseCase (OOC-102)", () => {
  const correction = (value: GradeValue, reason = "Error de digitación en la ficha") => ({
    actorId: "usr_supervisor",
    classGroupId: GROUP,
    enrollmentId: SEAT_A,
    input: final(value),
    reason,
  });

  it("appends a correction, audits the seat and never the grades or the reason, and e-mails the new grade", async () => {
    const { useCase, correct, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));

    const { correctionId } = await correct.run(correction({ kind: "score", score: 14.5 }));

    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 11 });
    expect(grades.current(SEAT_A)).toEqual({ kind: "score", score: 14.5 });
    const audit = grades.audits.at(-1)!;
    expect(audit).toMatchObject({
      action: "teaching.grade_corrected",
      metadata: { classGroupId: GROUP, enrollmentId: SEAT_A, correctionId },
    });
    expect(JSON.stringify(audit)).not.toContain("14.5");
    expect(JSON.stringify(audit)).not.toContain("digitación");
    expect(grades.emails.at(-1)).toMatchObject({
      templateKey: "grade_corrected",
      to: "rosa@gmail.com",
      vars: { grade: 14.5, passingGrade: 12 },
      dedupeKey: `grade_corrected:${correctionId}:student`,
    });
  });

  it("corrects to DA with the DA e-mail, to the minor's guardian too", async () => {
    const { useCase, correct, grades } = setUp();
    await useCase.run(post([score(SEAT_B, 9)]));
    await correct.run({ ...correction({ kind: "did_not_sit" }), enrollmentId: SEAT_B });
    expect(grades.emails.slice(-2).map((email) => [email.templateKey, email.to])).toEqual([
      ["grade_corrected_did_not_sit", "luis@gmail.com"],
      ["grade_corrected_did_not_sit", "carmen@example.com"],
    ]);
  });

  it("corrects a correction: the line keeps growing, the posted grade stays", async () => {
    const { useCase, correct, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    await correct.run(correction({ kind: "score", score: 14 }));
    await correct.run(correction({ kind: "score", score: 15 }));
    expect(grades.corrections.get(SEAT_A)?.map((entry) => entry.value)).toEqual([
      { kind: "score", score: 14 },
      { kind: "score", score: 15 },
    ]);
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 11 });
  });

  it("corrects in a class group coordination already closed", async () => {
    const { correct, grades } = setUp("closed");
    grades.posted.set(SEAT_A, { kind: "score", score: 10 });
    await expect(correct.run(correction({ kind: "score", score: 14 }))).resolves.toHaveProperty("correctionId");
  });

  it.each([
    ["no reason", "   ", "teaching.grade_correction_reason_required"],
    ["a reason over 500 characters", "x".repeat(501), "teaching.grade_correction_reason_required"],
  ])("refuses %s", async (_label, reason, expected) => {
    const { useCase, correct } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    await expect(correct.run(correction({ kind: "score", score: 14 }, reason))).rejects.toMatchObject({
      status: 422,
      reason: expected,
    });
  });

  it("refuses a seat with no posted grade — that is posting, not correcting", async () => {
    const { correct } = setUp();
    await expect(correct.run(correction({ kind: "score", score: 14 }))).rejects.toMatchObject({
      status: 422,
      reason: "teaching.grade_not_recorded",
    });
  });

  it("refuses the value the grade already has", async () => {
    const { useCase, correct } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    await expect(correct.run(correction({ kind: "score", score: 11 }))).rejects.toMatchObject({
      status: 422,
      reason: "teaching.grade_correction_unchanged",
    });
  });

  it("answers 409 when somebody corrected the same grade at the same moment", async () => {
    const { useCase, correct, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    grades.raceNextCorrection = true;
    await expect(correct.run(correction({ kind: "score", score: 14 }))).rejects.toMatchObject({
      status: 409,
      reason: "teaching.grade_corrected_concurrently",
    });
  });

  it.each([
    ["a seat that is not a confirmed one here", { enrollmentId: STRANGER }, "teaching.grade_unknown_enrollment"],
    ["three decimals", { input: final({ kind: "score", score: 13.555 }) }, "teaching.grade_out_of_range"],
  ])("refuses %s", async (_label, override, reason) => {
    const { useCase, correct } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    await expect(correct.run({ ...correction({ kind: "score", score: 14 }), ...override })).rejects.toMatchObject({
      status: 422,
      reason,
    });
  });

  it.each(["draft", "enrolling"] as const)("refuses correcting in a class group that is %s", async (status) => {
    const { correct } = setUp(status);
    await expect(correct.run(correction({ kind: "score", score: 14 }))).rejects.toMatchObject({
      status: 422,
      reason: "teaching.grading_closed",
    });
  });
});

describe("the teacher and the grade register (OOC-180)", () => {
  it("refuses posting while the register is in review or official", async () => {
    for (const status of ["in_review", "official"] as const) {
      const { useCase, grades } = setUp();
      grades.registerStatus = status;
      await expect(useCase.run(post([score(SEAT_A, 15)]))).rejects.toMatchObject({
        status: 422,
        reason: "teaching.grade_register_locked",
      });
      expect(grades.posted.size).toBe(0);
    }
  });

  it("posts into a returned register", async () => {
    const { useCase, grades } = setUp();
    grades.registerStatus = "returned";
    await useCase.run(post([score(SEAT_A, 15)]));
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 15 });
  });

  it("lets the supervision post into a register in review", async () => {
    const { supervision, grades } = setUp();
    grades.registerStatus = "in_review";
    await supervision.run({ actorId: "usr_sup", classGroupId: GROUP, entries: [score(SEAT_A, 15)] });
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 15 });
  });

  it("edits a posted grade, audits the seat never the grade, and e-mails the update", async () => {
    const { useCase, edit, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    grades.emails = [];

    const result = await edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_A, input: final({ kind: "score", score: 15.5 }) });

    expect(grades.current(SEAT_A)).toEqual({ kind: "score", score: 15.5 });
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 11 });
    expect(grades.audits.at(-1)).toMatchObject({
      action: "teaching.grade_edited",
      metadata: { enrollmentId: SEAT_A, editId: result.editId },
    });
    expect(JSON.stringify(grades.audits.at(-1))).not.toContain("15.5");
    expect(grades.emails.map((email) => [email.templateKey, email.to])).toEqual([["grade_updated", "rosa@gmail.com"]]);
    expect(grades.emails[0]).toMatchObject({ dedupeKey: `grade_updated:${result.editId}:student` });
  });

  it("e-mails the DA update to a minor's guardian too", async () => {
    const { useCase, edit, grades } = setUp();
    await useCase.run(post([score(SEAT_B, 11)]));
    grades.emails = [];
    await edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_B, input: final({ kind: "did_not_sit" }) });
    expect(grades.emails.map((email) => email.templateKey)).toEqual(["grade_updated_did_not_sit", "grade_updated_did_not_sit"]);
  });

  it("refuses the edit once the register is in review or official", async () => {
    const { useCase, edit, grades } = setUp();
    await useCase.run(post([score(SEAT_A, 11)]));
    grades.registerStatus = "in_review";
    await expect(
      edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_A, input: final({ kind: "score", score: 15 }) }),
    ).rejects.toMatchObject({ status: 422, reason: "teaching.grade_register_locked" });
  });

  it("refuses editing a seat with no grade, a seat of another run, and an out-of-range grade", async () => {
    const { edit, useCase } = setUp();
    await expect(
      edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_A, input: final({ kind: "score", score: 15 }) }),
    ).rejects.toMatchObject({ reason: "teaching.grade_not_recorded" });
    await expect(
      edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: "018f2b5c-3800-7000-8000-0000000000ff", input: final({ kind: "score", score: 15 }) }),
    ).rejects.toMatchObject({ reason: "teaching.grade_unknown_enrollment" });
    await useCase.run(post([score(SEAT_A, 11)]));
    await expect(
      edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_A, input: final({ kind: "score", score: 20.5 }) }),
    ).rejects.toMatchObject({ reason: "teaching.grade_out_of_range" });
  });
});

describe("isValidScore", () => {
  it.each([0, 20, 13.5, 13.75, 14])("accepts %s", (value) => expect(isValidScore(value)).toBe(true));
  it.each([-0.01, 20.01, 13.555, Number.NaN])("refuses %s", (value) => expect(isValidScore(value)).toBe(false));
});

describe("Grades by exam (OOC-181)", () => {
  const ADULTS_TOP = { speaking_1: 3, reading_1: 7, reading_2: 7, writing: 3, fwe: 80, foe: 4 };
  const exams = (enrollmentId: string, scores: ExamScores): GradeEntryInput => ({
    enrollmentId,
    input: { kind: "exams", scores },
  });

  async function adultsCourse(intensive = false) {
    const env = setUp();
    const { ADULTS } = await import("./fakes/assessment.js");
    env.assessments.course = { scheme: ADULTS, intensive };
    return { ...env, ADULTS };
  }

  it("computes the final grade from the exams and freezes the scheme on the grade", async () => {
    const { useCase, grades, ADULTS } = await adultsCourse();
    await useCase.run(post([exams(SEAT_A, { ...ADULTS_TOP, reading_1: 4, fwe: 30 })]));

    // 3 + 2 + 3 + 3 (P = 11) + 2 + 4 = 17.
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 17 });
    expect(grades.postedExams.get(SEAT_A)).toEqual({
      schemeId: ADULTS.id,
      intensive: false,
      scores: { ...ADULTS_TOP, reading_1: 4, fwe: 30 },
    });
    expect(grades.emails[0]).toMatchObject({ templateKey: "grade_posted", vars: { grade: 17 } });
  });

  it("posts DA when a regular group missed a final exam, and the e-mail says DA", async () => {
    const { useCase, grades } = await adultsCourse();
    await useCase.run(post([exams(SEAT_A, { ...ADULTS_TOP, foe: "not_sat" })]));
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "did_not_sit" });
    expect(grades.emails[0]?.templateKey).toBe("grade_did_not_sit");
  });

  it("never posts DA in an intensive group", async () => {
    const { useCase, grades } = await adultsCourse(true);
    await useCase.run(post([exams(SEAT_A, { ...ADULTS_TOP, foe: "not_sat", speaking_1: "not_sat" })]));
    expect(grades.posted.get(SEAT_A)).toEqual({ kind: "score", score: 13 });
  });

  it("refuses a single final grade on a course graded by exam, and exams on one that is not", async () => {
    const { useCase } = await adultsCourse();
    await expect(useCase.run(post([score(SEAT_A, 15)]))).rejects.toMatchObject({ reason: "teaching.grade_exams_required" });

    const plain = setUp();
    await expect(plain.useCase.run(post([exams(SEAT_A, ADULTS_TOP)]))).rejects.toMatchObject({
      reason: "teaching.grade_exams_not_expected",
    });
  });

  it("takes the same exams again as a retry, and different exams with the same grade as a conflict", async () => {
    const { useCase } = await adultsCourse();
    await useCase.run(post([exams(SEAT_A, ADULTS_TOP)]));
    await expect(useCase.run(post([exams(SEAT_A, ADULTS_TOP)]))).resolves.toMatchObject({ recorded: 0, alreadyRecorded: 1 });
    // Reading 1 at 6 is worth the same 3 points: same grade, other exams.
    await expect(useCase.run(post([exams(SEAT_A, { ...ADULTS_TOP, reading_1: 6 })]))).rejects.toMatchObject({ status: 409 });
  });

  it("changes a grade posted by exam by its exams, with the frozen scheme, and refuses a single final grade", async () => {
    const { useCase, edit, grades, assessments } = await adultsCourse();
    await useCase.run(post([exams(SEAT_A, ADULTS_TOP)]));
    // The course drops its scheme meanwhile: the grade keeps the one it was posted with.
    assessments.course = null;

    await edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_A, input: { kind: "exams", scores: { ...ADULTS_TOP, fwe: 15 } } });
    expect(grades.current(SEAT_A)).toEqual({ kind: "score", score: 17 });
    expect(grades.changedExams.get(SEAT_A)).toEqual({ ...ADULTS_TOP, fwe: 15 });

    await expect(
      edit.run({ userId: ACCOUNT, classGroupId: GROUP, enrollmentId: SEAT_A, input: final({ kind: "score", score: 15 }) }),
    ).rejects.toMatchObject({ reason: "teaching.grade_exams_required" });
  });

  it("corrects by exam with a reason, recomputing the final grade", async () => {
    const { useCase, correct, grades } = await adultsCourse();
    await useCase.run(post([exams(SEAT_A, ADULTS_TOP)]));

    await correct.run({
      actorId: "usr_supervisor",
      classGroupId: GROUP,
      enrollmentId: SEAT_A,
      input: { kind: "exams", scores: { ...ADULTS_TOP, fwe: "not_sat" } },
      reason: "El FWE era de otro alumno",
    });
    expect(grades.current(SEAT_A)).toEqual({ kind: "did_not_sit" });
    expect(grades.emails.at(-1)?.templateKey).toBe("grade_corrected_did_not_sit");

    await expect(
      correct.run({
        actorId: "usr_supervisor",
        classGroupId: GROUP,
        enrollmentId: SEAT_A,
        input: { kind: "exams", scores: { ...ADULTS_TOP, fwe: "not_sat" } },
        reason: "Otra vez",
      }),
    ).rejects.toMatchObject({ reason: "teaching.grade_correction_unchanged" });
  });

  it("keeps changing a single final grade posted before the course took a scheme", async () => {
    const env = setUp();
    await env.useCase.run(post([score(SEAT_A, 11)]));
    const { ADULTS } = await import("./fakes/assessment.js");
    env.assessments.course = { scheme: ADULTS, intensive: false };

    await expect(
      env.correct.run({
        actorId: "usr_supervisor",
        classGroupId: GROUP,
        enrollmentId: SEAT_A,
        input: final({ kind: "score", score: 13.5 }),
        reason: "Error de digitación",
      }),
    ).resolves.toHaveProperty("correctionId");
  });
});
