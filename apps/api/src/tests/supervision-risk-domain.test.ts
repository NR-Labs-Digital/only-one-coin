import {
  DEFAULT_RISK_RULES,
  SupervisionRiskRulesInvalidError,
  changedRiskRules,
  computeRiskMonth,
  limaMonth,
  normalizeRiskRules,
  previousMonth,
  riskRank,
  supervisionRiskPoints,
  type RiskAdjustment,
  type RiskIncidentInput,
  type RiskMonthSnapshot,
  type RiskRules,
  type RiskSupervisionInput,
  type SupervisionArrival,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";

/**
 * The monthly risk pyramid (OOC-214): points per supervision, incidents,
 * GRAVE, trend, the automatic level, Destacado and coordination's
 * adjustment — the client's Apps Script rule, compared in integers.
 */

const ANA = "0195f5d2-0000-7000-8000-0000000214a1";
const BETO = "0195f5d2-0000-7000-8000-0000000214a2";
const CARLA = "0195f5d2-0000-7000-8000-0000000214a3";

const CRITERIA_2027 = [
  { key: "A1", label: "Domina el tema" },
  { key: "A2", label: "Contenido adecuado al nivel" },
  { key: "A3", label: "Uso de ejemplos y recursos" },
  { key: "B1", label: "Voz clara y audible" },
  { key: "B2", label: "Dinamismo, lenguaje corporal, interacción" },
  { key: "B3", label: "Explicaciones claras" },
  { key: "C1", label: "Evaluaciones alineadas a lineamientos" },
  { key: "D1", label: "Organización del Classroom" },
  { key: "D2", label: "Publicación oportuna de anuncios y grabaciones" },
  { key: "D3", label: "Compartir materiales en el espacio correspondiente" },
  { key: "D4", label: "Publicación oportuna de notas" },
  { key: "E1", label: "Puntualidad (inicio y cierre)" },
  { key: "E2", label: "Cámara encendida" },
  { key: "E3", label: "Trato respetuoso" },
  { key: "E4", label: "Atención a dudas" },
];
const KEYS = CRITERIA_2027.map((c) => c.key);

let seq = 0;
function sup(
  overrides: {
    teacherId?: string;
    scores?: Record<string, number>;
    arrival?: SupervisionArrival;
    requiresFollowUp?: boolean;
    sessionDate?: string;
    createdAt?: Date;
  } = {},
): RiskSupervisionInput {
  seq += 1;
  return {
    teacherId: overrides.teacherId ?? ANA,
    sessionDate: overrides.sessionDate ?? "2026-11-10",
    createdAt: overrides.createdAt ?? new Date(Date.UTC(2026, 10, 10, 12, 0, seq)),
    arrival: overrides.arrival ?? "on_time",
    requiresFollowUp: overrides.requiresFollowUp ?? false,
    scores: { ...Object.fromEntries(KEYS.map((k) => [k, 5])), ...overrides.scores },
    criteria: CRITERIA_2027,
  };
}

/** A supervision worth exactly `points` points (a 2 is worth 2 points, C1 at 3 the odd one). */
function supWorth(points: number, overrides: Parameters<typeof sup>[0] = {}): RiskSupervisionInput {
  const scores: Record<string, number> = {};
  let left = points;
  for (const key of ["A1", "A2", "A3", "B1", "B2", "B3", "D1", "D2", "D3", "D4"]) {
    if (left >= 2) {
      scores[key] = 2;
      left -= 2;
    }
  }
  if (left === 1) scores.C1 = 3;
  return sup({ ...overrides, scores: { ...scores, ...overrides.scores } });
}

const incident = (overrides: Partial<RiskIncidentInput> = {}): RiskIncidentInput => ({
  teacherId: ANA,
  points: 0,
  grave: false,
  ...overrides,
});

function month(overrides: Partial<RiskMonthSnapshot> = {}): RiskMonthSnapshot {
  return {
    teachers: [
      { teacherId: ANA, teacherName: "Ana Ruiz" },
      { teacherId: BETO, teacherName: "Beto Díaz" },
      { teacherId: CARLA, teacherName: "Carla Paz" },
    ],
    supervisions: [],
    incidents: [],
    adjustments: [],
    rules: DEFAULT_RISK_RULES,
    ...overrides,
  };
}

const row = (snapshot: RiskMonthSnapshot, teacherId = ANA) => {
  const found = computeRiskMonth(snapshot).find((r) => r.teacherId === teacherId);
  if (!found) throw new Error("no row");
  return found;
};

describe("supervisionRiskPoints", () => {
  it.each([
    [3, 1],
    [2, 2],
    [1, 3],
    [4, 0],
    [5, 0],
  ])("a score of %i is worth %i", (score, points) => {
    expect(supervisionRiskPoints(sup({ scores: { B2: score } }), DEFAULT_RISK_RULES)).toBe(points);
  });

  it.each([
    ["late_moderate", 1],
    ["late_major", 2],
    ["late_minor", 0],
    ["on_time", 0],
    ["early", 0],
  ] as const)("arrival %s adds %i", (arrival, points) => {
    expect(supervisionRiskPoints(sup({ arrival }), DEFAULT_RISK_RULES)).toBe(points);
  });

  it("follow-up adds 2", () => {
    expect(supervisionRiskPoints(sup({ requiresFollowUp: true }), DEFAULT_RISK_RULES)).toBe(2);
  });
});

describe("computeRiskMonth — total and GRAVE", () => {
  it("sums the incidents into the total", () => {
    const r = row(month({ supervisions: [supWorth(3)], incidents: [incident({ points: 4 })] }));
    expect(r.supervisionPoints).toBe(3);
    expect(r.incidentPoints).toBe(4);
    expect(r.totalPoints).toBe(7);
    expect(r.grave).toBe(false);
  });

  it("a GRAVE incident makes the teacher high, even at zero points", () => {
    const r = row(month({ incidents: [incident({ grave: true })] }));
    expect(r.totalPoints).toBe(0);
    expect(r.grave).toBe(true);
    expect(r.autoLevel).toBe("high");
    expect(r.calcNote).toBe("grave");
  });

  it("E3 at 2 is GRAVE", () => {
    const r = row(month({ supervisions: [sup({ scores: { E3: 2 } })] }));
    expect(r.grave).toBe(true);
    expect(r.autoLevel).toBe("high");
  });

  it("E3 at 3 is not GRAVE (only one point)", () => {
    const r = row(month({ supervisions: [sup({ scores: { E3: 3 } })] }));
    expect(r.grave).toBe(false);
    expect(r.totalPoints).toBe(1);
    expect(r.autoLevel).toBe("none");
  });

  it("a form version without E3 never triggers the rule", () => {
    const s = sup();
    delete s.scores.E3;
    s.criteria = CRITERIA_2027.filter((c) => c.key !== "E3");
    const r = row(month({ supervisions: [s] }));
    expect(r.grave).toBe(false);
  });
});

describe("computeRiskMonth — level thresholds", () => {
  it.each([
    [4, "none"],
    [5, "low"],
    [9, "low"],
    [10, "medium"],
    [19, "medium"],
    [20, "high"],
  ] as const)("total %i is %s", (points, level) => {
    const r = row(month({ incidents: [incident({ points })] }));
    expect(r.totalPoints).toBe(points);
    expect(r.autoLevel).toBe(level);
  });
});

describe("computeRiskMonth — Destacado", () => {
  it("two supervisions all at 5 → standout", () => {
    expect(row(month({ supervisions: [sup(), sup()] })).autoLevel).toBe("standout");
  });

  it("one supervision is not enough", () => {
    expect(row(month({ supervisions: [sup()] })).autoLevel).toBe("none");
  });

  it("any point rules it out", () => {
    const r = row(month({ supervisions: [sup(), sup()], incidents: [incident({ points: 1 })] }));
    expect(r.totalPoints).toBe(1);
    expect(r.autoLevel).toBe("none");
  });

  it("an average of exactly 4.85 is standout", () => {
    // 4 supervisions × 15 = 60 scores; 9 at 4 → sum 291.
    const fours = (n: number) => Object.fromEntries(KEYS.slice(0, n).map((k) => [k, 4]));
    const r = row(month({ supervisions: [sup({ scores: fours(9) }), sup(), sup(), sup()] }));
    expect(r.scoreSum).toBe(291);
    expect(r.scoreCount).toBe(60);
    expect(r.autoLevel).toBe("standout");
  });

  it("a sum of 290 (4.833…) is not", () => {
    const fours = (n: number) => Object.fromEntries(KEYS.slice(0, n).map((k) => [k, 4]));
    const r = row(month({ supervisions: [sup({ scores: fours(10) }), sup(), sup(), sup()] }));
    expect(r.scoreSum).toBe(290);
    expect(r.autoLevel).toBe("none");
  });

  it("GRAVE with perfect scores is high, never standout", () => {
    const r = row(month({ supervisions: [sup(), sup()], incidents: [incident({ grave: true })] }));
    expect(r.autoLevel).toBe("high");
  });

  it("a teacher with only incidents has no scores and is never standout", () => {
    const r = row(month({ incidents: [incident({ points: 0 })] }));
    expect(r.supervisionCount).toBe(0);
    expect(r.scoreCount).toBe(0);
    expect(r.autoLevel).toBe("none");
    expect(r.trend).toBe("insufficient");
  });
});

describe("computeRiskMonth — trend", () => {
  const days = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
  const series = (points: number[]) => points.map((p, i) => supWorth(p, { sessionDate: days[i] }));

  it("fewer than 4 supervisions is insufficient", () => {
    expect(row(month({ supervisions: series([4, 4, 0]) })).trend).toBe("insufficient");
  });

  it.each([
    [[4, 4, 0, 0], "improved"],
    [[0, 0, 2, 2], "worsened"],
    [[0, 0, 0, 0], "stable"],
    [[5, 5, 3, 3], "improved"], // b = 0.6a exactly
    [[3, 3, 5, 5], "stable"], // b = 5 < 1.67 × 3 = 5.01
    [[3, 3, 6, 6], "worsened"],
    [[4, 4, 0, 0, 0], "improved"], // h = 2 / 3
    [[0, 0, 1, 0, 0], "stable"], // b = 1/3 < 1
    [[0, 0, 1, 1, 1], "worsened"],
  ] as const)("%j → %s", (points, trend) => {
    expect(row(month({ supervisions: series([...points]) })).trend).toBe(trend);
  });

  it("orders by class day, then by creation, whatever the input order", () => {
    const sameDay = (p: number, second: number) =>
      supWorth(p, { sessionDate: "2026-11-02", createdAt: new Date(Date.UTC(2026, 10, 2, 12, 0, second)) });
    const ordered = [sameDay(4, 1), sameDay(4, 2), supWorth(0, { sessionDate: "2026-11-20" }), supWorth(0, { sessionDate: "2026-11-25" })];
    const shuffled = [ordered[3]!, ordered[1]!, ordered[2]!, ordered[0]!];
    expect(row(month({ supervisions: shuffled })).trend).toBe("improved");
    // Creation order breaks a tie on the class day.
    const tie = [
      supWorth(0, { sessionDate: "2026-11-02", createdAt: new Date(Date.UTC(2026, 10, 2, 12, 0, 9)) }),
      supWorth(0, { sessionDate: "2026-11-02", createdAt: new Date(Date.UTC(2026, 10, 2, 12, 0, 8)) }),
      supWorth(4, { sessionDate: "2026-11-02", createdAt: new Date(Date.UTC(2026, 10, 2, 12, 0, 1)) }),
      supWorth(4, { sessionDate: "2026-11-02", createdAt: new Date(Date.UTC(2026, 10, 2, 12, 0, 2)) }),
    ];
    expect(row(month({ supervisions: tie })).trend).toBe("improved");
  });
});

describe("computeRiskMonth — lower if improved", () => {
  const improvedAt = (extra: number, rules: RiskRules = DEFAULT_RISK_RULES, grave = false) =>
    row(
      month({
        rules,
        supervisions: [
          supWorth(4, { sessionDate: "2026-11-02" }),
          supWorth(4, { sessionDate: "2026-11-09" }),
          supWorth(0, { sessionDate: "2026-11-16" }),
          supWorth(0, { sessionDate: "2026-11-23" }),
        ],
        incidents: [incident({ points: extra, grave })],
      }),
    );

  it("improved at total 10 goes down to low", () => {
    const r = improvedAt(2);
    expect(r.trend).toBe("improved");
    expect(r.totalPoints).toBe(10);
    expect(r.autoLevel).toBe("low");
    expect(r.calcNote).toBe("lowered");
  });

  it("with the rule off it stays medium", () => {
    const r = improvedAt(2, { ...DEFAULT_RISK_RULES, lowerIfImproved: false });
    expect(r.autoLevel).toBe("medium");
    expect(r.calcNote).toBeNull();
  });

  it("improved at none stays none", () => {
    const r = row(
      month({
        supervisions: [
          supWorth(1, { sessionDate: "2026-11-02" }),
          supWorth(1, { sessionDate: "2026-11-09" }),
          supWorth(0, { sessionDate: "2026-11-16" }),
          supWorth(0, { sessionDate: "2026-11-23" }),
        ],
      }),
    );
    expect(r.trend).toBe("improved");
    expect(r.autoLevel).toBe("none");
    expect(r.calcNote).toBeNull();
  });

  it("GRAVE never goes down", () => {
    const r = improvedAt(2, DEFAULT_RISK_RULES, true);
    expect(r.autoLevel).toBe("high");
    expect(r.calcNote).toBe("grave");
  });
});

describe("computeRiskMonth — top failures", () => {
  it("keeps three, by count, form order on a tie, late last on a tie, late_minor not counted", () => {
    const r = row(
      month({
        supervisions: [
          sup({ scores: { E4: 3, B1: 2, A2: 3 }, arrival: "late_moderate" }),
          sup({ scores: { E4: 2, B1: 3, D1: 1 }, arrival: "late_major" }),
          sup({ scores: { E4: 1 }, arrival: "late_minor" }),
        ],
      }),
    );
    expect(r.topFailures).toEqual([
      { kind: "criterion", key: "E4", label: "Atención a dudas", count: 3 },
      { kind: "criterion", key: "B1", label: "Voz clara y audible", count: 2 },
      { kind: "late", count: 2 },
    ]);
  });

  it("is empty with nothing below the threshold", () => {
    expect(row(month({ supervisions: [sup({ scores: { A1: 4 }, arrival: "late_minor" })] })).topFailures).toEqual([]);
  });

  it("the form order breaks a tie between criteria", () => {
    const r = row(month({ supervisions: [sup({ scores: { D4: 3, A1: 3 }, arrival: "late_major" })] }));
    expect(r.topFailures).toEqual([
      { kind: "criterion", key: "A1", label: "Domina el tema", count: 1 },
      { kind: "criterion", key: "D4", label: "Publicación oportuna de notas", count: 1 },
      { kind: "late", count: 1 },
    ]);
  });
});

describe("computeRiskMonth — adjustment and order", () => {
  const adjustment = (overrides: Partial<RiskAdjustment> = {}): RiskAdjustment => ({
    teacherId: ANA,
    level: "medium",
    reason: "Conversamos con la docente.",
    createdAt: new Date("2026-12-01T15:00:00Z"),
    createdByName: "María",
    ...overrides,
  });

  it("the adjustment sets the final level", () => {
    const r = row(month({ supervisions: [sup()], adjustments: [adjustment()] }));
    expect(r.autoLevel).toBe("none");
    expect(r.adjustedLevel).toBe("medium");
    expect(r.adjustmentReason).toBe("Conversamos con la docente.");
    expect(r.finalLevel).toBe("medium");
  });

  it("an adjustment back to null returns to the automatic level", () => {
    const r = row(month({ supervisions: [sup()], adjustments: [adjustment({ level: null, reason: "Vuelve al cálculo." })] }));
    expect(r.adjustedLevel).toBeNull();
    expect(r.finalLevel).toBe("none");
  });

  it("an adjustment for a teacher without a row is ignored", () => {
    const rows = computeRiskMonth(month({ supervisions: [sup()], adjustments: [adjustment({ teacherId: CARLA })] }));
    expect(rows.map((r) => r.teacherId)).toEqual([ANA]);
  });

  it("only teachers with a supervision or an incident get a row", () => {
    const rows = computeRiskMonth(month({ supervisions: [sup()], incidents: [incident({ teacherId: BETO })] }));
    expect(rows.map((r) => r.teacherId).sort()).toEqual([ANA, BETO].sort());
  });

  it("sorts by final level, then total, then name", () => {
    const rows = computeRiskMonth(
      month({
        teachers: [
          { teacherId: ANA, teacherName: "Zoe" },
          { teacherId: BETO, teacherName: "Ana" },
          { teacherId: CARLA, teacherName: "Ábel" },
        ],
        incidents: [
          incident({ teacherId: ANA, points: 6 }),
          incident({ teacherId: BETO, points: 6 }),
          incident({ teacherId: CARLA, points: 7 }),
        ],
        adjustments: [adjustment({ teacherId: ANA, level: "high" })],
      }),
    );
    expect(rows.map((r) => r.teacherName)).toEqual(["Zoe", "Ábel", "Ana"]);
  });

  it("ranks levels high > medium > low > none > standout", () => {
    expect(["standout", "none", "low", "medium", "high"].map((l) => riskRank(l as never))).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("normalizeRiskRules", () => {
  it("accepts the defaults", () => {
    expect(normalizeRiskRules(DEFAULT_RISK_RULES, KEYS)).toEqual(DEFAULT_RISK_RULES);
  });

  it("trims the criterion key", () => {
    expect(normalizeRiskRules({ ...DEFAULT_RISK_RULES, respectCriterionKey: " E3 " }, KEYS).respectCriterionKey).toBe("E3");
  });

  it.each([
    [{ lowPoints: 10, mediumPoints: 10 }, "mediumPoints"],
    [{ highPoints: 10 }, "highPoints"],
    [{ standoutMinAverage: 501 }, "standoutMinAverage"],
    [{ scoreThreshold: 1.5 }, "scoreThreshold"],
    [{ trendWorsenedFactor: 99 }, "trendWorsenedFactor"],
    [{ respectCriterionKey: "Z9" }, "respectCriterionKey"],
    [{ respectCriterionKey: "  " }, "respectCriterionKey"],
  ] as [Partial<RiskRules>, string][])("refuses %j at %s", (overrides, path) => {
    expect(() => normalizeRiskRules({ ...DEFAULT_RISK_RULES, ...overrides }, KEYS)).toThrow(
      expect.objectContaining({ path, reason: "supervision.risk_rules_invalid" }),
    );
    expect(() => normalizeRiskRules({ ...DEFAULT_RISK_RULES, ...overrides }, KEYS)).toThrow(SupervisionRiskRulesInvalidError);
  });

  it("lists the changed fields", () => {
    expect(changedRiskRules(DEFAULT_RISK_RULES, { ...DEFAULT_RISK_RULES, lowPoints: 6, lowerIfImproved: false })).toEqual([
      "lowPoints",
      "lowerIfImproved",
    ]);
  });
});

describe("months", () => {
  it("previousMonth crosses the year", () => {
    expect(previousMonth("2026-01")).toBe("2025-12");
    expect(previousMonth("2026-12")).toBe("2026-11");
  });

  it("limaMonth reads the Lima calendar", () => {
    expect(limaMonth(new Date("2026-12-01T04:00:00Z"))).toBe("2026-11");
    expect(limaMonth(new Date("2026-12-01T05:00:00Z"))).toBe("2026-12");
  });
});
