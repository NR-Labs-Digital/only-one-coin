import type { SupervisionReportData } from "@ooc/domain";
import { describe, expect, it } from "vitest";
import { monthLabel, supervisionReportFileName, supervisionReportHtml } from "./supervisionReportHtml.js";

const data: SupervisionReportData = {
  teacherName: "Ana Docente",
  teacherFirstName: "Ana",
  month: "2026-11",
  modules: ["Inglés Básico · Módulo 1"],
  cards: [
    {
      moduleLabel: "Inglés Básico · Módulo 1",
      schedule: "19:00 – 20:30",
      sessionNumber: 3,
      sessionDate: "2026-11-02",
      positives: [{ topic: "Puntualidad", text: "Ingresó a tiempo" }],
      improvements: [],
      closing: "¡Sigue así!",
    },
  ],
  summary: { strengths: ["Puntualidad"], workOn: [] },
};

describe("supervisionReportHtml (OOC-174)", () => {
  it("prints the teacher, the month, the strip and the card", () => {
    const html = supervisionReportHtml(data);
    expect(html).toContain("Ana Docente");
    expect(html).toContain("Noviembre 2026");
    expect(html).toContain("CLASES SUPERVISADAS");
    expect(html).toContain("SUPERVISIÓN 1");
    expect(html).toContain("Inglés Básico · Módulo 1   ·   19:00 – 20:30   ·   Sesión 3   ·   02/11/2026");
    expect(html).toContain("Hola, Ana:");
    expect(html).toContain("<strong>Puntualidad:</strong> Ingresó a tiempo");
    expect(html).toContain("¡Sigue así!");
  });

  it("escapes what the supervisor and the board wrote", () => {
    const html = supervisionReportHtml({
      ...data,
      teacherName: `Ana <script>&"`,
      cards: [{ ...data.cards[0]!, positives: [{ topic: "<b>", text: `</div><img src=x onerror=alert(1)>` }] }],
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&#60;/div&#62;&#60;img src=x");
    expect(html).toContain("&#60;script&#62;&#38;&#34;");
  });

  it("never points at the network", () => {
    expect(supervisionReportHtml(data)).not.toMatch(/https?:\/\//);
  });

  it("hides an empty block and prints the script's empty-column sentence", () => {
    const html = supervisionReportHtml(data);
    expect(html).not.toContain("Aspectos a mejorar");
    expect(html).toContain("Este mes no se registraron aspectos a mejorar. ¡Sigue así!");
  });

  it("names the month as the script did, with SETIEMBRE", () => {
    expect(monthLabel("2026-09")).toBe("Setiembre 2026");
    expect(monthLabel("2026-01")).toBe("Enero 2026");
  });

  it("builds an ASCII file name", () => {
    expect(supervisionReportFileName({ ...data, teacherName: "José Ñúñez" })).toBe("reporte-supervision-jose-nunez-2026-11.pdf");
  });
});
