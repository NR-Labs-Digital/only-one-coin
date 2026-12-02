import { parseSupervisionNotes } from "@ooc/domain";
import { describe, expect, it } from "vitest";

describe("parseSupervisionNotes (OOC-174)", () => {
  it("strips emojis, fancy bold and WhatsApp asterisks", () => {
    const r = parseSupervisionNotes("✨ *Puntualidad:* ingresó a tiempo 👏\n𝗘𝘅𝗽𝗹𝗶𝗰𝗮𝗰𝗶𝗼𝗻𝗲𝘀: claras y pausadas", null);
    expect(r.positives).toEqual([
      { topic: "Puntualidad", text: "Ingresó a tiempo" },
      { topic: "Explicaciones", text: "Claras y pausadas" },
    ]);
  });

  it("drops greetings, signatures and confirmation requests", () => {
    const r = parseSupervisionNotes(
      "¡Hola Ana!\nBuen manejo del grupo durante toda la sesión de hoy.\nAtte.\nEquipo de Supervisión\nPor favor, confirma la recepción",
      null,
    );
    expect(r.positives).toEqual([{ topic: null, text: "Buen manejo del grupo durante toda la sesión de hoy." }]);
    expect(r.closing).toBeNull();
  });

  it("moves points after a title of the other section", () => {
    const r = parseSupervisionNotes("- Cámara encendida: siempre\nAspectos a reforzar:\n- Instrucciones: más cortas", null);
    expect(r.positives).toEqual([{ topic: "Cámara encendida", text: "Siempre" }]);
    expect(r.improvements).toEqual([{ topic: "Instrucciones", text: "Más cortas" }]);
  });

  it("treats 'Sugerencias' and 'a considerar' titles as improvements", () => {
    const r = parseSupervisionNotes(null, "A considerar:\n- Pausas: más largas\nSugerencias: usar el chat");
    expect(r.positives).toEqual([]);
    expect(r.improvements).toEqual([
      { topic: "Pausas", text: "Más largas" },
      { topic: null, text: "Usar el chat" },
    ]);
  });

  it("a positives title inside the improvements box sends points to positives", () => {
    const r = parseSupervisionNotes(null, "Fortalezas:\n- Voz: clara\nAspectos a mejorar:\n- Ritmo: más lento");
    expect(r.positives).toEqual([{ topic: "Voz", text: "Clara" }]);
    expect(r.improvements).toEqual([{ topic: "Ritmo", text: "Más lento" }]);
  });

  it("joins a short loose topic line with the long line after it", () => {
    const r = parseSupervisionNotes(null, "Manejo del tiempo\nLa actividad final quedó sin cerrar por falta de tiempo en la clase.");
    expect(r.improvements).toEqual([
      { topic: "Manejo del tiempo", text: "La actividad final quedó sin cerrar por falta de tiempo en la clase." },
    ]);
  });

  it("sends trailing loose sentences to closing", () => {
    const r = parseSupervisionNotes("- Tono de voz: claro\n- Dinamismo: alto\n¡Sigue así!", null);
    expect(r.positives).toHaveLength(2);
    expect(r.closing).toBe("¡Sigue así!");
  });

  it("returns no points for a greeting-only box", () => {
    expect(parseSupervisionNotes("Hola, buenas tardes", "Saludos")).toEqual({ positives: [], improvements: [], closing: null });
  });

  it("keeps a plain paragraph without titles in its box", () => {
    const r = parseSupervisionNotes(null, "Debe subir la grabación al Classroom el mismo día.");
    expect(r.improvements).toEqual([{ topic: null, text: "Debe subir la grabación al Classroom el mismo día." }]);
  });

  it("keeps the feedback after a greeting opening on the same line", () => {
    const r = parseSupervisionNotes(
      "Gracias por tu energía, los alumnos participaron mucho.",
      "Hola Ana, te recomiendo usar más ejemplos.",
    );
    expect(r.positives).toEqual([{ topic: null, text: "Los alumnos participaron mucho." }]);
    expect(r.improvements).toEqual([{ topic: null, text: "Te recomiendo usar más ejemplos." }]);
  });

  it("still drops a greeting-only line, even with a second greeting after the comma", () => {
    const r = parseSupervisionNotes("Hola Ana, buenas noches.\nHemos supervisado tu clase del 18 de noviembre.", null);
    expect(r.positives).toEqual([]);
  });
});
