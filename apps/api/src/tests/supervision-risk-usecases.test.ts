import {
  AUDIT_ACTIONS,
  AdjustRiskLevelUseCase,
  CloseRiskMonthUseCase,
  DEFAULT_RISK_RULES,
  GetRiskMonthUseCase,
  GetRiskRulesUseCase,
  ListRiskAdjustmentsUseCase,
  ListRiskIncidentsUseCase,
  SupervisionRiskFieldInvalidError,
  SupervisionRiskMonthClosedError,
  SupervisionRiskMonthInvalidError,
  SupervisionRiskMonthNotClosableError,
  SupervisionRiskRulesInvalidError,
  SupervisionRiskTeacherNotInMonthError,
  UpdateRiskRulesUseCase,
  computeRiskMonth,
  type ISupervisionRiskRepository,
  type RiskAdjustment,
  type RiskClosedMonth,
  type RiskLevel,
  type RiskMonthIncident,
  type RiskMonthSnapshot,
  type RiskRow,
  type RiskRules,
  type RiskSupervisionInput,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";

/**
 * The risk pyramid use cases (OOC-214): month validation against Lima's
 * today, the live × closed read with the previous month's level, the
 * adjustment guard, the close and the rules — over an in-memory repository.
 */

const ACTOR = "0195f5d2-0000-7000-8000-0000000214b0";
const ANA = "0195f5d2-0000-7000-8000-0000000214a1";
const BETO = "0195f5d2-0000-7000-8000-0000000214a2";

// 2026-12-01 12:00 in Lima: the current month is 2026-12, the previous one 2026-11.
const NOW = new Date("2026-12-01T17:00:00.000Z");
const CRITERIA = [
  { key: "A1", label: "Domina el tema" },
  { key: "E3", label: "Respeto" },
];

function supervision(teacherId: string, scores: Record<string, number>, over: Partial<RiskSupervisionInput> = {}): RiskSupervisionInput {
  return {
    teacherId,
    sessionDate: "2026-11-10",
    createdAt: new Date("2026-11-10T20:00:00.000Z"),
    arrival: "on_time",
    requiresFollowUp: false,
    scores,
    criteria: CRITERIA,
    ...over,
  };
}

function emptySnapshot(rules: RiskRules = DEFAULT_RISK_RULES): RiskMonthSnapshot {
  return { teachers: [], supervisions: [], incidents: [], adjustments: [], rules };
}

class FakeRiskRepository implements ISupervisionRiskRepository {
  storedRules: RiskRules = { ...DEFAULT_RISK_RULES };
  criteria = CRITERIA;
  snapshots = new Map<string, RiskMonthSnapshot>();
  closed = new Map<string, RiskClosedMonth>();
  late = 0;
  history: RiskAdjustment[] = [];
  incidentList: RiskMonthIncident[] = [];
  incidentReads: { month: string; teacherId: string }[] = [];
  updates: { actorId: string; rules: RiskRules; changed: string[] }[] = [];
  adjustments: { actorId: string; month: string; teacherId: string; level: RiskLevel | null; reason: string }[] = [];
  closes: { actorId: string; month: string; compute: unknown }[] = [];
  snapshotReads: string[] = [];

  async rules() {
    return this.storedRules;
  }
  async currentCriteria() {
    return this.criteria;
  }
  async updateRules(input: { actorId: string; rules: RiskRules; changed: string[] }) {
    this.updates.push(input);
  }
  async snapshot(month: string) {
    this.snapshotReads.push(month);
    return this.snapshots.get(month) ?? emptySnapshot(this.storedRules);
  }
  async closedMonth(month: string) {
    return this.closed.get(month) ?? null;
  }
  async adjustmentHistory(_month: string, _teacherId: string) {
    return this.history;
  }
  async monthIncidents(month: string, teacherId: string) {
    this.incidentReads.push({ month, teacherId });
    return this.incidentList;
  }
  async adjust(input: { actorId: string; month: string; teacherId: string; level: RiskLevel | null; reason: string }) {
    if (this.closed.has(input.month)) throw new SupervisionRiskMonthClosedError();
    this.adjustments.push(input);
  }
  async close(input: { actorId: string; month: string; compute: (s: RiskMonthSnapshot) => RiskRow[] }) {
    this.closes.push(input);
    return { teachers: input.compute(await this.snapshot(input.month)).length };
  }
  async lateRecords(_month: string, _closedAt: Date) {
    return this.late;
  }
}

function rowsOf(snapshot: RiskMonthSnapshot): RiskRow[] {
  return computeRiskMonth(snapshot);
}

function closedMonthOf(month: string, snapshot: RiskMonthSnapshot): RiskClosedMonth {
  return {
    month,
    closedAt: new Date("2026-12-01T15:00:00.000Z"),
    closedByName: "Coordinadora",
    rules: snapshot.rules,
    rows: rowsOf(snapshot),
  };
}

// Ana: two supervisions with a score of 1 → 2 × (3 + 1 − 1) = 6 points (low). Beto: perfect 5s (standout).
function novemberSnapshot(): RiskMonthSnapshot {
  return {
    ...emptySnapshot(),
    teachers: [
      { teacherId: ANA, teacherName: "Ana" },
      { teacherId: BETO, teacherName: "Beto" },
    ],
    supervisions: [
      supervision(ANA, { A1: 1, E3: 5 }),
      supervision(ANA, { A1: 1, E3: 5 }, { sessionDate: "2026-11-12" }),
      supervision(BETO, { A1: 5, E3: 5 }),
      supervision(BETO, { A1: 5, E3: 5 }, { sessionDate: "2026-11-11" }),
    ],
  };
}

describe("month validation", () => {
  const cases: [string, string][] = [
    ["a month that does not exist", "2026-13"],
    ["a malformed month", "26-11"],
    ["a month after the current one in Lima", "2027-01"],
  ];

  for (const [label, month] of cases) {
    it(`refuses ${label} in Get, Adjust and Close`, async () => {
      const repo = new FakeRiskRepository();
      await expect(new GetRiskMonthUseCase(repo, () => NOW).run({ month })).rejects.toBeInstanceOf(SupervisionRiskMonthInvalidError);
      await expect(
        new AdjustRiskLevelUseCase(repo, () => NOW).run({ actorId: ACTOR, month, teacherId: ANA, level: "high", reason: "x" }),
      ).rejects.toBeInstanceOf(SupervisionRiskMonthInvalidError);
      await expect(new CloseRiskMonthUseCase(repo, () => NOW).run({ actorId: ACTOR, month })).rejects.toBeInstanceOf(
        SupervisionRiskMonthInvalidError,
      );
    });
  }

  it("uses Lima, not UTC, for the current month", async () => {
    // 2026-12-01 03:00 UTC is still 2026-11-30 22:00 in Lima: December is in the future.
    const lima = new Date("2026-12-01T03:00:00.000Z");
    const repo = new FakeRiskRepository();
    await expect(new GetRiskMonthUseCase(repo, () => lima).run({ month: "2026-12" })).rejects.toBeInstanceOf(
      SupervisionRiskMonthInvalidError,
    );
  });
});

describe("GetRiskMonthUseCase", () => {
  it("defaults to the month before the current one in Lima", async () => {
    const repo = new FakeRiskRepository();
    const view = await new GetRiskMonthUseCase(repo, () => NOW).run({});
    expect(view.month).toBe("2026-11");
  });

  it("computes an open month from the snapshot with zeros in the five level counts", async () => {
    const repo = new FakeRiskRepository();
    repo.snapshots.set("2026-11", novemberSnapshot());
    repo.late = 7;
    const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-11" });
    expect(view.closed).toBeNull();
    expect(view.lateRecords).toBe(0);
    expect(view.rows.map((r) => [r.teacherName, r.finalLevel])).toEqual([
      ["Ana", "low"],
      ["Beto", "standout"],
    ]);
    expect(view.levelCounts).toEqual({ standout: 1, none: 0, low: 1, medium: 0, high: 0 });
  });

  it("reads a closed month from the stored rows with the late records count", async () => {
    const repo = new FakeRiskRepository();
    const closed = closedMonthOf("2026-11", novemberSnapshot());
    repo.closed.set("2026-11", closed);
    repo.late = 3;
    const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-11" });
    expect(view.closed).toEqual({ closedAt: closed.closedAt, closedByName: "Coordinadora" });
    expect(view.lateRecords).toBe(3);
    expect(view.rows).toHaveLength(2);
    expect(view.levelCounts).toEqual({ standout: 1, none: 0, low: 1, medium: 0, high: 0 });
    // A closed month is never recomputed from the live data.
    expect(repo.snapshotReads).not.toContain("2026-11");
  });

  it("answers the current month live", async () => {
    const repo = new FakeRiskRepository();
    const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-12" });
    expect(view.month).toBe("2026-12");
    expect(view.rows).toEqual([]);
  });

  describe("previous level", () => {
    function decemberSnapshot(): RiskMonthSnapshot {
      return {
        ...emptySnapshot(),
        teachers: [
          { teacherId: ANA, teacherName: "Ana" },
          { teacherId: BETO, teacherName: "Beto" },
        ],
        supervisions: [supervision(ANA, { A1: 5, E3: 5 }, { sessionDate: "2026-12-01" })],
      };
    }

    it("reads the stored final level of a closed previous month, not provisional", async () => {
      const repo = new FakeRiskRepository();
      repo.snapshots.set("2026-12", decemberSnapshot());
      repo.closed.set("2026-11", closedMonthOf("2026-11", novemberSnapshot()));
      const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-12" });
      expect(view.rows).toHaveLength(1);
      expect(view.rows[0]).toMatchObject({ teacherId: ANA, previousLevel: "low", previousProvisional: false });
    });

    it("computes an open previous month live with today's rules, provisional", async () => {
      const repo = new FakeRiskRepository();
      repo.snapshots.set("2026-12", decemberSnapshot());
      repo.snapshots.set("2026-11", novemberSnapshot());
      const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-12" });
      expect(view.rows[0]).toMatchObject({ teacherId: ANA, previousLevel: "low", previousProvisional: true });
    });

    it("is null when the teacher has no row in the previous month", async () => {
      const repo = new FakeRiskRepository();
      repo.snapshots.set("2026-12", decemberSnapshot());
      const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-12" });
      expect(view.rows[0]).toMatchObject({ teacherId: ANA, previousLevel: null, previousProvisional: false });
    });

    it("reads the previous month of a closed month the same way", async () => {
      const repo = new FakeRiskRepository();
      repo.closed.set("2026-11", closedMonthOf("2026-11", novemberSnapshot()));
      const octoberSnapshot: RiskMonthSnapshot = {
        ...emptySnapshot(),
        teachers: [{ teacherId: BETO, teacherName: "Beto" }],
        supervisions: [supervision(BETO, { A1: 1, E3: 1 }, { sessionDate: "2026-10-05" })],
      };
      repo.snapshots.set("2026-10", octoberSnapshot);
      const view = await new GetRiskMonthUseCase(repo, () => NOW).run({ month: "2026-11" });
      const beto = view.rows.find((r) => r.teacherId === BETO)!;
      const ana = view.rows.find((r) => r.teacherId === ANA)!;
      expect(beto).toMatchObject({ previousLevel: "high", previousProvisional: true });
      expect(ana).toMatchObject({ previousLevel: null, previousProvisional: false });
    });
  });
});

describe("AdjustRiskLevelUseCase", () => {
  function repoWithNovember(): FakeRiskRepository {
    const repo = new FakeRiskRepository();
    repo.snapshots.set("2026-11", novemberSnapshot());
    return repo;
  }
  const run = (repo: FakeRiskRepository, over: Partial<Parameters<AdjustRiskLevelUseCase["run"]>[0]> = {}) =>
    new AdjustRiskLevelUseCase(repo, () => NOW).run({
      actorId: ACTOR,
      month: "2026-11",
      teacherId: ANA,
      level: "high",
      reason: "Escalated by coordination",
      ...over,
    });

  for (const reason of ["", "   \n\t", "x".repeat(1001)]) {
    it(`refuses a reason of ${JSON.stringify(reason.length > 20 ? `${reason.length} chars` : reason)}`, async () => {
      const repo = repoWithNovember();
      await expect(run(repo, { reason })).rejects.toMatchObject({
        constructor: SupervisionRiskFieldInvalidError,
        path: "reason",
      });
      expect(repo.adjustments).toEqual([]);
    });
  }

  it("refuses a teacher with no row in the month", async () => {
    const repo = repoWithNovember();
    await expect(run(repo, { teacherId: "0195f5d2-0000-7000-8000-0000000214ff" })).rejects.toBeInstanceOf(
      SupervisionRiskTeacherNotInMonthError,
    );
    expect(repo.adjustments).toEqual([]);
  });

  it("stores the trimmed reason and the level", async () => {
    const repo = repoWithNovember();
    await run(repo, { reason: "  Escalated by coordination \n" });
    expect(repo.adjustments).toEqual([
      { actorId: ACTOR, month: "2026-11", teacherId: ANA, level: "high", reason: "Escalated by coordination" },
    ]);
  });

  it("accepts a reason of exactly 1000 characters and a null level (back to automatic)", async () => {
    const repo = repoWithNovember();
    await run(repo, { level: null, reason: "x".repeat(1000) });
    expect(repo.adjustments[0]).toMatchObject({ level: null });
  });

  it("accepts the current month", async () => {
    const repo = new FakeRiskRepository();
    repo.snapshots.set("2026-12", {
      ...emptySnapshot(),
      teachers: [{ teacherId: ANA, teacherName: "Ana" }],
      supervisions: [supervision(ANA, { A1: 5, E3: 5 }, { sessionDate: "2026-12-01" })],
    });
    await run(repo, { month: "2026-12" });
    expect(repo.adjustments).toHaveLength(1);
  });

  it("answers a closed month with the conflict before the missing teacher", async () => {
    const repo = repoWithNovember();
    repo.closed.set("2026-11", closedMonthOf("2026-11", novemberSnapshot()));
    await expect(run(repo, { teacherId: "0195f5d2-0000-7000-8000-0000000214ff" })).rejects.toBeInstanceOf(
      SupervisionRiskMonthClosedError,
    );
    await expect(run(repo)).rejects.toBeInstanceOf(SupervisionRiskMonthClosedError);
    expect(repo.adjustments).toEqual([]);
  });
});

describe("ListRiskAdjustmentsUseCase", () => {
  it("returns the repository history, newest first, after validating the month", async () => {
    const repo = new FakeRiskRepository();
    repo.history = [
      { teacherId: ANA, level: "high", reason: "b", createdAt: new Date("2026-12-01T10:00:00.000Z"), createdByName: "C" },
      { teacherId: ANA, level: null, reason: "a", createdAt: new Date("2026-11-30T10:00:00.000Z"), createdByName: "C" },
    ];
    const uc = new ListRiskAdjustmentsUseCase(repo, () => NOW);
    expect(await uc.run({ month: "2026-11", teacherId: ANA })).toEqual(repo.history);
    await expect(uc.run({ month: "2027-02", teacherId: ANA })).rejects.toBeInstanceOf(SupervisionRiskMonthInvalidError);
  });
});

describe("ListRiskIncidentsUseCase", () => {
  it("returns the teacher's incidents of the month from the repository", async () => {
    const repo = new FakeRiskRepository();
    repo.incidentList = [
      { incidentDate: "2026-11-20", typeName: "Otro", points: 2, grave: false },
      { incidentDate: "2026-11-05", typeName: "Falta de respeto", points: 0, grave: true },
    ];
    const uc = new ListRiskIncidentsUseCase(repo, () => NOW);
    expect(await uc.run({ month: "2026-11", teacherId: ANA })).toEqual(repo.incidentList);
    expect(repo.incidentReads).toEqual([{ month: "2026-11", teacherId: ANA }]);
  });

  it("refuses a malformed or future month without reading", async () => {
    const repo = new FakeRiskRepository();
    const uc = new ListRiskIncidentsUseCase(repo, () => NOW);
    await expect(uc.run({ month: "2026-13", teacherId: ANA })).rejects.toBeInstanceOf(SupervisionRiskMonthInvalidError);
    await expect(uc.run({ month: "2027-02", teacherId: ANA })).rejects.toBeInstanceOf(SupervisionRiskMonthInvalidError);
    expect(repo.incidentReads).toEqual([]);
  });
});

describe("CloseRiskMonthUseCase", () => {
  it("refuses the current month", async () => {
    const repo = new FakeRiskRepository();
    await expect(new CloseRiskMonthUseCase(repo, () => NOW).run({ actorId: ACTOR, month: "2026-12" })).rejects.toBeInstanceOf(
      SupervisionRiskMonthNotClosableError,
    );
    expect(repo.closes).toEqual([]);
  });

  it("closes an earlier month computing the rule, and returns the teacher count", async () => {
    const repo = new FakeRiskRepository();
    repo.snapshots.set("2026-11", novemberSnapshot());
    const result = await new CloseRiskMonthUseCase(repo, () => NOW).run({ actorId: ACTOR, month: "2026-11" });
    expect(result).toEqual({ teachers: 2 });
    expect(repo.closes).toHaveLength(1);
    expect(repo.closes[0]).toMatchObject({ actorId: ACTOR, month: "2026-11" });
    expect(repo.closes[0]!.compute).toBe(computeRiskMonth);
  });

  it("closes a month with no rows", async () => {
    const repo = new FakeRiskRepository();
    expect(await new CloseRiskMonthUseCase(repo, () => NOW).run({ actorId: ACTOR, month: "2026-10" })).toEqual({ teachers: 0 });
  });
});

describe("risk rules", () => {
  it("reads the rules with the criteria of the newest form", async () => {
    const repo = new FakeRiskRepository();
    expect(await new GetRiskRulesUseCase(repo).run()).toEqual({ rules: DEFAULT_RISK_RULES, criteria: CRITERIA });
  });

  it("normalizes against the current criteria and passes the changed fields", async () => {
    const repo = new FakeRiskRepository();
    const next = { ...DEFAULT_RISK_RULES, lowPoints: 6, respectCriterionKey: " A1 " };
    const saved = await new UpdateRiskRulesUseCase(repo).run({ actorId: ACTOR, rules: next });
    expect(saved).toEqual({ ...DEFAULT_RISK_RULES, lowPoints: 6, respectCriterionKey: "A1" });
    expect(repo.updates).toEqual([{ actorId: ACTOR, rules: saved, changed: ["lowPoints", "respectCriterionKey"] }]);
  });

  it("does not write when nothing changed", async () => {
    const repo = new FakeRiskRepository();
    const saved = await new UpdateRiskRulesUseCase(repo).run({ actorId: ACTOR, rules: { ...DEFAULT_RISK_RULES } });
    expect(saved).toEqual(DEFAULT_RISK_RULES);
    expect(repo.updates).toEqual([]);
  });

  it("refuses a criterion key that the newest form does not have", async () => {
    const repo = new FakeRiskRepository();
    await expect(
      new UpdateRiskRulesUseCase(repo).run({ actorId: ACTOR, rules: { ...DEFAULT_RISK_RULES, respectCriterionKey: "Z9" } }),
    ).rejects.toBeInstanceOf(SupervisionRiskRulesInvalidError);
    expect(repo.updates).toEqual([]);
  });
});

describe("audit catalog", () => {
  it("has the three risk pyramid actions", () => {
    expect(Object.keys(AUDIT_ACTIONS)).toEqual(
      expect.arrayContaining(["supervision.risk_adjusted", "supervision.risk_month_closed", "supervision.risk_rules_updated"]),
    );
  });
});

