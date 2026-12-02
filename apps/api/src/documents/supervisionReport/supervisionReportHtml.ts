import type { ReportPoint, SupervisionReportData } from "@ooc/domain";
import { escapeHtml } from "../frame.js";
import copy from "../locales/es-PE.json" with { type: "json" };
import { LOGO_DATA_URI } from "./logo.js";

/**
 * The monthly teacher report (OOC-174) as a full HTML document for
 * WeasyPrint. The layout is code on purpose (spec, approach 3): it
 * reproduces the client's Apps Script design (`rpCrearReporte_`) — colors,
 * strip, two-column summary, one card per supervision — and is built from
 * the frozen report data only. Spanish only, like every document of the
 * engine. Every data string goes through `escapeHtml`; nothing points at a
 * URL (the logo is a data URI), so the render never reaches the network.
 */

const t = copy.supervisionReport;

const C = {
  navy: "#1E2B47",
  gold: "#C49A3F",
  cream: "#FFF3D6",
  line: "#E3DED3",
  muted: "#5D6677",
  ink: "#1E2B47",
  green: "#2E7D4F",
  greenBg: "#E9F5EE",
  orange: "#B4561C",
  orangeBg: "#FDF0E4",
};

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));
}

/** `2026-09` → "Setiembre 2026" (the script printed SETIEMBRE). */
export function monthLabel(month: string): string {
  return `${t.months[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** `reporte-supervision-jose-nunez-2026-11.pdf`. */
export function supervisionReportFileName(data: Pick<SupervisionReportData, "teacherName" | "month">): string {
  const slug = data.teacherName
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `reporte-supervision-${slug || "docente"}-${data.month}.pdf`;
}

/** `2026-11-02` → `02/11/2026`. */
function dayLabel(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

function point(p: ReportPoint): string {
  return p.topic ? `<li><strong>${escapeHtml(p.topic)}:</strong> ${escapeHtml(p.text)}</li>` : `<li>${escapeHtml(p.text)}</li>`;
}

function sectionTitle(n: number, title: string, subtitle: string): string {
  return `<div class="section"><div class="num">${n}</div><div><div class="section-title">${escapeHtml(title)}</div><div class="section-sub">${escapeHtml(subtitle)}</div></div></div><div class="rule thin"></div>`;
}

function column(kind: "good" | "work", title: string, topics: string[], empty: string): string {
  const body = topics.length
    ? `<ul class="topics">${topics.map((topic) => `<li>${escapeHtml(topic)}</li>`).join("")}</ul>`
    : `<p class="empty">${escapeHtml(empty)}</p>`;
  return `<td class="col ${kind}"><div class="col-title">${escapeHtml(title)}</div>${body}</td>`;
}

function card(c: SupervisionReportData["cards"][number], index: number): string {
  const line = [c.moduleLabel, c.schedule, fill(t.session, { n: c.sessionNumber }), dayLabel(c.sessionDate)].filter(Boolean).join("   ·   ");
  const block = (kind: "good" | "work", title: string, points: ReportPoint[]) =>
    points.length ? `<div class="block ${kind}"><div class="block-title">${escapeHtml(title)}</div><ul>${points.map(point).join("")}</ul></div>` : "";
  return `<div class="card">
<div class="card-head"><div class="card-kicker">${escapeHtml(fill(t.card, { n: index + 1 }))}</div><div class="card-line">${escapeHtml(line || t.cardFallback)}</div></div>
${block("good", t.positives, c.positives)}${block("work", t.improvements, c.improvements)}
${c.closing ? `<div class="closing">${escapeHtml(c.closing)}</div>` : ""}
</div>`;
}

export function supervisionReportHtml(data: SupervisionReportData): string {
  const month = monthLabel(data.month);
  const monthName = (t.months[Number(data.month.slice(5, 7)) - 1] ?? "").toLowerCase();
  const strip = [
    [t.stripMonth, month],
    [t.stripClasses, String(data.cards.length)],
    [t.stripModule, data.modules.join(", ") || "—"],
  ]
    .map(([label, value]) => `<td><div class="strip-label">${escapeHtml(label!)}</div><div class="strip-value">${escapeHtml(value!)}</div></td>`)
    .join("");

  return `<!doctype html>
<html lang="es-PE">
<head>
<meta charset="utf-8">
<style>
@page {
  size: A4;
  margin: 36pt 46pt 40pt;
  @bottom-center { content: "${copy.frame.page} " counter(page) " ${copy.frame.pageOf} " counter(pages); font-size: 8pt; color: ${C.muted}; }
}
html { font-family: "DejaVu Sans", "Liberation Sans", Arial, sans-serif; font-size: 10pt; line-height: 1.35; color: ${C.ink}; }
table { border-collapse: collapse; width: 100%; }
td { vertical-align: top; }
.header td { vertical-align: middle; }
.logo { width: 150pt; }
.logo-cell { width: 162pt; }
.kicker { color: ${C.gold}; font-weight: bold; font-size: 8.5pt; letter-spacing: 0.5pt; }
.name { color: ${C.navy}; font-weight: bold; font-size: 20pt; line-height: 1.15; margin: 2pt 0; }
.subtitle { color: ${C.muted}; font-size: 10pt; }
.rule { background: ${C.gold}; height: 2.5pt; margin: 10pt 0 12pt; }
.rule.thin { height: 1.5pt; margin: 6pt 0 10pt; }
.strip { table-layout: fixed; }
.strip td { background: ${C.cream}; border: 1pt solid ${C.line}; padding: 8pt 10pt; }
.strip td:nth-child(1) { width: 30%; }
.strip td:nth-child(2) { width: 28%; }
.strip-label { color: ${C.gold}; font-weight: bold; font-size: 7.5pt; }
.strip-value { color: ${C.navy}; font-weight: bold; font-size: 11pt; }
.greeting { margin: 12pt 0; font-size: 10.5pt; line-height: 1.45; }
.section { display: flex; align-items: center; margin-top: 6pt; page-break-after: avoid; }
.num { background: ${C.navy}; color: #fff; font-weight: bold; font-size: 13pt; width: 26pt; text-align: center; padding: 4pt 0; margin-right: 10pt; }
.section-title { color: ${C.navy}; font-weight: bold; font-size: 14pt; }
.section-sub { color: ${C.muted}; font-size: 9.5pt; }
.summary { border-spacing: 0; margin-bottom: 10pt; }
.col { width: 50%; padding: 10pt 12pt; }
.col.good { background: ${C.greenBg}; }
.col.work { background: ${C.orangeBg}; }
.col-title { font-weight: bold; font-size: 8.5pt; margin-bottom: 4pt; }
.col.good .col-title { color: ${C.green}; }
.col.work .col-title { color: ${C.orange}; }
.topics { margin: 0; padding-left: 14pt; font-weight: bold; font-size: 10.5pt; }
.empty { margin: 0; }
.card { border: 1pt solid ${C.line}; margin-bottom: 10pt; page-break-inside: avoid; }
.card-head { background: ${C.navy}; padding: 8pt 14pt; }
.card-kicker { color: ${C.gold}; font-weight: bold; font-size: 8pt; }
.card-line { color: #fff; font-weight: bold; font-size: 10.5pt; white-space: pre-wrap; }
.block { padding: 9pt 14pt; }
.block.good { background: ${C.greenBg}; }
.block.work { background: ${C.orangeBg}; }
.block-title { font-weight: bold; font-size: 10.5pt; margin-bottom: 3pt; }
.block.good .block-title { color: ${C.green}; }
.block.work .block-title { color: ${C.orange}; }
.block ul { margin: 0; padding-left: 16pt; }
.block li { margin-bottom: 4pt; }
.block strong { color: ${C.navy}; }
.closing { padding: 8pt 14pt; color: ${C.muted}; font-style: italic; font-size: 9.5pt; }
.thanks { text-align: center; margin-top: 6pt; }
.signature { text-align: center; color: ${C.gold}; font-weight: bold; font-size: 9pt; }
</style>
</head>
<body>
<table class="header"><tr>
<td class="logo-cell"><img class="logo" src="${LOGO_DATA_URI}" alt=""></td>
<td><div class="kicker">${escapeHtml(t.kicker)}</div><div class="name">${escapeHtml(data.teacherName)}</div><div class="subtitle">${escapeHtml(fill(t.subtitle, { month }))}</div></td>
</tr></table>
<div class="rule"></div>
<table class="strip"><tr>${strip}</tr></table>
<p class="greeting">${escapeHtml(fill(t.greeting, { firstName: data.teacherFirstName, monthName }))}</p>
${sectionTitle(1, t.summaryTitle, t.summarySubtitle)}
<table class="summary"><tr>
${column("good", t.strengths, data.summary.strengths, t.strengthsEmpty)}
${column("work", t.workOn, data.summary.workOn, t.workOnEmpty)}
</tr></table>
${sectionTitle(2, t.detailTitle, t.detailSubtitle)}
${data.cards.map(card).join("\n")}
<p class="thanks">${escapeHtml(t.thanks)}</p>
<p class="signature">${escapeHtml(t.signature)}</p>
</body>
</html>`;
}
