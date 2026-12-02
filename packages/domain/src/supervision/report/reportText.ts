/**
 * Cleans what a supervisor wrote and splits it into points for the monthly
 * teacher report (OOC-174). A port of the client's Apps Script "Reportes de
 * supervisión a docentes · versión 2" (`rpLimpiarTexto_`, `rpAnalizar_`,
 * `rpPunto_`, `rpUnirTemaSuelto_`): the same fixed rules, a heuristic with
 * no guarantee — the level the client already uses. Nothing is rephrased.
 *
 * One difference: the script read a single OBSERVACIONES box and found the
 * sections by their titles. Here each box already knows its section, so it
 * starts there; a title inside a box still moves what follows it.
 */

export interface ReportPoint {
  /** What comes before ":" when short ("Puntualidad"), or null. */
  topic: string | null;
  text: string;
}

export interface ParsedNotes {
  positives: ReportPoint[];
  improvements: ReportPoint[];
  /** Loose closing sentences ("¡Sigue así!"), printed in italics under the card. */
  closing: string | null;
}

type Section = "pos" | "mej";

interface RawPoint {
  topic: string;
  text: string;
  bullet: boolean;
}

// The script's patterns, verbatim (on text already through normalizeForMatch).
const POS_TITLE =
  /^(?:(?:aspectos?|puntos?|elementos?)\s+)?(?:positivos?|fuertes?|destacad[oa]s?|a destacar)(?:\s+(?:observad[oa]s?|de la (?:clase|sesion)))?$|^(?:fortalezas|logros|lo positivo)$/;
const IMPROVE_TITLE =
  /^(?:(?:aspectos?|puntos?|areas?|oportunidad(?:es)?)\s+)?(?:(?:a|por|para|de)\s+)?(?:mejorar|reforzar|considerar|trabajar|mejora|fortalecer)(?:\s+(?:o|y)\s+(?:a\s+)?(?:mejorar|reforzar|fortalecer))?$|^(?:sugerencias?|recomendaciones?)$/;
const DISCARD =
  /^(?:feedback\s*[–-]\s*[a-zñ .]{2,60}$|atte\b|atentamente|keep up the (?:great|good) work|por favor,? confirma|saludos|equipo de supervision|great job|excellent work)/;
const GREETING =
  /^(?:¡?hola\b|gracias por tu|muchas gracias por|estimad[oa@]|buen[oa]s (?:dias|tardes|noches)|hemos supervisado|a continuacion)/;
const CONFIRM_RECEIPT = /confirm\w* (?:la )?recepcion|confirmar que has recibido/;
const BULLET = /^(?:[•·▪◦‣●○■□➢➤►✓✔→\-–—*+]+|\d{1,2}[.)](?!\d))\s*/;
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}︎️​-‍⁠⃣]/gu;

/** Lowercase, no accents, no quotes or WhatsApp marks, trimmed of punctuation (the script's `rpNorm_`). */
export function normalizeForMatch(text: string | null | undefined): string {
  return String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[“”"«»*_]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s:;.,¡!\-–—]+|[\s:;.,¡!\-–—]+$/g, "")
    .trim();
}

function cleanText(text: string): string {
  return text.normalize("NFKC").replace(EMOJI, "").replace(/\r/g, "");
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function titleOf(normalized: string): Section | null {
  if (normalized.length > 60) return null;
  if (POS_TITLE.test(normalized)) return "pos";
  if (IMPROVE_TITLE.test(normalized)) return "mej";
  return null;
}

function pointOf(line: string, bullet: boolean): RawPoint {
  const m = line.match(/^([^:]{2,60}?)\s*:\s*(.+)$/);
  if (m && m[1]!.split(" ").length <= 7 && !/\d$/.test(m[1]!) && !/^(?:https?|www)/i.test(m[1]!)) {
    return { topic: m[1]!.trim(), text: capitalize(m[2]!.trim()), bullet };
  }
  return { topic: "", text: capitalize(line), bullet };
}

/** "Puntualidad" (short line) + "Ingresó a tiempo…" (next line) → one point. */
function joinLooseTopics(list: RawPoint[]): RawPoint[] {
  const out: RawPoint[] = [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i]!;
    const next = list[i + 1];
    if (
      !p.topic &&
      next &&
      !next.topic &&
      p.text.split(" ").length <= 6 &&
      !/[.!?]$/.test(p.text) &&
      next.text.split(" ").length > 6
    ) {
      out.push({ topic: p.text, text: next.text, bullet: p.bullet || next.bullet });
      i++;
    } else out.push(p);
  }
  return out;
}

/**
 * A line that opens with a greeting ("Hola Ana, …", "Gracias por tu energía,
 * …"): the text after the greeting's first clause, or null when nothing but
 * greetings is left. The script dropped the whole line, which in a box without
 * titles took real feedback with it.
 */
function afterGreeting(line: string): string | null {
  let rest = line;
  while (GREETING.test(normalizeForMatch(rest))) {
    const cut = rest.search(/[,.!:;]\s/);
    if (cut < 0) return null;
    rest = rest.slice(cut + 1).trim();
  }
  return rest.split(/\s+/).length >= 3 ? rest : rest === line ? rest : null;
}

function readBox(text: string | null, initial: Section, out: Record<Section, RawPoint[]>): void {
  if (!text) return;
  let section = initial;
  let sawTitle = false;
  for (const raw of cleanText(text).split("\n")) {
    let line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    const bullet = line.match(BULLET);
    if (bullet) line = line.slice(bullet[0].length);
    line = line
      .replace(/\*/g, "")
      .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,:;])/g, "$1$2")
      .trim();
    if (!line) continue;
    const normalized = normalizeForMatch(line);
    if (!normalized || DISCARD.test(normalized)) continue;

    let title = titleOf(normalized);
    let rest = "";
    if (!title && line.indexOf(":") > 0) {
      const colon = line.indexOf(":");
      title = titleOf(normalizeForMatch(line.slice(0, colon)));
      if (title) rest = line.slice(colon + 1).trim();
    }
    if (title) {
      section = title;
      sawTitle = true;
      // Unlike the script (which left it shapeless and could push it into the
      // closing), the text on a title's line is a point of that section.
      if (rest) out[section].push(pointOf(rest, true));
      continue;
    }
    // Before any title, a greeting is the letter's opening, not feedback —
    // but only the greeting goes: what follows it on the line stays.
    if (!sawTitle) {
      const after = afterGreeting(line);
      if (after === null) continue;
      line = after;
    }
    const point = pointOf(line, !!bullet);
    if (CONFIRM_RECEIPT.test(normalizeForMatch(point.text))) continue;
    out[section].push(point);
  }
}

/** The two boxes of a supervision (OOC-168) as report points. */
export function parseSupervisionNotes(positiveNotes: string | null, improvementNotes: string | null): ParsedNotes {
  const out: Record<Section, RawPoint[]> = { pos: [], mej: [] };
  readBox(positiveNotes, "pos", out);
  readBox(improvementNotes, "mej", out);

  const closing: string[] = [];
  for (const key of ["pos", "mej"] as const) {
    out[key] = joinLooseTopics(out[key]);
    // Loose sentences at the end of a list with shape ("¡Sigue así!") are the closing.
    if (out[key].some((p) => p.topic || p.bullet)) {
      while (out[key].length > 1) {
        const last = out[key][out[key].length - 1]!;
        if (last.topic || last.bullet) break;
        closing.unshift(last.text);
        out[key].pop();
      }
    }
  }
  const kept = closing.filter((c) => !GREETING.test(normalizeForMatch(c)));
  const toPoint = (p: RawPoint): ReportPoint => ({ topic: p.topic || null, text: p.text });
  return {
    positives: out.pos.map(toPoint),
    improvements: out.mej.map(toPoint),
    closing: kept.length ? kept.join(" ") : null,
  };
}
