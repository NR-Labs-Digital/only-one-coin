import {
  SupervisionMetricsAnalysisInvalidError,
  SupervisionMetricsSettingsInvalidError,
  changedMonthAnalysis,
  computeMetricsMonth,
  computeTrend,
  isInstitutional,
  monthTotals,
  monthsEnding,
  normalizeInstitutionalPercent,
  normalizeMonthAnalysis,
  toSupervisionLine,
  type MetricsActivityInput,
  type MetricsSupervisionInput,
  type SupervisionFormGroup,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";

/**
 * The monthly supervision metrics (OOC-175): totals, the criteria averages by
 * group across form versions, modules, supervisors, weak points with the
 * institutional problem compared in integers, strengths and the trend.
 */

const FORM_2027: SupervisionFormGroup[] = [
  {
    key: "A",
    label: "Dominio",
    criteria: [
      { key: "A1", label: "Domina el tema" },
      { key: "A2", label: "Contenido adecuado" },
    ],
  },
  { key: "E", label: "Comportamiento", criteria: [{ key: "E3", label: "Trato respetuoso" }] },
];
const OLD_FORM: SupervisionFormGroup[] = [
  {
    key: "A",
    label: "Dominio (antiguo)",
    criteria: [
      { key: "A1", label: "Domina el tema (antiguo)" },
      { key: "A9", label: "Criterio retirado" },
    ],
  },
  { key: "Z", label: "Grupo retirado", criteria: [{ key: "Z1", label: "Solo antes" }] },
];

const RULES = { scoreThreshold: 3, institutionalPercent: 10 };

let seq = 0;
function sup(overrides: Partial<MetricsSupervisionInput> = {}): MetricsSupervisionInput {
  seq += 1;
  return {
    id: `s${seq}`,
    teacherId: "t-ana",
    teacherName: "Ana",
    supervisorUserId: "u-rosa",
    supervisorName: "Rosa",
    module: 1,
    fullCourse: false,
    sessionDate: "2026-11-10",
    positiveNotes: null,
    improvementNotes: null,
    formId: "f-2027",
    formCreatedAt: new Date("2026-11-01T00:00:00Z"),
    formGroups: FORM_2027,
    scores: { A1: 4, A2: 4, E3: 4 },
    ...overrides,
  };
}

const old = (overrides: Partial<MetricsSupervisionInput> = {}) =>
  sup({ formId: "f-old", formCreatedAt: new Date("2025-01-01T00:00:00Z"), formGroups: OLD_FORM, scores: { A1: 3, A9: 2, Z1: 5 }, ...overrides });

describe("monthTotals", () => {
  it("counts supervisions, distinct teachers and every rating", () => {
    const totals = monthTotals([sup(), sup({ scores: { A1: 5, A2: 3, E3: 2 } }), sup({ teacherId: "t-beto" })]);
    expect(totals).toEqual({ supervisions: 3, teachers: 2, scoreSum: 12 + 10 + 12, scoreCount: 9 });
  });

  it("is all zero for an empty month", () => {
    expect(monthTotals([])).toEqual({ supervisions: 0, teachers: 0, scoreSum: 0, scoreCount: 0 });
  });
});

describe("computeMetricsMonth", () => {
  it("returns nothing for an empty month", () => {
    expect(computeMetricsMonth([], RULES)).toEqual({
      totals: { supervisions: 0, teachers: 0, scoreSum: 0, scoreCount: 0 },
      groups: [],
      modules: [],
      supervisors: [],
      weaknesses: [],
      strengths: [],
    });
  });

  it("sums each criterion inside its group", () => {
    const { groups } = computeMetricsMonth([sup({ scores: { A1: 5, A2: 3, E3: 4 } }), sup({ scores: { A1: 4, A2: 2, E3: 5 } })], RULES);
    expect(groups).toEqual([
      {
        key: "A",
        label: "Dominio",
        criteria: [
          { key: "A1", label: "Domina el tema", scoreSum: 9, scoreCount: 2 },
          { key: "A2", label: "Contenido adecuado", scoreSum: 5, scoreCount: 2 },
        ],
      },
      { key: "E", label: "Comportamiento", criteria: [{ key: "E3", label: "Trato respetuoso", scoreSum: 9, scoreCount: 2 }] },
    ]);
  });

  it("takes labels and order from the newest version, an older-only criterion at the end of its group", () => {
    // The old one comes first in the input: the order still follows the newest version.
    const { groups } = computeMetricsMonth([old(), sup({ scores: { A1: 5, A2: 5, E3: 5 } })], RULES);
    expect(groups.map((g) => [g.key, g.label, g.criteria.map((c) => [c.key, c.label, c.scoreSum, c.scoreCount])])).toEqual([
      [
        "A",
        "Dominio",
        [
          ["A1", "Domina el tema", 8, 2],
          ["A2", "Contenido adecuado", 5, 1],
          ["A9", "Criterio retirado", 2, 1],
        ],
      ],
      ["E", "Comportamiento", [["E3", "Trato respetuoso", 5, 1]]],
      ["Z", "Grupo retirado", [["Z1", "Solo antes", 5, 1]]],
    ]);
  });

  it("counts by module, the full course and no module last", () => {
    const { modules } = computeMetricsMonth(
      [
        sup({ module: null, fullCourse: false }),
        sup({ module: 2 }),
        sup({ module: null, fullCourse: true }),
        sup({ module: 1 }),
        sup({ module: 2 }),
      ],
      RULES,
    );
    expect(modules).toEqual([
      { module: 1, fullCourse: false, count: 1 },
      { module: 2, fullCourse: false, count: 2 },
      { module: null, fullCourse: true, count: 1 },
      { module: null, fullCourse: false, count: 1 },
    ]);
  });

  it("counts per supervisor with written feedback (more than 3 characters, as the report counts)", () => {
    const { supervisors } = computeMetricsMonth(
      [
        sup({ positiveNotes: "Buena clase." }),
        sup({ improvementNotes: "  ok  " }),
        sup({ supervisorUserId: "u-ana", supervisorName: "Ana María", improvementNotes: "Mejorar la voz" }),
        sup({ supervisorUserId: "u-zoe", supervisorName: "Zoe" }),
        sup({ supervisorUserId: "u-ana", supervisorName: "Ana María" }),
        sup({ supervisorUserId: "u-gone", supervisorName: null }),
      ],
      RULES,
    );
    expect(supervisors).toEqual([
      { userId: "u-ana", name: "Ana María", total: 2, withFeedback: 1 },
      { userId: "u-rosa", name: "Rosa", total: 2, withFeedback: 1 },
      { userId: "u-gone", name: null, total: 1, withFeedback: 0 },
      { userId: "u-zoe", name: "Zoe", total: 1, withFeedback: 0 },
    ]);
  });

  it("lists weak points at or below the threshold, by teachers, supervisions, then form order", () => {
    const { weaknesses } = computeMetricsMonth(
      [
        sup({ teacherId: "t1", scores: { A1: 3, A2: 4, E3: 2 } }),
        sup({ teacherId: "t1", scores: { A1: 1, A2: 4, E3: 4 } }),
        sup({ teacherId: "t2", scores: { A1: 4, A2: 4, E3: 3 } }),
        sup({ teacherId: "t3", scores: { A1: 4, A2: 2, E3: 5 } }),
      ],
      RULES,
    );
    expect(weaknesses.map((w) => [w.key, w.groupKey, w.groupLabel, w.supervisions, w.teachers])).toEqual([
      ["E3", "E", "Comportamiento", 2, 2],
      ["A1", "A", "Dominio", 2, 1],
      ["A2", "A", "Dominio", 1, 1],
    ]);
  });

  it("reads the threshold from the rules", () => {
    const month = [sup({ scores: { A1: 4, A2: 5, E3: 5 } })];
    expect(computeMetricsMonth(month, RULES).weaknesses).toEqual([]);
    expect(computeMetricsMonth(month, { ...RULES, scoreThreshold: 4 }).weaknesses.map((w) => w.key)).toEqual(["A1"]);
  });

  it("marks institutional at exactly the percentage: 1 of 10 is, 1 of 11 is not", () => {
    const month = (n: number) =>
      Array.from({ length: n }, (_, i) => sup({ teacherId: `t${i}`, scores: { A1: i === 0 ? 2 : 5, A2: 5, E3: 5 } }));
    expect(computeMetricsMonth(month(10), RULES).weaknesses[0]).toMatchObject({ key: "A1", teachers: 1, institutional: true });
    expect(computeMetricsMonth(month(11), RULES).weaknesses[0]).toMatchObject({ key: "A1", teachers: 1, institutional: false });
    expect(computeMetricsMonth(month(11), { ...RULES, institutionalPercent: 9 }).weaknesses[0]!.institutional).toBe(true);
  });

  it("lists as strengths the teachers rated 5 on everything in every supervision, by name", () => {
    const all5 = { A1: 5, A2: 5, E3: 5 };
    const { strengths } = computeMetricsMonth(
      [
        sup({ teacherId: "t-zoe", teacherName: "Zoe", scores: all5 }),
        sup({ teacherId: "t-ana", teacherName: "Ángela", scores: all5 }),
        sup({ teacherId: "t-ana", teacherName: "Ángela", scores: all5 }),
        sup({ teacherId: "t-beto", teacherName: "Beto", scores: all5 }),
        sup({ teacherId: "t-beto", teacherName: "Beto", scores: { A1: 5, A2: 4, E3: 5 } }),
      ],
      RULES,
    );
    expect(strengths).toEqual([
      { teacherId: "t-ana", teacherName: "Ángela", supervisions: 2 },
      { teacherId: "t-zoe", teacherName: "Zoe", supervisions: 1 },
    ]);
  });
});

describe("isInstitutional", () => {
  it("never with nobody supervised", () => {
    expect(isInstitutional(0, 0, 10)).toBe(false);
  });
  it.each([
    [1, 10, 10, true],
    [1, 11, 10, false],
    [3, 3, 100, true],
    [2, 3, 100, false],
    [1, 100, 1, true],
  ])("%i of %i at %i%% → %s", (teachers, supervised, percent, expected) => {
    expect(isInstitutional(teachers, supervised, percent)).toBe(expected);
  });
});

describe("monthsEnding", () => {
  it("gives the 12 months that end at the month, across the year", () => {
    expect(monthsEnding("2026-03")).toEqual([
      "2025-04",
      "2025-05",
      "2025-06",
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
  });
});

describe("computeTrend", () => {
  const act = (supervisorUserId: string, sessionDate: string, positiveNotes: string | null = null): MetricsActivityInput => ({
    supervisorUserId,
    supervisorName: supervisorUserId === "u-rosa" ? "Rosa" : "Ana",
    sessionDate,
    positiveNotes,
    improvementNotes: null,
  });

  it("counts per supervisor and month, ignores days outside, orders by the window's total", () => {
    const months = ["2026-10", "2026-11"];
    expect(
      computeTrend(
        [
          act("u-rosa", "2026-10-03"),
          act("u-ana", "2026-11-01", "Muy bien."),
          act("u-ana", "2026-11-30"),
          act("u-ana", "2026-10-15", "Ok"),
          act("u-rosa", "2026-09-30"),
          act("u-rosa", "2026-12-01"),
        ],
        months,
      ),
    ).toEqual([
      { userId: "u-ana", name: "Ana", totals: [1, 2], withFeedback: [0, 1] },
      { userId: "u-rosa", name: "Rosa", totals: [1, 0], withFeedback: [0, 0] },
    ]);
  });
});

describe("toSupervisionLine", () => {
  it("drops the texts and keeps whether there is written feedback", () => {
    const line = toSupervisionLine({
      id: "s1",
      sessionDate: "2026-11-10",
      teacherName: "Ana",
      module: 1,
      fullCourse: false,
      slots: [],
      positiveNotes: "Buena clase.",
      improvementNotes: null,
    });
    expect(line).toEqual({ id: "s1", sessionDate: "2026-11-10", teacherName: "Ana", module: 1, fullCourse: false, slots: [], hasFeedback: true });
  });
});

describe("the month's analysis", () => {
  const EMPTY = { mainMessage: null, conclusions: null, problems: null, actions: null, decisions: null };

  it("trims, turns blank into null and keeps the text", () => {
    expect(normalizeMonthAnalysis({ ...EMPTY, mainMessage: "  Mes estable.  ", conclusions: "   ", problems: "" })).toEqual({
      ...EMPTY,
      mainMessage: "Mes estable.",
    });
  });

  it("refuses a text over 5000 characters after trimming, naming the field", () => {
    expect(normalizeMonthAnalysis({ ...EMPTY, actions: ` ${"x".repeat(5000)} ` }).actions).toHaveLength(5000);
    try {
      normalizeMonthAnalysis({ ...EMPTY, decisions: "x".repeat(5001) });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(SupervisionMetricsAnalysisInvalidError);
      expect(error).toMatchObject({ reason: "supervision.metrics_analysis_invalid", path: "decisions" });
    }
  });

  it("names only the fields that changed", () => {
    expect(changedMonthAnalysis(EMPTY, { ...EMPTY, problems: "Conexión." })).toEqual(["problems"]);
    expect(changedMonthAnalysis({ ...EMPTY, problems: "a" }, { ...EMPTY, problems: "a" })).toEqual([]);
  });
});

describe("normalizeInstitutionalPercent", () => {
  it.each([1, 10, 100])("accepts %i", (value) => {
    expect(normalizeInstitutionalPercent(value)).toBe(value);
  });
  it.each([0, 101, 10.5, Number.NaN, "10"])("refuses %s with the path", (value) => {
    expect(() => normalizeInstitutionalPercent(value)).toThrow(SupervisionMetricsSettingsInvalidError);
  });
});
