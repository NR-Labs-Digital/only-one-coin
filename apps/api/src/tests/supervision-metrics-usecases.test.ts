import {
  GetMetricsMonthUseCase,
  GetMetricsSettingsUseCase,
  GetMonthAnalysisUseCase,
  GetMyMetricsUseCase,
  ListSupervisorSupervisionsUseCase,
  SupervisionMetricsAnalysisInvalidError,
  SupervisionMetricsMonthInvalidError,
  SupervisionMetricsSettingsInvalidError,
  UpdateMetricsSettingsUseCase,
  UpdateMonthAnalysisUseCase,
  type ISupervisionMetricsRepository,
  type MetricsActivityInput,
  type MetricsLineInput,
  type MetricsRules,
  type MetricsSupervisionInput,
  type MonthAnalysisField,
  type MonthAnalysisFields,
  type StoredMonthAnalysis,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";

/**
 * The supervision metrics use cases (OOC-175): month resolution and
 * validation, the panel's assembly, "mine" scoped to the session, the
 * month's analysis and the institutional percentage.
 */

// 2 December 2026, 10:00 in Lima: the current month is 2026-12, the default 2026-11.
const NOW = new Date("2026-12-02T15:00:00.000Z");
const clock = () => NOW;
const ACTOR = "u-rosa";
const EMPTY: MonthAnalysisFields = { mainMessage: null, conclusions: null, problems: null, actions: null, decisions: null };

const supervision = (overrides: Partial<MetricsSupervisionInput> = {}): MetricsSupervisionInput => ({
  id: "s1",
  teacherId: "t-ana",
  teacherName: "Ana",
  supervisorUserId: ACTOR,
  supervisorName: "Rosa",
  module: 1,
  fullCourse: false,
  sessionDate: "2026-11-10",
  positiveNotes: null,
  improvementNotes: null,
  formId: "f",
  formCreatedAt: new Date("2026-11-01T00:00:00Z"),
  formGroups: [{ key: "A", label: "Dominio", criteria: [{ key: "A1", label: "Domina el tema" }] }],
  scores: { A1: 4 },
  ...overrides,
});

const line = (overrides: Partial<MetricsLineInput> = {}): MetricsLineInput => ({
  id: "s1",
  sessionDate: "2026-11-10",
  teacherName: "Ana",
  module: 1,
  fullCourse: false,
  slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
  positiveNotes: "Muy buena clase.",
  improvementNotes: null,
  ...overrides,
});

class FakeMetricsRepository implements ISupervisionMetricsRepository {
  storedRules: MetricsRules = { scoreThreshold: 3, institutionalPercent: 10 };
  months = new Map<string, MetricsSupervisionInput[]>();
  activityRows: MetricsActivityInput[] = [];
  lines: MetricsLineInput[] = [];
  stored = new Map<string, StoredMonthAnalysis>();
  activityReads: { fromMonth: string; toMonth: string; supervisorUserId?: string }[] = [];
  lineReads: { month: string; supervisorUserId: string }[] = [];
  saves: { actorId: string; month: string; fields: MonthAnalysisFields; changed: MonthAnalysisField[] }[] = [];
  percentUpdates: { actorId: string; institutionalPercent: number }[] = [];

  async rules() {
    return this.storedRules;
  }
  async monthSupervisions(month: string) {
    return this.months.get(month) ?? [];
  }
  async activity(input: { fromMonth: string; toMonth: string; supervisorUserId?: string }) {
    this.activityReads.push(input);
    return this.activityRows;
  }
  async supervisorLines(input: { month: string; supervisorUserId: string }) {
    this.lineReads.push(input);
    return this.lines;
  }
  async analysis(month: string) {
    return this.stored.get(month) ?? null;
  }
  async saveAnalysis(input: { actorId: string; month: string; fields: MonthAnalysisFields; changed: MonthAnalysisField[] }) {
    this.saves.push(input);
    this.stored.set(input.month, { month: input.month, ...input.fields, updatedAt: NOW, updatedByName: "Rosa" });
  }
  async updateInstitutionalPercent(input: { actorId: string; institutionalPercent: number }) {
    this.percentUpdates.push(input);
    this.storedRules = { ...this.storedRules, institutionalPercent: input.institutionalPercent };
  }
}

describe("month resolution", () => {
  it.each([
    ["a month that does not exist", "2026-13"],
    ["a malformed month", "26-11"],
    ["a month after the current one in Lima", "2027-01"],
  ])("refuses %s everywhere", async (_label, month) => {
    const repo = new FakeMetricsRepository();
    const refusals = [
      new GetMetricsMonthUseCase(repo, clock).run({ month }),
      new ListSupervisorSupervisionsUseCase(repo, clock).run({ supervisorUserId: "u", month }),
      new GetMyMetricsUseCase(repo, clock).run({ actorId: ACTOR, month }),
      new GetMonthAnalysisUseCase(repo, clock).run({ month }),
      new UpdateMonthAnalysisUseCase(repo, clock).run({ actorId: ACTOR, month, fields: EMPTY }),
    ];
    for (const refusal of refusals) await expect(refusal).rejects.toBeInstanceOf(SupervisionMetricsMonthInvalidError);
  });

  it("accepts the current month and defaults to the previous one in Lima", async () => {
    const repo = new FakeMetricsRepository();
    expect((await new GetMetricsMonthUseCase(repo, clock).run({ month: "2026-12" })).month).toBe("2026-12");
    expect((await new GetMetricsMonthUseCase(repo, clock).run({})).month).toBe("2026-11");
    // 1 December 03:00 UTC is still 30 November in Lima: the default is October.
    const lateNovember = () => new Date("2026-12-01T03:00:00.000Z");
    expect((await new GetMetricsMonthUseCase(repo, lateNovember).run({})).month).toBe("2026-10");
  });
});

describe("GetMetricsMonthUseCase", () => {
  it("assembles the month, the previous month's totals, the rules and the 12-month trend", async () => {
    const repo = new FakeMetricsRepository();
    repo.storedRules = { scoreThreshold: 2, institutionalPercent: 50 };
    repo.months.set("2026-11", [supervision({ scores: { A1: 2 } }), supervision({ id: "s2", teacherId: "t-beto", scores: { A1: 5 } })]);
    repo.months.set("2026-10", [supervision({ sessionDate: "2026-10-05", scores: { A1: 3 } })]);
    repo.activityRows = [
      { supervisorUserId: ACTOR, supervisorName: "Rosa", sessionDate: "2026-11-10", positiveNotes: "Muy bien.", improvementNotes: null },
      { supervisorUserId: ACTOR, supervisorName: "Rosa", sessionDate: "2025-12-01", positiveNotes: null, improvementNotes: null },
    ];

    const view = await new GetMetricsMonthUseCase(repo, clock).run({ month: "2026-11" });

    expect(view).toMatchObject({
      month: "2026-11",
      scoreThreshold: 2,
      institutionalPercent: 50,
      current: { supervisions: 2, teachers: 2, scoreSum: 7, scoreCount: 2 },
      previous: { month: "2026-10", supervisions: 1, teachers: 1, scoreSum: 3, scoreCount: 1 },
      modules: [{ module: 1, fullCourse: false, count: 2 }],
      supervisors: [{ userId: ACTOR, name: "Rosa", total: 2, withFeedback: 0 }],
      weaknesses: [{ key: "A1", supervisions: 1, teachers: 1, institutional: true }],
      strengths: [{ teacherId: "t-beto", teacherName: "Ana", supervisions: 1 }],
    });
    expect(view.trend.months).toHaveLength(12);
    expect(view.trend.months[0]).toBe("2025-12");
    expect(view.trend.months[11]).toBe("2026-11");
    expect(view.trend.supervisors).toEqual([
      { userId: ACTOR, name: "Rosa", totals: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], withFeedback: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] },
    ]);
    expect(repo.activityReads).toEqual([{ fromMonth: "2025-12", toMonth: "2026-11" }]);
  });
});

describe("ListSupervisorSupervisionsUseCase", () => {
  it("reads the named supervisor's lines of the month without the texts", async () => {
    const repo = new FakeMetricsRepository();
    repo.lines = [line(), line({ id: "s2", positiveNotes: null })];
    const items = await new ListSupervisorSupervisionsUseCase(repo, clock).run({ supervisorUserId: "u-ana", month: "2026-11" });
    expect(repo.lineReads).toEqual([{ month: "2026-11", supervisorUserId: "u-ana" }]);
    expect(items.map((i) => [i.id, i.hasFeedback])).toEqual([
      ["s1", true],
      ["s2", false],
    ]);
    expect(items[0]).not.toHaveProperty("positiveNotes");
  });
});

describe("GetMyMetricsUseCase", () => {
  it("reads only the session's supervisions and counts them", async () => {
    const repo = new FakeMetricsRepository();
    repo.lines = [line(), line({ id: "s2", positiveNotes: null })];
    repo.activityRows = [
      { supervisorUserId: ACTOR, supervisorName: "Rosa", sessionDate: "2026-11-10", positiveNotes: "Muy bien.", improvementNotes: null },
      { supervisorUserId: ACTOR, supervisorName: "Rosa", sessionDate: "2026-11-11", positiveNotes: null, improvementNotes: null },
      // Defensive: a row of someone else never counts, even if the repository returned it.
      { supervisorUserId: "u-other", supervisorName: "Otra", sessionDate: "2026-11-11", positiveNotes: null, improvementNotes: null },
    ];
    const view = await new GetMyMetricsUseCase(repo, clock).run({ actorId: ACTOR });
    expect(repo.lineReads).toEqual([{ month: "2026-11", supervisorUserId: ACTOR }]);
    expect(repo.activityReads).toEqual([{ fromMonth: "2025-12", toMonth: "2026-11", supervisorUserId: ACTOR }]);
    expect(view.month).toBe("2026-11");
    expect(view.total).toBe(2);
    expect(view.withFeedback).toBe(1);
    expect(view.trend.totals.at(-1)).toBe(2);
    expect(view.trend.withFeedback.at(-1)).toBe(1);
    expect(view.items).toHaveLength(2);
  });

  it("gives twelve zeros when the supervisor has nothing", async () => {
    const view = await new GetMyMetricsUseCase(new FakeMetricsRepository(), clock).run({ actorId: ACTOR, month: "2026-11" });
    expect(view).toMatchObject({ total: 0, withFeedback: 0, items: [] });
    expect(view.trend.totals).toEqual(Array(12).fill(0));
    expect(view.trend.withFeedback).toEqual(Array(12).fill(0));
  });
});

describe("the month's analysis", () => {
  it("reads an untouched month as five nulls", async () => {
    const view = await new GetMonthAnalysisUseCase(new FakeMetricsRepository(), clock).run({ month: "2026-11" });
    expect(view).toEqual({ month: "2026-11", ...EMPTY, updatedAt: null, updatedByName: null });
  });

  it("saves trimmed text, blank as null, and names only the changed fields", async () => {
    const repo = new FakeMetricsRepository();
    const uc = new UpdateMonthAnalysisUseCase(repo, clock);
    const view = await uc.run({ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, mainMessage: "  Mes estable. ", problems: "   " } });
    expect(repo.saves).toEqual([{ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, mainMessage: "Mes estable." }, changed: ["mainMessage"] }]);
    expect(view).toMatchObject({ month: "2026-11", mainMessage: "Mes estable.", problems: null, updatedByName: "Rosa", updatedAt: NOW });

    await uc.run({ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, mainMessage: "Mes estable.", decisions: "Capacitar." } });
    expect(repo.saves.at(-1)!.changed).toEqual(["decisions"]);
  });

  it("writes nothing when nothing changed, including all blank on an untouched month", async () => {
    const repo = new FakeMetricsRepository();
    const uc = new UpdateMonthAnalysisUseCase(repo, clock);
    await uc.run({ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, actions: "  " } });
    await uc.run({ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, actions: "Taller." } });
    await uc.run({ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, actions: " Taller. " } });
    expect(repo.saves).toHaveLength(1);
  });

  it("refuses a text over 5000 characters", async () => {
    const repo = new FakeMetricsRepository();
    await expect(
      new UpdateMonthAnalysisUseCase(repo, clock).run({ actorId: ACTOR, month: "2026-11", fields: { ...EMPTY, conclusions: "x".repeat(5001) } }),
    ).rejects.toBeInstanceOf(SupervisionMetricsAnalysisInvalidError);
    expect(repo.saves).toEqual([]);
  });
});

describe("the metrics settings", () => {
  it("reads the institutional percentage", async () => {
    const repo = new FakeMetricsRepository();
    expect(await new GetMetricsSettingsUseCase(repo).run()).toEqual({ institutionalPercent: 10 });
  });

  it("writes only a change", async () => {
    const repo = new FakeMetricsRepository();
    const uc = new UpdateMetricsSettingsUseCase(repo);
    expect(await uc.run({ actorId: ACTOR, institutionalPercent: 10 })).toEqual({ institutionalPercent: 10 });
    expect(repo.percentUpdates).toEqual([]);
    expect(await uc.run({ actorId: ACTOR, institutionalPercent: 25 })).toEqual({ institutionalPercent: 25 });
    expect(repo.percentUpdates).toEqual([{ actorId: ACTOR, institutionalPercent: 25 }]);
  });

  it.each([0, 101, 12.5])("refuses %s with the path", async (value) => {
    const repo = new FakeMetricsRepository();
    await expect(new UpdateMetricsSettingsUseCase(repo).run({ actorId: ACTOR, institutionalPercent: value })).rejects.toMatchObject({
      reason: "supervision.metrics_settings_invalid",
      path: "institutionalPercent",
    });
    await expect(new UpdateMetricsSettingsUseCase(repo).run({ actorId: ACTOR, institutionalPercent: value })).rejects.toBeInstanceOf(
      SupervisionMetricsSettingsInvalidError,
    );
    expect(repo.percentUpdates).toEqual([]);
  });
});
