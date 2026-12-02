import { SupervisionReportTopicFieldInvalidError } from "../errors.js";
import { normalizeForMatch, type ReportPoint } from "./reportText.js";

/**
 * The fixed list of themes of the report's "En resumen" (OOC-174), edited in
 * Configuración. The client's script held them as regular expressions
 * (`RP_TEMAS`); here a keyword is a word or a short phrase — the team does
 * not edit regex, and a typed regex is a door to ReDoS.
 *
 * A keyword ending in `*` matches the start of a word (`puntual*` →
 * "puntualidad"); without it, the whole word or phrase (`tarde`, `on time`).
 */

export interface ReportTopic {
  id: string;
  name: string;
  keywords: string[];
  position: number;
}

export interface ReportTopicFields {
  name: string;
  keywords: string[];
  position: number;
}

export const MAX_REPORT_TOPIC_NAME_LENGTH = 200;
export const MAX_REPORT_TOPIC_KEYWORDS = 50;
export const MAX_REPORT_TOPIC_KEYWORD_LENGTH = 60;
export const MAX_REPORT_TOPIC_POSITION = 1000;

/** How many themes each column of the summary shows (the script's `rpTop_(…, 4)`). */
export const REPORT_SUMMARY_TOPICS = 4;

function tokens(text: string): string[] {
  return normalizeForMatch(text)
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);
}

export function normalizeReportTopicFields(fields: ReportTopicFields): ReportTopicFields {
  const name = fields.name.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > MAX_REPORT_TOPIC_NAME_LENGTH) {
    throw new SupervisionReportTopicFieldInvalidError({ path: "name" });
  }
  const keywords: string[] = [];
  const seen = new Set<string>();
  for (const raw of fields.keywords) {
    const keyword = raw.trim().replace(/\s+/g, " ");
    if (!keyword) continue;
    const star = keyword.endsWith("*");
    const body = star ? keyword.slice(0, -1) : keyword;
    if (keyword.length > MAX_REPORT_TOPIC_KEYWORD_LENGTH || body.includes("*") || tokens(body).length === 0) {
      throw new SupervisionReportTopicFieldInvalidError({ path: "keywords" });
    }
    const key = `${tokens(body).join(" ")}${star ? "*" : ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    keywords.push(keyword);
  }
  if (keywords.length === 0 || keywords.length > MAX_REPORT_TOPIC_KEYWORDS) {
    throw new SupervisionReportTopicFieldInvalidError({ path: "keywords" });
  }
  if (!Number.isInteger(fields.position) || fields.position < 0 || fields.position > MAX_REPORT_TOPIC_POSITION) {
    throw new SupervisionReportTopicFieldInvalidError({ path: "position" });
  }
  return { name, keywords, position: fields.position };
}

/** Whether a keyword appears in text already through `normalizeForMatch`. */
export function keywordMatches(normalizedText: string, keyword: string): boolean {
  const star = keyword.trim().endsWith("*");
  const wanted = tokens(star ? keyword.trim().slice(0, -1) : keyword);
  if (wanted.length === 0) return false;
  const words = normalizedText.split(/[^a-z0-9ñ]+/).filter(Boolean);
  const last = wanted.length - 1;
  for (let i = 0; i + wanted.length <= words.length; i++) {
    let ok = true;
    for (let j = 0; j < wanted.length && ok; j++) {
      const word = words[i + j]!;
      ok = j === last && star ? word.startsWith(wanted[j]!) : word === wanted[j];
    }
    if (ok) return true;
  }
  return false;
}

function byPosition(topics: ReportTopic[]): ReportTopic[] {
  return [...topics].sort((a, b) => a.position - b.position);
}

function firstMatch(normalized: string, topics: ReportTopic[]): string | null {
  if (!normalized) return null;
  for (const topic of topics) {
    if (topic.keywords.some((k) => keywordMatches(normalized, k))) return topic.name;
  }
  return null;
}

/**
 * The theme of a point (the script's `rpTemaDe_`): by the written topic; else
 * the written topic itself when it has up to 5 words; else by the start of
 * the text.
 */
export function topicOf(point: ReportPoint, topics: ReportTopic[]): string | null {
  const ordered = byPosition(topics);
  const byTopic = firstMatch(normalizeForMatch(point.topic), ordered);
  if (byTopic) return byTopic;
  if (point.topic && point.topic.split(" ").length <= 5) {
    const lower = point.topic.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
  return firstMatch(normalizeForMatch(point.text).slice(0, 140), ordered);
}

/** The most repeated themes (the script's `rpTop_`): a supervision counts once per theme; ties by first appearance. */
export function topTopics(perSupervision: ReportPoint[][], topics: ReportTopic[], max: number): string[] {
  const count = new Map<string, number>();
  for (const points of perSupervision) {
    const seen = new Set<string>();
    for (const point of points) {
      const topic = topicOf(point, topics);
      if (!topic || seen.has(topic)) continue;
      seen.add(topic);
      count.set(topic, (count.get(topic) ?? 0) + 1);
    }
  }
  // A Map keeps insertion order: the index is the first appearance.
  const first = new Map([...count.keys()].map((topic, i) => [topic, i]));
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || first.get(a)! - first.get(b)!).slice(0, max);
}
