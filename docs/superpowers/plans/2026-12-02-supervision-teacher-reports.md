# Reportes de supervisão a docentes (OOC-174) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The supervision coordination generates, per month, a frozen feedback report for each supervised teacher and downloads it as a PDF that reproduces the client's Apps Script design.

**Architecture:** Pure domain functions clean the supervisor's text, split it into points, classify points into configurable topics and build a frozen `SupervisionReportData`. An append-only `supervision_reports` table keeps one row per version; the PDF is built on every download from the frozen data by a fixed HTML layout in `apps/api` and the existing WeasyPrint renderer. A new *Reportes* tab and a *Temas del reporte* settings block live in the backoffice supervision section.

**Tech Stack:** TypeScript, `packages/domain` (pure), Drizzle + Postgres (`packages/db`), Fastify (`apps/api`, `RouteBuilder`), WeasyPrint (`apps/api/src/infra/pdf/WeasyPrintRenderer.ts`), Next.js + next-intl (`apps/app`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-supervision-teacher-reports-design.md` (read it first; "the script" = the client's Apps Script, `/home/miguel/.t3/userdata/attachments/5702ccf1-9f37-48ee-bf5a-44f6d1d39ebc-8f42aeb5-8a84-4c53-bd4d-1bbad2fff542-txt.txt`).

## Global Constraints

- Work only in the worktree `/home/miguel/projects/only-one-coin-ooc-174`, branch `feat/ooc-174-supervision-reports`. Run `pnpm install --frozen-lockfile --prefer-offline` once.
- Commits, comments, identifiers in English; conventional commits; every commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Zero UI string in `.ts/.tsx`: backoffice text in `es-PE`, `pt-BR`, `en` locales with identical keys. The PDF text is Spanish only, in `apps/api/src/documents/locales/es-PE.json`.
- Month is `YYYY-MM`, the month of `sessionDate` (Lima calendar day), never of the record.
- A supervision qualifies when live (`deleted_at` null), teacher not demo, `hasWrittenFeedback` true **and** at least one point survives cleaning. Same function everywhere (list, button count, generate, regenerate).
- Frozen data never carries supervisor, scores, pyramid level, incidents.
- `supervision_reports` is append-only in Postgres (no UPDATE/DELETE grant for `ooc_app`, trigger for the owner), like `supervision_risk_results` in `0090`.
- `audit_log` carries ids and counts, never feedback text. New actions enter `packages/domain/src/identity/auditCatalog.ts` in the same task.
- New permission `supervision.reports`: area `supervision`, `access: "edit"`, `defaultRoles: ["master", "admin", "academic_supervisor"]`. Topic CRUD uses the existing `supervision.configure`.
- Generate only for a month **before** the current Lima month. Regenerate and download for any month that has a report.
- The PDF render never reaches the network: logo as data URI, no remote fonts.
- Everything sits behind the existing flag `backoffice.supervision`.

## Review Focus

1. A box with only a greeting and a signature ("¡Hola Ana! … Atte. Equipo de Supervisión") → that supervision yields no card; a teacher with only such supervisions is absent from the list, not stuck in *Sin generar*. Test in Task 1 and Task 4.
2. Supervisor text with `<`, `&`, quotes or `</div>` → printed literally in the PDF, never as markup. Test in Task 6.
3. A title of the other section inside a box ("Aspectos a mejorar:" written inside the positives box) → following points go to improvements. Test in Task 1.
4. Two simultaneous *Generar* clicks for the same month → one version 1 per teacher, no unique violation surfacing as 500. Test in Task 5 (integration).
5. Supervision corrected, deleted or newly added after a report → list shows `stale: true`; topic edits do not. Test in Task 4 and Task 5.

---

### Task 1: Clean the supervisor's text into points

**Files:**
- Create: `packages/domain/src/supervision/report/reportText.ts`
- Test: `packages/domain/src/supervision/report/reportText.test.ts`
- Modify: `packages/domain/src/index.ts` (export the module, following how `riskPyramid.ts` is exported)

**Interfaces:**
- Produces:
  - `export interface ReportPoint { topic: string | null; text: string }`
  - `export interface ParsedNotes { positives: ReportPoint[]; improvements: ReportPoint[]; closing: string | null }`
  - `export function parseSupervisionNotes(positiveNotes: string | null, improvementNotes: string | null): ParsedNotes`
  - `export function normalizeForMatch(text: string): string` — NFKC, lowercase, NFD without combining marks, `“”"«»*_` removed, whitespace collapsed, leading/trailing `:;.,¡!-–—` stripped (the script's `rpNorm_`).

Port from the script, as constants of this file, verbatim: `RP_POS`, `RP_MEJ`, `RP_DESCARTAR`, `RP_SALUDO`, the bullet regex of `rpAnalizar_`, the "confirm recepción" regex, `rpLimpiarTexto_`, `rpPunto_`, `rpUnirTemaSuelto_`, `rpMayus_` and the closing-lines loop. Differences from `rpAnalizar_`: each box is parsed with its initial section set (`pos` for positives, `mej` for improvements) instead of `null`; there is no `obs` bucket (text before any title stays in the box's section, minus `RP_SALUDO` lines); the two boxes' `cierre` lines are joined with a space into `closing` (null when empty).

- [ ] **Step 1: Write the failing tests** — `reportText.test.ts`:

```ts
it("strips emojis, fancy bold and WhatsApp asterisks", () => {
  const r = parseSupervisionNotes("✨ *Puntualidad:* ingresó a tiempo 👏\n𝗘𝘅𝗽𝗹𝗶𝗰𝗮𝗰𝗶𝗼𝗻𝗲𝘀: claras y pausadas", null);
  expect(r.positives).toEqual([
    { topic: "Puntualidad", text: "Ingresó a tiempo" },
    { topic: "Explicaciones", text: "Claras y pausadas" },
  ]);
});
it("drops greetings, signatures and confirmation requests", () => {
  const r = parseSupervisionNotes("¡Hola Ana!\nBuen manejo del grupo durante toda la sesión de hoy.\nAtte.\nEquipo de Supervisión\nPor favor, confirma la recepción", null);
  expect(r.positives).toEqual([{ topic: null, text: "Buen manejo del grupo durante toda la sesión de hoy." }]);
});
it("moves points after a title of the other section", () => {
  const r = parseSupervisionNotes("- Cámara encendida: siempre\nAspectos a reforzar:\n- Instrucciones: más cortas", null);
  expect(r.positives).toEqual([{ topic: "Cámara encendida", text: "Siempre" }]);
  expect(r.improvements).toEqual([{ topic: "Instrucciones", text: "Más cortas" }]);
});
it("treats 'Sugerencias' and 'a considerar' as improvements", () => { /* both titles inside the improvements box keep the section; a "Sugerencias: x" line becomes point "X" */ });
it("joins a short loose topic line with the long line after it", () => {
  const r = parseSupervisionNotes(null, "Manejo del tiempo\nLa actividad final quedó sin cerrar por falta de tiempo en la clase.");
  expect(r.improvements).toEqual([{ topic: "Manejo del tiempo", text: "La actividad final quedó sin cerrar por falta de tiempo en la clase." }]);
});
it("sends trailing loose sentences to closing", () => {
  const r = parseSupervisionNotes("- Tono de voz: claro\n- Dinamismo: alto\n¡Sigue así!", null);
  expect(r.positives).toHaveLength(2);
  expect(r.closing).toBe("¡Sigue así!");
});
it("returns no points for a greeting-only box", () => {
  expect(parseSupervisionNotes("Hola, buenas tardes", "Saludos")).toEqual({ positives: [], improvements: [], closing: null });
});
```

- [ ] **Step 2: Run** `pnpm --filter @ooc/domain exec vitest run src/supervision/report/reportText.test.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement** `reportText.ts` per the Interfaces block.
- [ ] **Step 4: Run** the same command — expect PASS. Then `pnpm --filter @ooc/domain exec tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(domain): parse supervision notes into report points (OOC-174)`.

---

### Task 2: Topics, summary and the frozen report

**Files:**
- Create: `packages/domain/src/supervision/report/reportTopics.ts`, `packages/domain/src/supervision/report/SupervisionReport.ts`
- Test: `packages/domain/src/supervision/report/reportTopics.test.ts`, `packages/domain/src/supervision/report/SupervisionReport.test.ts`

**Interfaces:**
- Consumes: `parseSupervisionNotes`, `normalizeForMatch`, `ReportPoint` (Task 1); `SupervisionRecord`, `hasWrittenFeedback` (`Supervision.ts`); `WeeklySlot`.
- Produces (`reportTopics.ts`):
  - `export interface ReportTopic { id: string; name: string; keywords: string[]; position: number }`
  - `export interface ReportTopicFields { name: string; keywords: string[]; position: number }`
  - `export const MAX_REPORT_TOPIC_KEYWORDS = 50; export const MAX_REPORT_TOPIC_KEYWORD_LENGTH = 60;`
  - `export function normalizeReportTopicFields(f: ReportTopicFields): ReportTopicFields` — trims, drops empty and duplicate keywords (by normalized form), throws the domain validation error used by `normalizeIncidentTypeFields` with paths `name`/`keywords`/`position` when: name empty or > 200; zero keywords or more than 50; a keyword > 60 chars, without a letter or digit, or with `*` anywhere but the end; position outside 0–1000.
  - `export function keywordMatches(normalizedText: string, keyword: string): boolean` — tokens = split normalized text and keyword on anything that is not `[a-z0-9ñ]` (so `e-mail` → `e mail`); match when a contiguous run of text tokens equals the keyword tokens, with the last keyword token compared by `startsWith` when the keyword ends in `*`, exact otherwise.
  - `export function topicOf(point: ReportPoint, topics: ReportTopic[]): string | null` — the script's `rpTemaDe_`: topics sorted by `position`; first topic whose any keyword matches `normalizeForMatch(point.topic)`; else, if `point.topic` has ≤ 5 words, `rpMayus_(point.topic.toLowerCase())`; else first topic matching the first 140 chars of `normalizeForMatch(point.text)`; else null.
  - `export function topTopics(perSupervision: ReportPoint[][], topics: ReportTopic[], max: number): string[]` — the script's `rpTop_`: each supervision counts once per topic, sort by count desc, ties by first appearance.
- Produces (`SupervisionReport.ts`):
  - `export interface ReportCard { moduleLabel: string; schedule: string; sessionNumber: number; sessionDate: string; positives: ReportPoint[]; improvements: ReportPoint[]; closing: string | null }`
  - `export interface SupervisionReportData { teacherName: string; teacherFirstName: string; month: string; modules: string[]; cards: ReportCard[]; summary: { strengths: string[]; workOn: string[] } }`
  - `export interface QualifiedSupervision { record: SupervisionRecord; parsed: ParsedNotes }`
  - `export function qualifySupervisions(records: SupervisionRecord[]): QualifiedSupervision[]` — keeps `hasWrittenFeedback` records whose parsed positives or improvements are non-empty, ordered by `sessionDate` then `createdAt`.
  - `export function reportInputKey(qualified: QualifiedSupervision[]): string` — `id:updatedAt.toISOString()` of each, sorted by id, joined by `,`. This is the stored `input_key` (no hash; the domain stays pure).
  - `export function moduleLabelOf(r: Pick<SupervisionRecord, "courseName" | "module" | "fullCourse">): string` — `"<curso> · Módulo 3"`, `"<curso> · Curso completo"`, or `"<curso>"`; the words "Módulo"/"Curso completo" come from a `labels` argument so the domain holds no copy: signature `moduleLabelOf(r, labels: { module: (n: number) => string; fullCourse: string })`.
  - `export function buildSupervisionReport(input: { teacherName: string; teacherFirstName: string; month: string; qualified: QualifiedSupervision[]; topics: ReportTopic[]; labels: { module: (n: number) => string; fullCourse: string }; scheduleOf: (r: SupervisionRecord) => string }): SupervisionReportData` — `modules` = distinct `moduleLabel` in card order; summary via `topTopics(..., 4)` over positives and improvements separately.
  - Export a `SupervisionReportDataSchema` (zod, `.strict()` objects) in the same file if `packages/domain` already uses zod; otherwise put it in `apps/api` Task 6. The `.strict()` is what keeps supervisor/score fields out.

- [ ] **Step 1: Write the failing tests**:

```ts
// reportTopics.test.ts
const topics: ReportTopic[] = [
  { id: "1", name: "Puntualidad", keywords: ["puntual*", "on time", "tarde"], position: 1 },
  { id: "2", name: "Comunicación por correo", keywords: ["e-mail*", "correo*"], position: 2 },
  { id: "3", name: "Evaluaciones y notas", keywords: ["nota", "notas", "exam"], position: 3 },
];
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
});
it("topTopics counts a supervision once per topic and breaks ties by first appearance", () => {
  const a = [{ topic: "Puntualidad", text: "a" }, { topic: null, text: "llegó tarde" }];
  const b = [{ topic: null, text: "revisar las notas" }];
  const c = [{ topic: null, text: "notas pendientes" }];
  expect(topTopics([a, b, c], topics, 4)).toEqual(["Evaluaciones y notas", "Puntualidad"]);
});
it("normalizeReportTopicFields refuses a star in the middle and empty keyword lists", () => { /* expect throws with path "keywords" */ });

// SupervisionReport.test.ts
it("drops supervisions with no points after cleaning and orders by class day", () => { /* three records, one greeting-only; expect two, sorted by sessionDate */ });
it("builds module labels and distinct modules", () => { /* same course module 1 twice + other course module 1 → modules has two labels; fullCourse → "<curso> · Curso completo" */ });
it("reportInputKey changes when a supervision is corrected, added or removed", () => { /* compare keys */ });
it("frozen data has no supervisor or score fields", () => {
  const data = buildSupervisionReport(/* fixture with supervisorName "Rosa" and scores */);
  expect(JSON.stringify(data)).not.toContain("Rosa");
  expect(JSON.stringify(data)).not.toMatch(/score/i);
});
```

- [ ] **Step 2: Run** `pnpm --filter @ooc/domain exec vitest run src/supervision/report` — expect FAIL.
- [ ] **Step 3: Implement** both files per Interfaces.
- [ ] **Step 4: Run** the same command and `tsc --noEmit` — expect PASS.
- [ ] **Step 5: Commit** `feat(domain): report topics, summary and frozen report data (OOC-174)`.

---

### Task 3: Schema and migration

**Files:**
- Modify: `packages/db/src/schema.ts` (after the supervision risk tables)
- Create: `packages/db/migrations/0091_supervision_reports.sql` via `pnpm --filter @ooc/db exec drizzle-kit generate --name supervision_reports`, then hand-edited (number = next free on `main` the day you run it)
- Modify: `packages/db/tests/privileges.test.ts`, `packages/db/CLAUDE.md`

**Interfaces:**
- Produces:
  - `supervisionReportTopics` table `supervision_report_topics`: `id uuid pk default uuidv7()`, `name text not null` (check 1–200), `name_key text not null`, `keywords text[] not null` (check `cardinality between 1 and 50`), `position integer not null default 0` (check 0–1000), `created_at`, `updated_at`, `deleted_at`; unique `name_key where deleted_at is null`.
  - `supervisionReports` table `supervision_reports`: `id uuid pk default uuidv7()`, `teacher_id uuid not null → teachers.id restrict`, `month text not null` (check `~ '^\d{4}-(0[1-9]|1[0-2])$'`), `version integer not null` (check ≥ 1), `data jsonb not null`, `input_key text not null`, `created_by_user_id text not null` (hand-written FK to `"user"`, as in 0089), `created_at timestamptz not null default now()`; unique `(teacher_id, month, version)`; index `(month)`.
  - Append-only on `supervision_reports`: copy the revoke + trigger block that `0090` uses for `supervision_risk_results`.
  - Seed the 20 topics, `position` 1–20, `name_key` = `languageKey(name)` precomputed:

| # | Name | Keywords |
|---|---|---|
| 1 | Puntualidad | puntual*, punctual*, ingres*, on time, llegada*, tarde, late |
| 2 | Grabación de la clase | grab*, record* |
| 3 | Explicaciones claras | explica*, explanation*, clarity, claridad, clear* |
| 4 | Participación de los estudiantes | participa*, engag*, interac* |
| 5 | Tono de voz | voz, voice*, tono*, tone*, entona*, intonation* |
| 6 | Dinamismo y energía | dinam*, dynam*, energ*, entusias*, enthusias*, motiva* |
| 7 | Manejo del tiempo | tiempo*, time manag*, timing, pacing, ritmo*, avance*, pace |
| 8 | Uso de recursos y materiales | recurso*, resource*, material*, diapositiv*, slide*, pizarra*, whiteboard*, anotacion*, annotation*, pantalla*, screen*, visual*, video*, juego*, game*, kahoot*, wordwall* |
| 9 | Ambiente de la clase | ambiente*, environment*, respet*, trato*, amabl*, rapport*, confianza* |
| 10 | Retroalimentación y corrección | feedback*, retroalim*, correc* |
| 11 | Atención a dudas | duda*, consult*, question*, doubt* |
| 12 | Uso del inglés y pronunciación | ingles*, english*, target language*, idioma*, pronunci*, speaking*, vocab* |
| 13 | Gestión del Classroom | classroom*, anuncio*, announce*, publica*, subir*, upload*, tarea*, homework* |
| 14 | Cámara encendida | camara*, camera* |
| 15 | Conexión y audio | conexi*, connection*, internet*, audio*, microf* |
| 16 | Instrucciones | instruc* |
| 17 | Organización de la clase | organiz*, estructur*, structure*, planific*, warm*, secuencia*, orden de la clase |
| 18 | Uso de ejemplos | ejemplo*, example* |
| 19 | Comunicación por correo | correo*, email*, e-mail*, mail |
| 20 | Evaluaciones y notas | evaluaci*, assessment*, examen*, exam, quiz*, nota, notas |

- [ ] **Step 1: Write the failing privilege tests** in `privileges.test.ts`, following the `supervision_risk_results` cases: `UPDATE supervision_reports` and `DELETE FROM supervision_reports` refused for `ooc_app` and for the owner; `TRUNCATE` refused for the owner.
- [ ] **Step 2: Add the tables to `schema.ts`, generate, hand-edit** the FK to `"user"`, the append-only block and the seed.
- [ ] **Step 3: Run** on a throwaway local DB (memory: podman netns): `npx drizzle-kit migrate` then `pnpm --filter @ooc/db test` — expect PASS, and `select count(*) from supervision_report_topics` = 20.
- [ ] **Step 4: Document** both tables in `packages/db/CLAUDE.md` and add `supervision_reports` to the append-only list of `CLAUDE.md` §6 (with the migration number).
- [ ] **Step 5: Commit** `feat(db): supervision reports and report topics (OOC-174)`.

---

### Task 4: Domain port and use cases

**Files:**
- Create: `packages/domain/src/supervision/ports/ISupervisionReportRepository.ts`, `packages/domain/src/supervision/SupervisionReportUseCases.ts`
- Modify: `packages/domain/src/supervision/errors.ts`
- Test: `packages/domain/src/supervision/SupervisionReportUseCases.test.ts` (in-memory fake repo)

**Interfaces:**
- Consumes: Task 2.
- Produces:

```ts
export interface StoredReport { id: string; teacherId: string; month: string; version: number; data: SupervisionReportData; inputKey: string; createdAt: Date; createdByName: string | null }
export interface ReportTeacher { teacherId: string; teacherName: string; teacherFirstName: string }

export interface ISupervisionReportRepository {
  topics(): Promise<ReportTopic[]>;
  createTopic(input: { actorId: string; fields: ReportTopicFields }): Promise<ReportTopic>;          // audits supervision.report_topic_created
  updateTopic(input: { actorId: string; id: string; fields: ReportTopicFields; changed: string[] }): Promise<ReportTopic>; // audits ..._updated
  retireTopic(input: { actorId: string; id: string }): Promise<void>;                                // audits ..._retired; refuses the last one
  /** Live supervisions of non-demo teachers whose sessionDate is in the month. */
  monthSupervisions(month: string): Promise<SupervisionRecord[]>;
  teachers(ids: string[]): Promise<ReportTeacher[]>;
  /** Latest version per teacher for the month. */
  latestReports(month: string): Promise<StoredReport[]>;
  latestReport(teacherId: string, month: string): Promise<StoredReport | null>;
  /** Inserts version 1 for each with ON CONFLICT DO NOTHING; returns how many were inserted. Audits supervision_report.generated {month, created}. */
  insertFirstVersions(input: { actorId: string; month: string; reports: { teacherId: string; data: SupervisionReportData; inputKey: string }[] }): Promise<number>;
  /** Inserts max(version)+1 under the (teacher, month) advisory lock. Audits supervision_report.regenerated. */
  insertNextVersion(input: { actorId: string; teacherId: string; month: string; data: SupervisionReportData; inputKey: string }): Promise<StoredReport>;
  /** Audits supervision_report.downloaded {teacherId, month, version}. */
  auditDownload(input: { actorId: string; report: StoredReport }): Promise<void>;
}
```

Use cases (one class each, `run(...)`, same style as `SupervisionRiskUseCases.ts`; `labels` and `scheduleOf` injected by the constructor so the domain holds no copy):
  - `ListSupervisionReportsUseCase.run({ month }): Promise<{ month: string; canGenerate: boolean; rows: { teacherId; teacherName; qualified: number; report: { version: number; createdAt: Date; createdByName: string | null } | null; stale: boolean }[] }>` — rows = union of teachers with ≥1 qualified supervision and teachers with a report; `stale` = report exists and `reportInputKey(qualified) !== report.inputKey`; sorted by name (`localeCompare` with `"es"`). `canGenerate` = month < current Lima month (inject a `clock: () => Date` and use the domain's existing Lima-day helper).
  - `GenerateSupervisionReportsUseCase.run({ actorId, month }): Promise<{ created: number }>` — throws `SupervisionReportMonthNotClosedError` when `!canGenerate`; builds data for teachers with qualified supervisions and no report; calls `insertFirstVersions`.
  - `RegenerateSupervisionReportUseCase.run({ actorId, teacherId, month }): Promise<StoredReport>` — `SupervisionReportNotFoundError` when no report; `SupervisionReportEmptyError` when no qualified supervision remains.
  - `GetSupervisionReportUseCase.run({ actorId, teacherId, month }): Promise<StoredReport>` — not found error; calls `auditDownload`.
  - `ListReportTopicsUseCase`, `CreateReportTopicUseCase`, `UpdateReportTopicUseCase`, `RetireReportTopicUseCase` mirroring the incident-type use cases (`SupervisionReportTopicNameTakenError`, `SupervisionReportTopicLastError`).
  - Errors in `errors.ts`, following the existing classes there (HTTP vocabulary per `packages/domain/CLAUDE.md`): not found 404 `supervision_report.not_found`; month not closed 422 `supervision_report.month_open`; empty 422 `supervision_report.empty`; topic name taken 409 `supervision_report_topic.name_taken`; last topic 422 `supervision_report_topic.last`.

- [ ] **Step 1: Write the failing tests**: list returns `stale` true after a fake supervision's `updatedAt` changes and false after a topic edit; a teacher whose only supervision is greeting-only is not listed; generate on the current month throws `SupervisionReportMonthNotClosedError`; generate twice creates once; regenerate with nothing left throws `SupervisionReportEmptyError` and leaves version 1; regenerate increments the version.
- [ ] **Step 2: Run** `pnpm --filter @ooc/domain exec vitest run src/supervision/SupervisionReportUseCases.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS; `tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(domain): supervision report use cases (OOC-174)`.

---

### Task 5: Drizzle repository

**Files:**
- Create: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionReportRepository.ts`
- Test: `apps/api/src/infra/persistence/supervision/SupervisionReport.integration.test.ts`
- Modify: `packages/domain/src/identity/auditCatalog.ts` (the 7 actions: `supervision_report.generated`, `.regenerated`, `.downloaded`, `supervision.report_topic_created`, `_updated`, `_retired` — check `apps/api/src/tests/audit-catalog.test.ts` passes)

**Interfaces:**
- Consumes: `ISupervisionReportRepository` (Task 4). Reuse `monthRange.ts` and the record mapping of `DrizzleSupervisionRepository` (extract a shared mapper if it is private; do not copy the SQL).

- [ ] **Step 1: Write the failing integration tests** (pattern of `SupervisionIncident.integration.test.ts`): `monthSupervisions` excludes deleted, other months and demo teachers; two concurrent `insertFirstVersions` for the same teacher/month insert one row total and no error; `insertNextVersion` returns version 2; `retireTopic` on the last live topic throws `SupervisionReportTopicLastError`; creating a topic named "puntualidad " throws name taken; each write leaves its `audit_log` row with no feedback text.
- [ ] **Step 2: Run** `pnpm test:api:db` against the throwaway DB — FAIL.
- [ ] **Step 3: Implement**; advisory lock key for `insertNextVersion` from `(teacher_id, month)` as the risk repository does for months.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(api): supervision report repository (OOC-174)`.

---

### Task 6: PDF layout

**Files:**
- Create: `apps/api/src/documents/supervisionReport/supervisionReportHtml.ts`, `apps/api/src/documents/supervisionReport/logo.ts` (the data URI of `apps/landing/public/brand/logo.png`, generated once by a comment-documented command; keep it a single exported string)
- Modify: `apps/api/src/documents/locales/es-PE.json` (a `supervisionReport` group)
- Test: `apps/api/src/documents/supervisionReport/supervisionReportHtml.test.ts`

**Interfaces:**
- Consumes: `SupervisionReportData` (Task 2).
- Produces: `export function supervisionReportHtml(data: SupervisionReportData): string` — a full HTML document for `IPdfRenderer.render`; `export function supervisionReportFileName(data): string` → `reporte-supervision-<slug of teacherName>-<month>.pdf` (slug: lowercase ASCII, `-`); `export function monthLabel(month: string): string` → `"Noviembre 2026"` from the locale's month names.

Layout = `rpCrearReporte_`: colors `navy #1E2B47`, `gold #C49A3F`, `cream #FFF3D6`, `line #E3DED3`, `muted #5D6677`, `green #2E7D4F`/`#E9F5EE`, `orange #B4561C`/`#FDF0E4`; A4, margins as the script (36/46 pt); header logo + "REPORTE DE SUPERVISIÓN" + name + "Retroalimentación pedagógica · <Mes Año>"; gold rule; strip MES / CLASES SUPERVISADAS / MÓDULO (modules joined by ", ", "—" when empty); greeting; "1 En resumen" with the two colored columns (empty-column sentences from the script); "2 Detalle de cada supervisión" with one card per supervision (`break-inside: avoid`), navy band "SUPERVISIÓN n" + `moduleLabel · schedule · Sesión n · dd/mm/yyyy`, blocks "Aspectos positivos" / "Aspectos a mejorar" only when non-empty, point as **topic**: text, closing in italic; final two centered lines; `@page` bottom-center page counter. All copy (labels, greeting with `{firstName}` and `{month}`, closing lines, empty-column sentences, month names) in the locale. Every data string through the same `escapeHtml` used by `frame.ts` (export it if needed). No `http(s)://` in the output; fonts: the families the other documents' frame uses.

- [ ] **Step 1: Write the failing tests**: escapes `<script>&"` in a point and in the teacher name (output contains `&lt;script&gt;&amp;&quot;`); output contains no `http://` or `https://`; hides "Aspectos a mejorar" block in a card without improvements; empty `workOn` prints the script's "Este mes no se registraron aspectos a mejorar. ¡Sigue así!"; `monthLabel("2026-09")` is `"Setiembre 2026"` (the script prints SETIEMBRE); `supervisionReportFileName` of "José Ñúñez" + `2026-11` is `reporte-supervision-jose-nunez-2026-11.pdf`.
- [ ] **Step 2: Run** `pnpm --filter @ooc/api exec vitest run src/documents/supervisionReport` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS. Then render one real PDF locally through `WeasyPrintRenderer` with a fixture (a throwaway script in the scratchpad, not committed) and look at it against the script's design; note any font substitution in the commit body.
- [ ] **Step 5: Commit** `feat(api): supervision report PDF layout (OOC-174)`.

---

### Task 7: Routes and permission

**Files:**
- Create: `apps/api/src/http/supervision/SupervisionReportRoutes.ts`
- Modify: `apps/api/src/app.ts` (register, next to `SupervisionRiskRoutes`), `packages/domain/src/identity/permissionCatalog.ts` (`supervision.reports` after `supervision.metrics`), the permission label in the three app locales where `supervision.metrics` has its label
- Test: the route authorization tests (pattern of the supervision risk routes' test file) and `apps/api/src/tests/permission-catalog.test.ts`, `apps/app/src/lib/backoffice/permission-matrix.test.ts` (must pass unchanged)

**Interfaces:**
- Consumes: Task 4 use cases, Task 5 repo, Task 6 HTML, `WeasyPrintRenderer`.
- Produces (JSON shapes are the use cases' outputs, dates as ISO strings):
  - `GET /supervision/reports?month=YYYY-MM` — `.can("supervision.reports")`
  - `POST /supervision/reports/generate` body `{ month }` → `{ created }`
  - `POST /supervision/reports/:teacherId/:month/regenerate` → `{ version, createdAt }`
  - `GET /supervision/reports/:teacherId/:month/pdf` → bytes, `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="<supervisionReportFileName>"`, `Cache-Control: no-store`; render failure maps like the acta route does
  - `GET|POST /supervision/report-topics`, `PUT|DELETE /supervision/report-topics/:id` — `.can("supervision.configure")`, bodies like the incident-type routes (`{ name, keywords: string[], position }`)
  - `labels` for `moduleLabelOf` and `scheduleOf` (formats the slot of the session's weekday as `HH:MM – HH:MM`, else the first slot, else `""`) are built here from the documents locale.

- [ ] **Step 1: Write the failing tests**: every new route refuses a role without the permission (e.g. `analyst`, `support`) with 403 and accepts `academic_supervisor`; `month=2026-13` → 400; generate on the current month → 422 `supervision_report.month_open`.
- [ ] **Step 2: Run** `pnpm test:api` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm test:api` and `pnpm --filter @ooc/app test` — PASS.
- [ ] **Step 5: Commit** `feat(api): supervision report routes and permission (OOC-174)`.

---

### Task 8: Backoffice screens

**Files:**
- Create: `apps/app/src/lib/backoffice/supervision-reports-client.ts`, `apps/app/src/lib/backoffice/supervision-reports-shared.ts` (+ `.test.ts` for any pure helper, e.g. keywords text ⇄ array), `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/reports/page.tsx`, `.../supervision/reports/reports-table.tsx`, `.../supervision/settings/report-topics-editor.tsx`
- Modify: `.../supervision/supervision-tabs.tsx` (tab *Reportes*, shown with `supervision.reports`), `.../supervision/settings/page.tsx` (block *Temas del reporte* with `supervision.configure`), the three locale files of `apps/app`
- Follow: `incident-types-editor.tsx` and `pyramid/page.tsx` + `close-month-button.tsx` for structure, the `screen-help` skill for (?) hints, `apps/app/CLAUDE.md` for layout and mobile rules.

Behavior:
- Month selector opening on the previous Lima month. Button *Generar reportes del mes* with the number of rows without report; hidden when `canGenerate` is false, with a (?) saying generation is for closed months. Table: teacher, supervisions (`qualified`), state *Sin generar* · *Generado* (v`n`, date) · *Desactualizado*, actions *Descargar* (link to the PDF route through the app's existing API proxy for file downloads, as the acta download does) and *Rehacer* (confirmation dialog). Errors via the existing error mapping (`supervision_report.*` codes get locale messages).
- Topics editor: ordered list; name, keywords as comma-separated text, position; create, edit, retire; (?) explaining `*` (begins a word) vs. whole word.

- [ ] **Step 1: Write the failing test** for the pure helper (`parseKeywordsInput("puntual*, on time ,, tarde")` → `["puntual*", "on time", "tarde"]`).
- [ ] **Step 2: Run** `pnpm --filter @ooc/app exec vitest run src/lib/backoffice/supervision-reports-shared.test.ts` — FAIL.
- [ ] **Step 3: Implement** helper, client, pages and locales.
- [ ] **Step 4: Run** `pnpm --filter @ooc/app test`, `pnpm --filter @ooc/app exec tsc --noEmit`, `pnpm --filter @ooc/app lint` (catches literal strings) — PASS. Then open the screens with the `preview` skill as `academic_supervisor` and generate, download and regenerate a report on seeded data.
- [ ] **Step 5: Commit** `feat(app): supervision reports tab and report topics (OOC-174)`.

---

### Task 9: Living documentation

**Files:**
- Modify: `CLAUDE.md` (§1: new item "Reportes de supervisão a docentes (OOC-174, 02/12/2026 …)" after the pyramid item, with the "a confirmar com o dono" list from the spec; §8 supervision profiles: `supervision.reports`), `apps/api/CLAUDE.md` (section "Reportes de supervisão": files, routes, frozen data, input key, append-only, audit), `docs/ROADMAP.md` (row for OOC-174 in the Supervisión table + summary), `apps/app/README.md` ("Estado por tela": *Reportes* and *Temas del reporte*), the spec's status line.

- [ ] **Step 1: Edit** the docs; one place per fact (§10).
- [ ] **Step 2: Run** the full gate: `pnpm -r exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm test:api:db` on the throwaway DB — all PASS.
- [ ] **Step 3: Commit** `docs: supervision teacher reports (OOC-174)`.
