import {
  SupervisionReportDataSchema,
  SupervisionReportTopicFieldInvalidError,
  buildSupervisionReport,
  keywordMatches,
  moduleLabelOf,
  normalizeForMatch,
  normalizeReportTopicFields,
  qualifySupervisions,
  reportInputKey,
  scheduleForDay,
  topTopics,
  topicOf,
  type ReportTopic,
  type SupervisionRecord,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";

const topics: ReportTopic[] = [
  { id: "1", name: "Puntualidad", keywords: ["puntual*", "on time", "tarde"], position: 1 },
  { id: "2", name: "Comunicación por correo", keywords: ["e-mail*", "correo*"], position: 2 },
  { id: "3", name: "Evaluaciones y notas", keywords: ["nota", "notas", "exam"], position: 3 },
];

const labels = { module: (n: number) => `Módulo ${n}`, fullCourse: "Curso completo" };

function record(overrides: Partial<SupervisionRecord>): SupervisionRecord {
  return {
    id: "s1",
    formId: "f",
    formVersion: "2027",
    formGroups: [],
    supervisorUserId: "u-rosa",
    supervisorName: "Rosa Supervisora",
    classGroupModuleId: "m1",
    classGroupId: "g1",
    classGroupCode: "A-00001",
    courseName: "Inglés Básico",
    teacherId: "t1",
    teacherName: "Ana Docente",
    module: 1,
    fullCourse: false,
    slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
    createdAt: new Date("2026-11-03T12:00:00Z"),
    updatedAt: new Date("2026-11-03T12:00:00Z"),
    sessionDate: "2026-11-02",
    sessionNumber: 3,
    studentsConnected: 10,
    classroomCount: 1,
    deviceIssues: [],
    arrival: "on_time",
    requiresFollowUp: false,
    positiveNotes: "- Puntualidad: ingresó a tiempo",
    improvementNotes: "- Notas: subirlas el mismo día",
    scores: { A1: 5 },
    ...overrides,
  } as SupervisionRecord;
}

describe("report topics (OOC-174)", () => {
  it("prefix keyword matches word starts only", () => {
    expect(keywordMatches(normalizeForMatch("Muy puntual"), "puntual*")).toBe(true);
    expect(keywordMatches(normalizeForMatch("impuntual"), "puntual*")).toBe(false);
  });

  it("plain keyword matches whole words and phrases", () => {
    expect(keywordMatches(normalizeForMatch("Llegó tarde"), "tarde")).toBe(true);
    expect(keywordMatches(normalizeForMatch("tardes"), "tarde")).toBe(false);
    expect(keywordMatches(normalizeForMatch("Started on time"), "on time")).toBe(true);
    expect(keywordMatches(normalizeForMatch("Notable mejora"), "nota")).toBe(false);
    expect(keywordMatches(normalizeForMatch("Envió el e-mail"), "e-mail*")).toBe(true);
  });

  it("topicOf prefers the written topic, then the short topic itself, then the text", () => {
    expect(topicOf({ topic: "Puntualidad", text: "x" }, topics)).toBe("Puntualidad");
    expect(topicOf({ topic: "MANEJO DE GRUPO", text: "x" }, topics)).toBe("Manejo de grupo");
    expect(topicOf({ topic: null, text: "Subió las notas tarde al aula" }, topics)).toBe("Puntualidad");
    expect(topicOf({ topic: null, text: "Nada que ver" }, topics)).toBeNull();
  });

  it("topTopics counts a supervision once per topic and breaks ties by first appearance", () => {
    const a = [
      { topic: "Puntualidad", text: "a" },
      { topic: null, text: "llegó tarde" },
    ];
    const b = [{ topic: null, text: "revisar las notas" }];
    const c = [{ topic: null, text: "notas pendientes" }];
    expect(topTopics([a, b, c], topics, 4)).toEqual(["Evaluaciones y notas", "Puntualidad"]);
    expect(topTopics([a, b, c], topics, 1)).toEqual(["Evaluaciones y notas"]);
  });

  it("normalizeReportTopicFields trims, dedupes and validates", () => {
    expect(normalizeReportTopicFields({ name: "  Tono  de voz ", keywords: [" voz ", "", "Voz", "tono*"], position: 5 })).toEqual({
      name: "Tono de voz",
      keywords: ["voz", "tono*"],
      position: 5,
    });
    expect(() => normalizeReportTopicFields({ name: "X", keywords: ["pun*tual"], position: 1 })).toThrow(
      SupervisionReportTopicFieldInvalidError,
    );
    expect(() => normalizeReportTopicFields({ name: "X", keywords: [], position: 1 })).toThrow(SupervisionReportTopicFieldInvalidError);
    expect(() => normalizeReportTopicFields({ name: "X", keywords: ["***"], position: 1 })).toThrow(SupervisionReportTopicFieldInvalidError);
    expect(() => normalizeReportTopicFields({ name: "", keywords: ["a"], position: 1 })).toThrow(SupervisionReportTopicFieldInvalidError);
  });
});

describe("frozen report (OOC-174)", () => {
  it("drops supervisions with no points after cleaning and orders by class day", () => {
    const q = qualifySupervisions([
      record({ id: "late", sessionDate: "2026-11-20" }),
      record({ id: "hello", positiveNotes: "Hola, buenas tardes", improvementNotes: "Saludos cordiales" }),
      record({ id: "none", positiveNotes: null, improvementNotes: "ok" }),
      record({ id: "early", sessionDate: "2026-11-02" }),
    ]);
    expect(q.map((s) => s.record.id)).toEqual(["early", "late"]);
  });

  it("builds module labels", () => {
    expect(moduleLabelOf({ courseName: "Inglés Básico", module: 3, fullCourse: false }, labels)).toBe("Inglés Básico · Módulo 3");
    expect(moduleLabelOf({ courseName: "Francés", module: null, fullCourse: true }, labels)).toBe("Francés · Curso completo");
    expect(moduleLabelOf({ courseName: "Francés", module: null, fullCourse: false }, labels)).toBe("Francés");
  });

  it("schedule is the slot of the class weekday, else the first slot", () => {
    const slots = [
      { weekday: "mon", startTime: "19:00", endTime: "20:30" },
      { weekday: "wed", startTime: "08:00", endTime: "09:30" },
    ] as const;
    expect(scheduleForDay([...slots], "2026-11-04")).toBe("08:00 – 09:30");
    expect(scheduleForDay([...slots], "2026-11-06")).toBe("19:00 – 20:30");
    expect(scheduleForDay([], "2026-11-06")).toBe("");
  });

  it("reportInputKey changes when a supervision is corrected, added or removed", () => {
    const one = qualifySupervisions([record({ id: "a" })]);
    const corrected = qualifySupervisions([record({ id: "a", updatedAt: new Date("2026-11-05T00:00:00Z") })]);
    const two = qualifySupervisions([record({ id: "a" }), record({ id: "b" })]);
    expect(reportInputKey(one)).not.toBe(reportInputKey(corrected));
    expect(reportInputKey(one)).not.toBe(reportInputKey(two));
    expect(reportInputKey(two)).toBe(reportInputKey(qualifySupervisions([record({ id: "b" }), record({ id: "a" })])));
  });

  it("builds the frozen data with distinct modules and the summary, without supervisor or scores", () => {
    const data = buildSupervisionReport({
      teacherName: "Ana Docente",
      teacherFirstName: "Ana",
      month: "2026-11",
      qualified: qualifySupervisions([
        record({ id: "a" }),
        record({ id: "b", sessionDate: "2026-11-09" }),
        record({ id: "c", courseName: "Francés", sessionDate: "2026-11-10" }),
      ]),
      topics,
      labels,
    });
    expect(data.modules).toEqual(["Inglés Básico · Módulo 1", "Francés · Módulo 1"]);
    expect(data.cards).toHaveLength(3);
    expect(data.cards[0]).toEqual({
      moduleLabel: "Inglés Básico · Módulo 1",
      schedule: "19:00 – 20:30",
      sessionNumber: 3,
      sessionDate: "2026-11-02",
      positives: [{ topic: "Puntualidad", text: "Ingresó a tiempo" }],
      improvements: [{ topic: "Notas", text: "Subirlas el mismo día" }],
      closing: null,
    });
    expect(data.summary).toEqual({ strengths: ["Puntualidad"], workOn: ["Evaluaciones y notas"] });
    expect(JSON.stringify(data)).not.toContain("Rosa");
    expect(JSON.stringify(data)).not.toMatch(/score/i);
    expect(SupervisionReportDataSchema.parse(data)).toEqual(data);
    expect(() => SupervisionReportDataSchema.parse({ ...data, supervisorName: "Rosa" })).toThrow();
  });
});
