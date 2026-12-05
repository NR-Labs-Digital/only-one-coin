import {
  ChangeSupervisionAssignmentsUseCase,
  GetSupervisionAgendaUseCase,
  RetireSupervisionUseCase,
  SupervisionBlocksInvalidError,
  UpdateSupervisionBlocksUseCase,
  type AgendaRun,
  CorrectSupervisionUseCase,
  ListAssignableRunsUseCase,
  ListSupervisorsUseCase,
  GetSupervisionUseCase,
  RecordSupervisionUseCase,
  SupervisionFieldInvalidError,
  SupervisionModuleRunNotAssignableError,
  SupervisionModuleRunNotSupervisableError,
  SupervisionNotFoundError,
  SupervisionSupervisorNotEligibleError,
  SupervisionScoresMismatchError,
  SupervisionSessionDateInFutureError,
  changedSupervisionFields,
  normalizeSupervisionFields,
  type AssignableModuleRun,
  type AssignableRunFilter,
  type ISupervisionAssignmentRepository,
  type ISupervisionRepository,
  type StaffAccountRef,
  type SupervisableModuleRun,
  type SupervisionFields,
  type SupervisionForm,
  type SupervisionRecord,
} from "@ooc/domain";
import { describe, expect, it, vi } from "vitest";

/**
 * The class supervision form (OOC-168) in the domain: what a filled-in form
 * must hold against its version, and who reads and corrects which
 * supervision. The routes and the database have their own suites.
 */

const KEYS = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "D1", "D2", "D3", "D4", "E1", "E2", "E3", "E4"];

const FORM_2027: SupervisionForm = {
  id: "0195f5d2-0000-7000-8000-00000000f027",
  version: "2027",
  groups: [
    { key: "A", label: "Dominio del contenido", criteria: KEYS.slice(0, 3).map((key) => ({ key, label: key })) },
    { key: "B", label: "Desarrollo de la clase", criteria: KEYS.slice(3, 6).map((key) => ({ key, label: key })) },
    { key: "C", label: "Evaluaciones", criteria: KEYS.slice(6, 7).map((key) => ({ key, label: key })) },
    { key: "D", label: "Gestión digital", criteria: KEYS.slice(7, 11).map((key) => ({ key, label: key })) },
    { key: "E", label: "Comportamiento profesional", criteria: KEYS.slice(11).map((key) => ({ key, label: key })) },
  ],
};

const TODAY = "2026-12-01";

function fields(overrides: Partial<SupervisionFields> = {}): SupervisionFields {
  return {
    sessionDate: TODAY,
    sessionNumber: 3,
    studentsConnected: 18,
    classroomCount: 2,
    deviceIssues: ["none"],
    arrival: "on_time",
    requiresFollowUp: false,
    positiveNotes: "Buena dinámica.",
    improvementNotes: null,
    scores: Object.fromEntries(KEYS.map((key) => [key, 4])),
    ...overrides,
  };
}

function invalidPath(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof SupervisionFieldInvalidError) return error.path;
    throw error;
  }
  throw new Error("expected SupervisionFieldInvalidError");
}

describe("normalizeSupervisionFields", () => {
  it("accepts the fifteen ratings of the 2027 form", () => {
    expect(normalizeSupervisionFields(fields(), FORM_2027, TODAY).scores).toEqual(fields().scores);
  });

  it("refuses a missing criterion", () => {
    const { E4: _dropped, ...scores } = fields().scores;
    expect(() => normalizeSupervisionFields(fields({ scores }), FORM_2027, TODAY)).toThrow(SupervisionScoresMismatchError);
  });

  it("refuses a criterion the version does not have", () => {
    const scores = { ...fields().scores, Z9: 3 };
    expect(() => normalizeSupervisionFields(fields({ scores }), FORM_2027, TODAY)).toThrow(SupervisionScoresMismatchError);
  });

  it.each([0, 6, 3.5])("refuses the rating %s", (score) => {
    const scores = { ...fields().scores, A1: score };
    expect(invalidPath(() => normalizeSupervisionFields(fields({ scores }), FORM_2027, TODAY))).toBe("scores.A1");
  });

  it("refuses a class day after today in Lima, and takes today", () => {
    expect(() => normalizeSupervisionFields(fields({ sessionDate: "2026-12-02" }), FORM_2027, TODAY)).toThrow(
      SupervisionSessionDateInFutureError,
    );
    expect(normalizeSupervisionFields(fields({ sessionDate: TODAY }), FORM_2027, TODAY).sessionDate).toBe(TODAY);
  });

  it("refuses no device answer, and Ninguno next to a problem", () => {
    expect(invalidPath(() => normalizeSupervisionFields(fields({ deviceIssues: [] }), FORM_2027, TODAY))).toBe("deviceIssues");
    expect(invalidPath(() => normalizeSupervisionFields(fields({ deviceIssues: ["none", "audio"] }), FORM_2027, TODAY))).toBe(
      "deviceIssues",
    );
  });

  it("refuses a class with no Classroom", () => {
    expect(invalidPath(() => normalizeSupervisionFields(fields({ classroomCount: 0 }), FORM_2027, TODAY))).toBe("classroomCount");
  });

  it("refuses session 0 and negative students", () => {
    expect(invalidPath(() => normalizeSupervisionFields(fields({ sessionNumber: 0 }), FORM_2027, TODAY))).toBe("sessionNumber");
    expect(invalidPath(() => normalizeSupervisionFields(fields({ studentsConnected: -1 }), FORM_2027, TODAY))).toBe(
      "studentsConnected",
    );
  });

  // A typo past Postgres' integer is the field's error, not a 500 at the insert.
  it("refuses a count the database column cannot hold", () => {
    expect(invalidPath(() => normalizeSupervisionFields(fields({ studentsConnected: 3_000_000_000 }), FORM_2027, TODAY))).toBe(
      "studentsConnected",
    );
    expect(invalidPath(() => normalizeSupervisionFields(fields({ sessionNumber: 2_147_483_648 }), FORM_2027, TODAY))).toBe(
      "sessionNumber",
    );
  });

  it("turns blank feedback into null", () => {
    expect(normalizeSupervisionFields(fields({ positiveNotes: "   " }), FORM_2027, TODAY).positiveNotes).toBeNull();
  });

  it("refuses feedback longer than 5000 characters", () => {
    expect(
      invalidPath(() => normalizeSupervisionFields(fields({ improvementNotes: "x".repeat(5001) }), FORM_2027, TODAY)),
    ).toBe("improvementNotes");
  });
});

describe("changedSupervisionFields", () => {
  it("names scores once for a changed rating", () => {
    expect(changedSupervisionFields(fields(), fields({ scores: { ...fields().scores, B2: 2 } }))).toEqual(["scores"]);
  });

  it("names each changed field", () => {
    expect(changedSupervisionFields(fields(), fields({ arrival: "late_major", requiresFollowUp: true }))).toEqual([
      "arrival",
      "requiresFollowUp",
    ]);
  });
});

const RUN: SupervisableModuleRun = {
  classGroupModuleId: "0195f5d2-0000-7000-8000-0000000000b1",
  classGroupId: "0195f5d2-0000-7000-8000-0000000000c1",
  classGroupCode: "A-00042",
  courseName: "Inglés Básico",
  periodName: "Diciembre 2026",
  teacherId: "0195f5d2-0000-7000-8000-0000000000d1",
  teacherName: "Ana Torres",
  module: 2,
  fullCourse: false,
  slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
};

function record(overrides: Partial<SupervisionRecord> = {}): SupervisionRecord {
  return {
    ...fields(),
    id: "0195f5d2-0000-7000-8000-0000000000e1",
    formId: FORM_2027.id,
    formVersion: FORM_2027.version,
    formGroups: FORM_2027.groups,
    supervisorUserId: "maria",
    supervisorName: "María",
    classGroupModuleId: RUN.classGroupModuleId,
    classGroupId: RUN.classGroupId,
    classGroupCode: RUN.classGroupCode,
    courseName: RUN.courseName,
    teacherId: RUN.teacherId,
    teacherName: RUN.teacherName,
    module: RUN.module,
    fullCourse: RUN.fullCourse,
    slots: RUN.slots,
    createdAt: new Date("2026-12-01T20:00:00.000Z"),
    updatedAt: new Date("2026-12-01T20:00:00.000Z"),
    ...overrides,
  };
}

class InMemorySupervisions implements ISupervisionRepository {
  records = new Map<string, SupervisionRecord>();
  forms = new Map<string, SupervisionForm>([[FORM_2027.id, FORM_2027]]);
  current: SupervisionForm | null = FORM_2027;
  runs = new Map<string, SupervisableModuleRun>([[RUN.classGroupModuleId, RUN]]);
  updates: { id: string; actorId: string; changed: string[] }[] = [];
  created: { supervisorUserId: string; formId: string; run: string }[] = [];

  currentForm() {
    return Promise.resolve(this.current);
  }
  formById(id: string) {
    return Promise.resolve(this.forms.get(id) ?? null);
  }
  /** `supervisorUserId:classGroupModuleId` of the live assignments (OOC-169). */
  assigned = new Set<string>([`maria:${RUN.classGroupModuleId}`]);
  runCalls: { id: string; supervisorUserId: string }[] = [];

  supervisableRuns(supervisorUserId: string) {
    return Promise.resolve([...this.runs.values()].filter((run) => this.assigned.has(`${supervisorUserId}:${run.classGroupModuleId}`)));
  }
  supervisableRun(id: string, supervisorUserId: string) {
    this.runCalls.push({ id, supervisorUserId });
    const run = this.runs.get(id);
    return Promise.resolve(run && this.assigned.has(`${supervisorUserId}:${id}`) ? run : null);
  }
  create(input: { form: SupervisionForm; run: SupervisableModuleRun; supervisorUserId: string; fields: SupervisionFields }) {
    this.created.push({ supervisorUserId: input.supervisorUserId, formId: input.form.id, run: input.run.classGroupModuleId });
    return Promise.resolve({ id: "new-id" });
  }
  findById(id: string) {
    return Promise.resolve(this.records.get(id) ?? null);
  }
  update(input: { id: string; actorId: string; fields: SupervisionFields; changed: string[] }) {
    this.updates.push({ id: input.id, actorId: input.actorId, changed: input.changed });
    return Promise.resolve();
  }
  list() {
    return Promise.resolve({ items: [...this.records.values()], total: this.records.size });
  }
  // The supervisor's day (OOC-172).
  storedBlocks = ["19:00", "07:00"];
  blockWrites: { actorId: string; blocks: string[] }[] = [];
  retired: { id: string; actorId: string }[] = [];
  agendaCalls: (string | null)[] = [];
  dayCalls: { day: string; supervisorUserId: string | null }[] = [];
  agendaRunList: AgendaRun[] = [];
  agendaRuns(supervisorUserId: string | null) {
    this.agendaCalls.push(supervisorUserId);
    return Promise.resolve(this.agendaRunList);
  }
  supervisionsOn(day: string, supervisorUserId: string | null) {
    this.dayCalls.push({ day, supervisorUserId });
    return Promise.resolve([]);
  }
  blocks() {
    return Promise.resolve(this.storedBlocks);
  }
  setBlocks(input: { actorId: string; blocks: string[] }) {
    this.blockWrites.push(input);
    return Promise.resolve();
  }
  retire(input: { id: string; actorId: string }) {
    this.retired.push(input);
    return Promise.resolve();
  }
  teachers() {
    return Promise.resolve([]);
  }
}

describe("supervision use cases", () => {
  it("hides another supervisor's supervision from one who only records her own", async () => {
    const repo = new InMemorySupervisions();
    repo.records.set(record().id, record());
    const get = new GetSupervisionUseCase(repo);
    await expect(get.run({ id: record().id, actorId: "lucia", canViewAll: false })).rejects.toBeInstanceOf(
      SupervisionNotFoundError,
    );
    await expect(get.run({ id: record().id, actorId: "lucia", canViewAll: true })).resolves.toMatchObject({ id: record().id });
  });

  it("refuses correcting another supervisor's supervision without edit_all", async () => {
    const repo = new InMemorySupervisions();
    repo.records.set(record().id, record());
    const correct = new CorrectSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await expect(
      correct.run({ id: record().id, actorId: "lucia", canEditAll: false, fields: fields({ arrival: "late_minor" }) }),
    ).rejects.toBeInstanceOf(SupervisionNotFoundError);
    expect(repo.updates).toEqual([]);
  });

  it("writes nothing when the correction changes nothing", async () => {
    const repo = new InMemorySupervisions();
    repo.records.set(record().id, record());
    const correct = new CorrectSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await correct.run({ id: record().id, actorId: "maria", canEditAll: false, fields: fields() });
    expect(repo.updates).toEqual([]);
  });

  it("checks a correction against the supervision's own form version", async () => {
    const repo = new InMemorySupervisions();
    repo.records.set(record().id, record());
    // A newer version with one criterion fewer is now in force.
    repo.current = { id: "newer", version: "2028", groups: [{ key: "A", label: "A", criteria: [{ key: "A1", label: "A1" }] }] };
    const correct = new CorrectSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await correct.run({ id: record().id, actorId: "maria", canEditAll: false, fields: fields({ arrival: "early" }) });
    expect(repo.updates).toEqual([{ id: record().id, actorId: "maria", changed: ["arrival"] }]);
  });

  it("lets coordination correct anyone's", async () => {
    const repo = new InMemorySupervisions();
    repo.records.set(record().id, record());
    const correct = new CorrectSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await correct.run({ id: record().id, actorId: "coord", canEditAll: true, fields: fields({ requiresFollowUp: true }) });
    expect(repo.updates).toEqual([{ id: record().id, actorId: "coord", changed: ["requiresFollowUp"] }]);
  });

  it("refuses a module run that cannot be supervised", async () => {
    const repo = new InMemorySupervisions();
    const recordUseCase = new RecordSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await expect(
      recordUseCase.run({ actorId: "maria", classGroupModuleId: "0195f5d2-0000-7000-8000-0000000000ff", fields: fields() }),
    ).rejects.toBeInstanceOf(SupervisionModuleRunNotSupervisableError);
    expect(repo.created).toEqual([]);
  });

  it("records with the version in force and the session's supervisor", async () => {
    const repo = new InMemorySupervisions();
    const recordUseCase = new RecordSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await expect(
      recordUseCase.run({ actorId: "maria", classGroupModuleId: RUN.classGroupModuleId, fields: fields() }),
    ).resolves.toEqual({ id: "new-id" });
    expect(repo.created).toEqual([{ supervisorUserId: "maria", formId: FORM_2027.id, run: RUN.classGroupModuleId }]);
  });

  it("refuses a module run that is not assigned to the session (OOC-169)", async () => {
    const repo = new InMemorySupervisions();
    const recordUseCase = new RecordSupervisionUseCase(repo, () => new Date("2026-12-01T20:00:00.000Z"));
    await expect(
      recordUseCase.run({ actorId: "lucia", classGroupModuleId: RUN.classGroupModuleId, fields: fields() }),
    ).rejects.toBeInstanceOf(SupervisionModuleRunNotSupervisableError);
    expect(repo.runCalls).toEqual([{ id: RUN.classGroupModuleId, supervisorUserId: "lucia" }]);
    expect(repo.created).toEqual([]);
  });
});

const account = (userId: string, name: string, role: StaffAccountRef["role"] = "custom", profileId: string | null = "p-sup"): StaffAccountRef => ({
  userId,
  name,
  email: `${userId}@example.com`,
  role,
  profileId,
});

function assignableRun(overrides: Partial<AssignableModuleRun> = {}): AssignableModuleRun {
  return {
    classGroupModuleId: RUN.classGroupModuleId,
    classGroupId: RUN.classGroupId,
    classGroupCode: RUN.classGroupCode,
    classGroupStatus: "in_progress",
    courseName: RUN.courseName,
    periodId: "0195f5d2-0000-7000-8000-0000000169a1",
    periodName: "2026-II",
    teacherId: RUN.teacherId,
    teacherName: RUN.teacherName,
    module: RUN.module,
    fullCourse: RUN.fullCourse,
    slots: RUN.slots,
    studentCount: 3,
    supervisors: [],
    ...overrides,
  };
}

class InMemoryAssignments implements ISupervisionAssignmentRepository {
  accounts: StaffAccountRef[] = [];
  runs: AssignableModuleRun[] = [];
  assignable = new Set<string>();
  changes: { actorId: string; supervisorUserId: string; add: string[]; remove: string[] }[] = [];

  staffAccounts() {
    return Promise.resolve(this.accounts);
  }
  staffAccount(userId: string) {
    return Promise.resolve(this.accounts.find((a) => a.userId === userId) ?? null);
  }
  assignableRuns(_filter: AssignableRunFilter) {
    return Promise.resolve({ items: this.runs, total: this.runs.length });
  }
  assignableRunIds(ids: string[]) {
    return Promise.resolve(new Set(ids.filter((id) => this.assignable.has(id))));
  }
  change(input: { actorId: string; supervisorUserId: string; add: string[]; remove: string[] }) {
    this.changes.push(input);
    return Promise.resolve({ added: input.add, removed: input.remove });
  }
}

/** Only a cargo holding `supervision.record_own` — here, the `p-sup` profile and academic_supervisor. */
const canSupervise = (subject: { role: string; profileId: string | null }) =>
  subject.profileId === "p-sup" || subject.role === "academic_supervisor";

describe("supervision assignments (OOC-169)", () => {
  it("refuses a supervisor whose cargo lacks record_own, or who does not exist", async () => {
    const repo = new InMemoryAssignments();
    repo.accounts = [account("bea", "Bea", "analyst", null)];
    repo.assignable.add(RUN.classGroupModuleId);
    const change = new ChangeSupervisionAssignmentsUseCase(repo, canSupervise);
    await expect(
      change.run({ actorId: "coord", supervisorUserId: "bea", add: [RUN.classGroupModuleId], remove: [] }),
    ).rejects.toBeInstanceOf(SupervisionSupervisorNotEligibleError);
    await expect(
      change.run({ actorId: "coord", supervisorUserId: "ghost", add: [RUN.classGroupModuleId], remove: [] }),
    ).rejects.toBeInstanceOf(SupervisionSupervisorNotEligibleError);
    expect(repo.changes).toEqual([]);
  });

  it("refuses adding a run that is not assignable", async () => {
    const repo = new InMemoryAssignments();
    repo.accounts = [account("maria", "María")];
    const change = new ChangeSupervisionAssignmentsUseCase(repo, canSupervise);
    await expect(
      change.run({ actorId: "coord", supervisorUserId: "maria", add: [RUN.classGroupModuleId], remove: [] }),
    ).rejects.toBeInstanceOf(SupervisionModuleRunNotAssignableError);
    expect(repo.changes).toEqual([]);
  });

  it("lets coordination remove a run that is no longer assignable", async () => {
    const repo = new InMemoryAssignments();
    repo.accounts = [account("maria", "María")];
    const change = new ChangeSupervisionAssignmentsUseCase(repo, canSupervise);
    await expect(
      change.run({ actorId: "coord", supervisorUserId: "maria", add: [], remove: [RUN.classGroupModuleId] }),
    ).resolves.toEqual({ added: [], removed: [RUN.classGroupModuleId] });
    expect(repo.changes).toEqual([{ actorId: "coord", supervisorUserId: "maria", add: [], remove: [RUN.classGroupModuleId] }]);
  });

  it("lists only who can supervise, by name", async () => {
    const repo = new InMemoryAssignments();
    repo.accounts = [account("zoe", "Zoe"), account("bea", "Bea", "analyst", null), account("ana", "Ana", "academic_supervisor", null)];
    const supervisors = await new ListSupervisorsUseCase(repo, canSupervise).run();
    expect(supervisors.map((s) => s.userId)).toEqual(["ana", "zoe"]);
  });

  it("marks an assigned supervisor who lost the permission", async () => {
    const repo = new InMemoryAssignments();
    repo.runs = [
      assignableRun({
        supervisors: [
          { userId: "maria", name: "María", role: "custom", profileId: "p-sup", active: true, eligible: true },
          { userId: "bea", name: "Bea", role: "analyst", profileId: null, active: true, eligible: true },
        ],
      }),
    ];
    const result = await new ListAssignableRunsUseCase(repo, canSupervise, async () => []).run({ page: 1, pageSize: 50 });
    expect(result.items[0]!.supervisors.map((s) => [s.userId, s.eligible])).toEqual([
      ["maria", true],
      ["bea", false],
    ]);
  });

  it("marks an assigned supervisor whose account was blocked or eliminated", async () => {
    const repo = new InMemoryAssignments();
    repo.runs = [
      assignableRun({
        supervisors: [{ userId: "lia", name: "Lía", role: "academic_supervisor", profileId: null, active: false, eligible: true }],
      }),
    ];
    const result = await new ListAssignableRunsUseCase(repo, canSupervise, async () => []).run({ page: 1, pageSize: 50 });
    expect(result.items[0]!.supervisors[0]!.eligible).toBe(false);
  });
});

describe("the assignment board's block filter", () => {
  const BLOCKS = ["07:00", "09:30", "19:00"];

  it("hands the repository the block's window and answers the blocks", async () => {
    const assignableRuns = vi.fn().mockResolvedValue({ items: [], total: 0 });
    const repo = { assignableRuns } as unknown as ISupervisionAssignmentRepository;
    const result = await new ListAssignableRunsUseCase(repo, () => true, async () => BLOCKS).run({
      page: 1,
      pageSize: 50,
      block: "09:30",
    });
    expect(assignableRuns).toHaveBeenCalledWith({
      page: 1,
      pageSize: 50,
      block: { minutes: 570, twiceAfter: 420 + 570, twiceAtMost: 570 + 1140 },
    });
    expect(result.blocks).toEqual(BLOCKS);
  });

  it("matches nothing for a block that is not configured, without asking the repository", async () => {
    const assignableRuns = vi.fn();
    const repo = { assignableRuns } as unknown as ISupervisionAssignmentRepository;
    const result = await new ListAssignableRunsUseCase(repo, () => true, async () => BLOCKS).run({
      page: 1,
      pageSize: 50,
      block: "10:00",
    });
    expect(result).toEqual({ items: [], total: 0, blocks: BLOCKS });
    expect(assignableRuns).not.toHaveBeenCalled();
  });
});

describe("the supervisor's day (OOC-172)", () => {
  it("updates the blocks sorted and without repeats", async () => {
    const repo = new InMemorySupervisions();
    const result = await new UpdateSupervisionBlocksUseCase(repo).run({ actorId: "coord", blocks: [" 19:00", "07:00", "19:00"] });
    expect(result).toEqual(["07:00", "19:00"]);
    expect(repo.blockWrites).toEqual([{ actorId: "coord", blocks: ["07:00", "19:00"] }]);
  });

  it.each([[[]], [["7:00"]], [["24:00"]], [["07:00", "x"]]])("refuses the block list %j", async (blocks) => {
    const repo = new InMemorySupervisions();
    await expect(new UpdateSupervisionBlocksUseCase(repo).run({ actorId: "coord", blocks })).rejects.toBeInstanceOf(
      SupervisionBlocksInvalidError,
    );
    expect(repo.blockWrites).toEqual([]);
  });

  it("refuses retiring someone else's supervision without edit_all", async () => {
    const repo = new InMemorySupervisions();
    repo.records.set(record().id, record());
    const retire = new RetireSupervisionUseCase(repo);
    await expect(retire.run({ id: record().id, actorId: "lucia", canEditAll: false })).rejects.toBeInstanceOf(
      SupervisionNotFoundError,
    );
    expect(repo.retired).toEqual([]);
    await retire.run({ id: record().id, actorId: "coord", canEditAll: true });
    expect(repo.retired).toEqual([{ id: record().id, actorId: "coord" }]);
  });

  it("builds the agenda for today in Lima by default, with the stored blocks", async () => {
    const repo = new InMemorySupervisions();
    // 03:00 UTC on 2 December is still 1 December in Lima.
    const agenda = await new GetSupervisionAgendaUseCase(repo, () => new Date("2026-12-02T03:00:00.000Z")).run({
      supervisorUserId: "maria",
    });
    expect(agenda.day).toBe("2026-12-01");
    expect(agenda.today).toBe("2026-12-01");
    expect(agenda.blocks.map((block) => block.time)).toEqual(["07:00", "19:00"]);
    expect(repo.agendaCalls).toEqual(["maria"]);
    expect(repo.dayCalls).toEqual([{ day: "2026-12-01", supervisorUserId: "maria" }]);
  });
});
