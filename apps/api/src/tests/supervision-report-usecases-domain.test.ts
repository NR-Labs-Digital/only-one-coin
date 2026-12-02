import {
  CreateReportTopicUseCase,
  GenerateSupervisionReportsUseCase,
  GetSupervisionReportUseCase,
  ListSupervisionReportsUseCase,
  RegenerateSupervisionReportUseCase,
  RetireReportTopicUseCase,
  SupervisionReportEmptyError,
  SupervisionReportMonthInvalidError,
  SupervisionReportMonthOpenError,
  SupervisionReportNotFoundError,
  SupervisionReportTopicLastError,
  SupervisionReportTopicNameTakenError,
  UpdateReportTopicUseCase,
  type ISupervisionReportRepository,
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
      { teacherId: "t1", teacherName: "Docente t1", qualified: 1, report: null, stale: false },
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
