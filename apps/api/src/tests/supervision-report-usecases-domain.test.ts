import {
  CreateReportTopicUseCase,
  GenerateSupervisionReportsUseCase,
  GetOwnSupervisionReportUseCase,
  GetSupervisionReportUseCase,
  ListOwnSupervisionReportsUseCase,
  ListSupervisionReportsUseCase,
  RegenerateSupervisionReportUseCase,
  RetireReportTopicUseCase,
  SendSupervisionReportProofUseCase,
  SendSupervisionReportUseCase,
  SendSupervisionReportsUseCase,
  SupervisionReportAlreadySentError,
  SupervisionReportTeacherWithoutEmailError,
  SupervisionReportEmptyError,
  SupervisionReportMonthInvalidError,
  SupervisionReportMonthOpenError,
  SupervisionReportNotFoundError,
  SupervisionReportTopicLastError,
  SupervisionReportTopicNameTakenError,
  UpdateReportTopicUseCase,
  type ISupervisionReportRepository,
  type ITeacherRepository,
  type SentReport,
  type MonthReportSend,
  type ReportDelivery,
  type ReportTeacherContact,
  type ReportTopic,
  type ReportTopicFields,
  type StoredReport,
  type SupervisionRecord,
} from "@ooc/domain";
import { beforeEach, describe, expect, it } from "vitest";

const labels = { module: (n: number) => `Módulo ${n}`, fullCourse: "Curso completo" };
const now = () => new Date("2026-12-02T15:00:00Z");

function record(overrides: Partial<SupervisionRecord>): SupervisionRecord {
  return {
    id: "s1",
    formId: "f",
    formVersion: "2027",
    formGroups: [],
    supervisorUserId: "u",
    supervisorName: "Rosa",
    classGroupModuleId: "m1",
    classGroupId: "g1",
    classGroupCode: "A-00001",
    courseName: "Inglés Básico",
    teacherId: "t1",
    teacherName: "Ana Docente",
    module: 1,
    fullCourse: false,
    slots: [],
    createdAt: new Date("2026-11-03T12:00:00Z"),
    updatedAt: new Date("2026-11-03T12:00:00Z"),
    sessionDate: "2026-11-02",
    sessionNumber: 1,
    studentsConnected: 1,
    classroomCount: 1,
    deviceIssues: [],
    arrival: "on_time",
    requiresFollowUp: false,
    positiveNotes: "- Voz: clara",
    improvementNotes: null,
    scores: {},
    ...overrides,
  } as SupervisionRecord;
}

class FakeRepo implements ISupervisionReportRepository {
  supervisions: SupervisionRecord[] = [];
  reports: StoredReport[] = [];
  topicRows: ReportTopic[] = [{ id: "tp1", name: "Tono de voz", keywords: ["voz"], position: 1 }];
  topics = () => Promise.resolve(this.topicRows);
  topicById = (id: string) => Promise.resolve(this.topicRows.find((t) => t.id === id) ?? null);
  topicNameTaken = (nameKey: string, exceptId?: string) =>
    Promise.resolve(this.topicRows.some((t) => t.id !== exceptId && t.name.toLowerCase() === nameKey));
  liveTopicCount = () => Promise.resolve(this.topicRows.length);
  createTopic = (input: { fields: ReportTopicFields }) => {
    this.topicRows.push({ ...input.fields, id: `tp${this.topicRows.length + 1}` });
    return Promise.resolve({ id: "new" });
  };
  updateTopic = () => Promise.resolve();
  retireTopic = (input: { id: string }) => {
    this.topicRows = this.topicRows.filter((t) => t.id !== input.id);
    return Promise.resolve();
  };
  monthSupervisions = (month: string) => Promise.resolve(this.supervisions.filter((s) => s.sessionDate.startsWith(month)));
  teachers = (ids: string[]) =>
    Promise.resolve(ids.map((id) => ({ teacherId: id, teacherName: `Docente ${id}`, teacherFirstName: `D${id}` })));
  latestReports = (month: string) => {
    const latest = new Map<string, StoredReport>();
    for (const r of this.reports.filter((r) => r.month === month)) {
      if ((latest.get(r.teacherId)?.version ?? 0) < r.version) latest.set(r.teacherId, r);
    }
    return Promise.resolve([...latest.values()]);
  };
  latestReport = async (teacherId: string, month: string) =>
    (await this.latestReports(month)).find((r) => r.teacherId === teacherId) ?? null;
  insertFirstVersions = (input: { month: string; reports: { teacherId: string; data: StoredReport["data"]; inputKey: string }[] }) => {
    let created = 0;
    for (const r of input.reports) {
      if (this.reports.some((x) => x.teacherId === r.teacherId && x.month === input.month)) continue;
      this.reports.push({ ...r, id: `r${this.reports.length}`, month: input.month, version: 1, createdAt: now(), createdByName: "Coord" });
      created++;
    }
    return Promise.resolve(created);
  };
  insertNextVersion = async (input: { teacherId: string; month: string; data: StoredReport["data"]; inputKey: string }) => {
    const latest = await this.latestReport(input.teacherId, input.month);
    const row = { ...input, id: `r${this.reports.length}`, version: (latest?.version ?? 0) + 1, createdAt: now(), createdByName: "Coord" };
    this.reports.push(row);
    return row;
  };
  contacts = new Map<string, ReportTeacherContact>();
  teacherContacts = (ids: string[]) =>
    Promise.resolve(ids.map((id) => this.contacts.get(id) ?? { teacherId: id, personalEmail: `${id}@mail.com`, active: true }));
  sends: (MonthReportSend & { month: string })[] = [];
  monthSends = (month: string) => Promise.resolve(this.sends.filter((s) => s.month === month));
  reportById = (id: string) => Promise.resolve(this.reports.find((r) => r.id === id) ?? null);
  /** Set to make the next recordSends lose a race. */
  loseRace = false;
  recordSends = (input: { month: string; sends: { report: StoredReport; recipient: string; attempt: number }[]; lot: boolean }) => {
    if (this.loseRace) return Promise.resolve(0);
    let inserted = 0;
    for (const s of input.sends) {
      const exists = this.sends.some(
        (x) => x.reportId === s.report.id && x.recipient.toLowerCase() === s.recipient.toLowerCase() && x.attempt === s.attempt,
      );
      if (exists) continue;
      this.sends.push({
        teacherId: s.report.teacherId,
        month: input.month,
        reportId: s.report.id,
        version: s.report.version,
        recipient: s.recipient,
        attempt: s.attempt,
        sentAt: new Date(now().getTime() + this.sends.length),
        sentByName: "Coord",
        delivery: "queued",
      });
      inserted++;
    }
    return Promise.resolve(inserted);
  };
  proofs: { to: string; reports: StoredReport[] }[] = [];
  recordProof = (input: { to: string; reports: StoredReport[] }) => {
    this.proofs.push({ to: input.to, reports: input.reports });
    return Promise.resolve(input.reports.length);
  };
  sentRows: SentReport[] = [];
  sentListedFor: string[] = [];
  sentReportsOf = (teacherId: string) => {
    this.sentListedFor.push(teacherId);
    return Promise.resolve(this.sentRows);
  };
  sentLookups: [string, string][] = [];
  sentReportOf = (teacherId: string, reportId: string) => {
    this.sentLookups.push([teacherId, reportId]);
    return Promise.resolve(this.reports.find((r) => r.id === reportId && r.teacherId === teacherId) ?? null);
  };
  downloads: StoredReport[] = [];
  auditDownload = (input: { report: StoredReport }) => {
    this.downloads.push(input.report);
    return Promise.resolve();
  };
}

let repo: FakeRepo;
beforeEach(() => {
  repo = new FakeRepo();
});

const list = () => new ListSupervisionReportsUseCase(repo, now);
const generate = () => new GenerateSupervisionReportsUseCase(repo, labels, now);
const regenerate = () => new RegenerateSupervisionReportUseCase(repo, labels);

describe("supervision report use cases (OOC-174)", () => {
  it("lists teachers with qualified supervisions, not greeting-only ones", async () => {
    repo.supervisions = [
      record({ id: "a", teacherId: "t1" }),
      record({ id: "b", teacherId: "t2", positiveNotes: "Hola, buenas tardes", improvementNotes: "Saludos" }),
    ];
    const view = await list().run({ month: "2026-11" });
    expect(view.canGenerate).toBe(true);
    expect(view.rows).toEqual([
      {
        teacherId: "t1",
        teacherName: "Docente t1",
        qualified: 1,
        report: null,
        stale: false,
        active: true,
        hasPersonalEmail: true,
        send: { last: null, sameAsCurrent: false, neverSentCurrent: false, canRetry: false, nextAttempt: 1 },
      },
    ]);
  });

  it("refuses an invalid or future month", async () => {
    await expect(list().run({ month: "2026-13" })).rejects.toBeInstanceOf(SupervisionReportMonthInvalidError);
    await expect(list().run({ month: "2027-01" })).rejects.toBeInstanceOf(SupervisionReportMonthInvalidError);
  });

  it("generates only for a month that has ended", async () => {
    repo.supervisions = [record({ id: "a", sessionDate: "2026-12-01" })];
    expect((await list().run({ month: "2026-12" })).canGenerate).toBe(false);
    await expect(generate().run({ actorId: "u", month: "2026-12" })).rejects.toBeInstanceOf(SupervisionReportMonthOpenError);
  });

  it("generating twice creates once", async () => {
    repo.supervisions = [record({ id: "a", teacherId: "t1" }), record({ id: "b", teacherId: "t2" })];
    expect(await generate().run({ actorId: "u", month: "2026-11" })).toEqual({ created: 2 });
    expect(await generate().run({ actorId: "u", month: "2026-11" })).toEqual({ created: 0 });
    expect(repo.reports).toHaveLength(2);
    expect(repo.reports[0]!.data.teacherName).toBe("Docente t1");
    expect(repo.reports[0]!.data.summary.strengths).toEqual(["Tono de voz"]);
  });

  it("flags a report stale after a correction, a new or a removed supervision — not after a topic edit", async () => {
    repo.supervisions = [record({ id: "a" })];
    await generate().run({ actorId: "u", month: "2026-11" });
    expect((await list().run({ month: "2026-11" })).rows[0]!.stale).toBe(false);
    repo.topicRows[0]!.keywords = ["otra"];
    expect((await list().run({ month: "2026-11" })).rows[0]!.stale).toBe(false);
    repo.supervisions = [record({ id: "a", updatedAt: new Date("2026-11-20T00:00:00Z") })];
    expect((await list().run({ month: "2026-11" })).rows[0]!.stale).toBe(true);
  });

  it("keeps listing a teacher whose supervisions are gone but who has a report", async () => {
    repo.supervisions = [record({ id: "a" })];
    await generate().run({ actorId: "u", month: "2026-11" });
    repo.supervisions = [];
    const rows = (await list().run({ month: "2026-11" })).rows;
    expect(rows).toEqual([
      expect.objectContaining({ teacherId: "t1", qualified: 0, stale: true, report: expect.objectContaining({ version: 1 }) }),
    ]);
  });

  it("regenerate increments the version, and refuses when nothing is left", async () => {
    repo.supervisions = [record({ id: "a" })];
    await expect(regenerate().run({ actorId: "u", teacherId: "t1", month: "2026-11" })).rejects.toBeInstanceOf(
      SupervisionReportNotFoundError,
    );
    await generate().run({ actorId: "u", month: "2026-11" });
    repo.supervisions = [record({ id: "a", positiveNotes: "- Voz: muy clara", updatedAt: new Date("2026-11-21T00:00:00Z") })];
    const v2 = await regenerate().run({ actorId: "u", teacherId: "t1", month: "2026-11" });
    expect(v2.version).toBe(2);
    expect(v2.data.cards[0]!.positives).toEqual([{ topic: "Voz", text: "Muy clara" }]);
    repo.supervisions = [];
    await expect(regenerate().run({ actorId: "u", teacherId: "t1", month: "2026-11" })).rejects.toBeInstanceOf(
      SupervisionReportEmptyError,
    );
    expect((await repo.latestReport("t1", "2026-11"))!.version).toBe(2);
  });

  it("get returns the latest version and audits the download", async () => {
    repo.supervisions = [record({ id: "a" })];
    await generate().run({ actorId: "u", month: "2026-11" });
    const report = await new GetSupervisionReportUseCase(repo).run({ actorId: "u", teacherId: "t1", month: "2026-11" });
    expect(report.version).toBe(1);
    expect(repo.downloads).toHaveLength(1);
    await expect(new GetSupervisionReportUseCase(repo).run({ actorId: "u", teacherId: "t9", month: "2026-11" })).rejects.toBeInstanceOf(
      SupervisionReportNotFoundError,
    );
  });

  it("topics: name taken and last one", async () => {
    await expect(
      new CreateReportTopicUseCase(repo).run({ actorId: "u", fields: { name: "TONO de voz", keywords: ["x"], position: 2 } }),
    ).rejects.toBeInstanceOf(SupervisionReportTopicNameTakenError);
    await expect(
      new UpdateReportTopicUseCase(repo).run({ actorId: "u", id: "tp1", fields: { name: "Tono de voz", keywords: ["voz*"], position: 1 } }),
    ).resolves.toBeUndefined();
    await expect(new RetireReportTopicUseCase(repo).run({ actorId: "u", id: "tp1" })).rejects.toBeInstanceOf(SupervisionReportTopicLastError);
  });
});

describe("sending supervision reports (OOC-177)", () => {
  const sendAll = () => new SendSupervisionReportsUseCase(repo, now);
  const sendOne = () => new SendSupervisionReportUseCase(repo, now);
  const setDelivery = (delivery: ReportDelivery) => {
    for (const s of repo.sends) s.delivery = delivery;
  };

  beforeEach(async () => {
    repo.supervisions = ["t1", "t2", "t3", "t4"].map((t) => record({ id: `s-${t}`, teacherId: t }));
    await generate().run({ actorId: "u", month: "2026-11" });
  });

  it("sends attempt 1 to every teacher with an e-mail, inactive included; counts who has none", async () => {
    repo.contacts.set("t2", { teacherId: "t2", personalEmail: null, active: true });
    repo.contacts.set("t3", { teacherId: "t3", personalEmail: "t3@mail.com", active: false });
    expect(await sendAll().run({ actorId: "u", month: "2026-11" })).toEqual({ sent: 3, withoutEmail: 1, stale: 0 });
    expect(repo.sends.map((s) => [s.teacherId, s.attempt]).sort()).toEqual([
      ["t1", 1],
      ["t3", 1],
      ["t4", 1],
    ]);
  });

  it("never resends a pair in the lot, not even one that bounced", async () => {
    await sendAll().run({ actorId: "u", month: "2026-11" });
    setDelivery("bounced");
    expect(await sendAll().run({ actorId: "u", month: "2026-11" })).toMatchObject({ sent: 0 });
  });

  it("sends a new version and a corrected address again", async () => {
    await sendAll().run({ actorId: "u", month: "2026-11" });
    repo.supervisions = repo.supervisions.map((s) => (s.teacherId === "t1" ? { ...s, positiveNotes: "- Voz: muy clara", updatedAt: new Date("2026-11-21") } : s));
    await regenerate().run({ actorId: "u", teacherId: "t1", month: "2026-11" });
    repo.contacts.set("t2", { teacherId: "t2", personalEmail: "nuevo@mail.com", active: true });
    expect(await sendAll().run({ actorId: "u", month: "2026-11" })).toMatchObject({ sent: 2 });
    const t1 = repo.sends.filter((s) => s.teacherId === "t1");
    expect(t1.map((s) => s.version)).toEqual([1, 2]);
    expect(repo.sends.filter((s) => s.teacherId === "t2").map((s) => s.recipient)).toEqual(["t2@mail.com", "nuevo@mail.com"]);
  });

  it("counts the stale reports it sends as they are", async () => {
    repo.supervisions = repo.supervisions.map((s) => (s.teacherId === "t1" ? { ...s, updatedAt: new Date("2026-11-22") } : s));
    expect(await sendAll().run({ actorId: "u", month: "2026-11" })).toMatchObject({ sent: 4, stale: 1 });
  });

  it("refuses a month that has not ended", async () => {
    await expect(sendAll().run({ actorId: "u", month: "2026-12" })).rejects.toBeInstanceOf(SupervisionReportMonthOpenError);
    await expect(sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-12" })).rejects.toBeInstanceOf(SupervisionReportMonthOpenError);
  });

  it("one teacher: sends, refuses a queued or delivered pair, retries a blocked one as attempt 2", async () => {
    expect(await sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-11" })).toEqual({ attempt: 1 });
    await expect(sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-11" })).rejects.toBeInstanceOf(SupervisionReportAlreadySentError);
    setDelivery("delivered");
    await expect(sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-11" })).rejects.toBeInstanceOf(SupervisionReportAlreadySentError);
    setDelivery("blocked");
    expect(await sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-11" })).toEqual({ attempt: 2 });
  });

  it("one teacher: sends the newest version at the time of the click", async () => {
    repo.supervisions = repo.supervisions.map((s) => (s.teacherId === "t1" ? { ...s, positiveNotes: "- Voz: muy clara", updatedAt: new Date("2026-11-21") } : s));
    await regenerate().run({ actorId: "u", teacherId: "t1", month: "2026-11" });
    await sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-11" });
    expect(repo.sends[0]!.version).toBe(2);
  });

  it("one teacher: no report, no e-mail, a lost race", async () => {
    await expect(sendOne().run({ actorId: "u", teacherId: "t9", month: "2026-11" })).rejects.toBeInstanceOf(SupervisionReportNotFoundError);
    repo.contacts.set("t2", { teacherId: "t2", personalEmail: null, active: true });
    await expect(sendOne().run({ actorId: "u", teacherId: "t2", month: "2026-11" })).rejects.toBeInstanceOf(
      SupervisionReportTeacherWithoutEmailError,
    );
    repo.loseRace = true;
    await expect(sendOne().run({ actorId: "u", teacherId: "t3", month: "2026-11" })).rejects.toBeInstanceOf(SupervisionReportAlreadySentError);
  });

  it("the list carries the send state, the e-mail presence and whether the teacher is on the board", async () => {
    repo.contacts.set("t2", { teacherId: "t2", personalEmail: null, active: false });
    await sendOne().run({ actorId: "u", teacherId: "t1", month: "2026-11" });
    const rows = (await list().run({ month: "2026-11" })).rows;
    expect(rows.find((r) => r.teacherId === "t1")!.send).toMatchObject({ sameAsCurrent: true, neverSentCurrent: false, last: { attempt: 1 } });
    expect(rows.find((r) => r.teacherId === "t2")).toMatchObject({ active: false, hasPersonalEmail: false });
  });

  it("a proof goes to whoever asked, at most three reports, by teacher name, recording no send", async () => {
    const proof = new SendSupervisionReportProofUseCase(repo, now);
    expect(await proof.run({ actorId: "u", actorEmail: "coord@ooc.pe", month: "2026-11" })).toEqual({ sent: 3 });
    expect(repo.proofs[0]!.to).toBe("coord@ooc.pe");
    expect(repo.proofs[0]!.reports.map((r) => r.teacherId)).toEqual(["t1", "t2", "t3"]);
    expect(repo.sends).toHaveLength(0);
    await expect(proof.run({ actorId: "u", actorEmail: "coord@ooc.pe", month: "2026-10" })).rejects.toBeInstanceOf(SupervisionReportNotFoundError);
  });
});

describe("the teacher's own supervision reports (OOC-178)", () => {
  const teachers = (teacherId: string | null) =>
    ({ findByUserId: () => Promise.resolve(teacherId === null ? null : { id: teacherId }) }) as unknown as ITeacherRepository;
  const stored = (id: string, teacherId: string): StoredReport => ({
    id,
    teacherId,
    month: "2026-10",
    version: 1,
    data: { teacherName: "Ana", teacherFirstName: "Ana", month: "2026-10", modules: [], cards: [], summary: { strengths: [], workOn: [] } },
    inputKey: "k",
    createdAt: now(),
    createdByName: "Coord",
  });

  it("lists the sent reports of the session's teacher", async () => {
    repo.sentRows = [{ id: "r1", month: "2026-10", version: 1, sentAt: now() }];
    const rows = await new ListOwnSupervisionReportsUseCase(repo, teachers("t1")).run({ userId: "u-ana" });
    expect(rows).toEqual(repo.sentRows);
    expect(repo.sentListedFor).toEqual(["t1"]);
  });

  it("answers an empty list to an account with no file, reading no report", async () => {
    expect(await new ListOwnSupervisionReportsUseCase(repo, teachers(null)).run({ userId: "u-x" })).toEqual([]);
    expect(repo.sentListedFor).toEqual([]);
  });

  it("serves an own sent version and audits the download", async () => {
    repo.reports = [stored("r1", "t1")];
    const report = await new GetOwnSupervisionReportUseCase(repo, teachers("t1")).run({ userId: "u-ana", reportId: "r1" });
    expect(report.id).toBe("r1");
    expect(repo.sentLookups).toEqual([["t1", "r1"]]);
    expect(repo.downloads.map((r) => r.id)).toEqual(["r1"]);
  });

  it("refuses another teacher's or a never-sent version with the same not-found, auditing nothing", async () => {
    repo.reports = [stored("r1", "t2")];
    await expect(
      new GetOwnSupervisionReportUseCase(repo, teachers("t1")).run({ userId: "u-ana", reportId: "r1" }),
    ).rejects.toBeInstanceOf(SupervisionReportNotFoundError);
    expect(repo.downloads).toEqual([]);
  });

  it("refuses any id to an account with no file, reading nothing", async () => {
    repo.reports = [stored("r1", "t1")];
    await expect(
      new GetOwnSupervisionReportUseCase(repo, teachers(null)).run({ userId: "u-x", reportId: "r1" }),
    ).rejects.toBeInstanceOf(SupervisionReportNotFoundError);
    expect(repo.sentLookups).toEqual([]);
  });
});
