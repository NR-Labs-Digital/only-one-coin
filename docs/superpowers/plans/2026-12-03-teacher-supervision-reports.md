# Portal do docente: ver seus reportes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The teacher lists and downloads, on the docente portal home, the monthly supervision reports that were sent to them.

**Architecture:** Two `/teaching/supervision-reports` routes, scoped by the teacher file linked to the session (`ownTeacherId`), read the last *sent* version per month from `supervision_reports` × `supervision_report_sends` and print it with the existing `SupervisionReportPdf`. The app adds a *Mis reportes* block next to the actas de notas, behind a new teacher flag.

**Tech Stack:** Fastify + Drizzle (apps/api), pure domain use cases (packages/domain), Next.js + next-intl (apps/app), vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-teacher-supervision-reports-design.md`

## Global Constraints

- "Sent" = the version has at least one row in `supervision_report_sends` (any attempt, any address, any delivery outcome). Proofs write no send row and never count.
- Per month, the teacher sees the **highest version with a send**; `sentAt` = the earliest send of that version.
- Scope comes from the session only: `ownTeacherId(teachers, userId)`; `null` → empty list / 404 with **no report read**.
- Another teacher's version, a never-sent version and an unknown id are **the same 404** (`SupervisionReportNotFoundError`).
- List response carries only `id`, `month`, `version`, `sentAt` — no grade, level, incident, supervisor, recipient.
- Permission `teaching.own_feedback`, `area: "teaching"`, `access: "view"`, `defaultRoles: ["teacher"]`, `grant: "teacher"`.
- Download audits the existing `supervision.report.downloaded` via `auditDownload` (no new audit action).
- Flag `teacher.supervision_reports`, `surface: 'teacher'`, `parent: 'teacher'`, `production: false`.
- No literal UI string in `.ts/.tsx`; every new key in `es-PE`, `pt-BR`, `en` with the same structure. PDF stays Spanish only.
- Commits in English, conventional, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- A teacher with a report generated but never sent (or only proofed) sees nothing for that month — Task 1 repo test.
- *Rehacer* after sending, without resending: the portal keeps the sent version 1, and the PDF route refuses version 2's id — Task 1 repo test + Task 1 use case test.
- A sent version whose e-mail bounced still shows — Task 1 repo test (a send row whose outbox is `failed`).
- Teacher account with no file asking for any report id → 404 without calling the repository — Task 2 route test.
- Download of a version sent in a month that is still open is impossible by construction (sends only for ended months), so no month check is added to the own routes — note only, no test.

---

### Task 1: Domain + repository — the teacher's sent reports

**Files:**
- Modify: `packages/domain/src/supervision/ports/ISupervisionReportRepository.ts`
- Modify: `packages/domain/src/supervision/SupervisionReportUseCases.ts`
- Modify: `packages/domain/src/index.ts` (export the two use cases and `SentReport`)
- Modify: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionReportRepository.ts`
- Test: `apps/api/src/infra/persistence/supervision/SupervisionReport.integration.test.ts`
- Test: `apps/api/src/tests/supervision-report-usecases-domain.test.ts`

**Interfaces:**
- Produces:
  - `export interface SentReport { id: string; month: string; version: number; sentAt: Date }` (in the port file)
  - Port: `sentReportsOf(teacherId: string): Promise<SentReport[]>` — newest month first.
  - Port: `sentReportOf(teacherId: string, reportId: string): Promise<StoredReport | null>` — the version only if it belongs to the teacher **and** has a send row.
  - `class ListOwnSupervisionReportsUseCase extends BaseUseCase<{ userId: string }, SentReport[]>` — `constructor(reports: ISupervisionReportRepository, teachers: ITeacherRepository)`.
  - `class GetOwnSupervisionReportUseCase extends BaseUseCase<{ userId: string; reportId: string }, StoredReport>` — same constructor; calls `auditDownload({ actorId: userId, report })` before returning.

- [ ] **Step 1: Write the failing repository tests** (in the existing `describe("DrizzleSupervisionReportRepository")`, reusing its seed helpers and `recordSends`)

```ts
it("lists a teacher's sent versions only, the last sent per month (OOC-178)", async () => {
  // teacher A: 2026-10 v1 sent then v2 generated (not sent); 2026-11 v1 generated only (proof sent);
  // teacher B: 2026-10 v1 sent.
  const rows = await repo.sentReportsOf(teacherA);
  expect(rows.map((r) => [r.month, r.version])).toEqual([["2026-10", 1]]);
  expect(rows[0].sentAt).toEqual(firstSendOfV1CreatedAt);
});
it("keeps a version whose send failed in the outbox (OOC-178)", async () => {
  // mark the outbox row of the only send as status 'failed'
  expect((await repo.sentReportsOf(teacherA)).map((r) => r.version)).toEqual([1]);
});
it("serves one sent version to its own teacher only (OOC-178)", async () => {
  expect((await repo.sentReportOf(teacherA, v1Id))?.version).toBe(1);
  expect(await repo.sentReportOf(teacherA, v2NotSentId)).toBeNull();
  expect(await repo.sentReportOf(teacherB, v1Id)).toBeNull();
});
```

- [ ] **Step 2: Run, expect FAIL** — `pnpm test:api:db -- SupervisionReport.integration` → `sentReportsOf is not a function`. (Local DB: see memory "Local Postgres via podman netns".)

- [ ] **Step 3: Implement both repository methods.** `sentReportsOf`: one SQL with `DISTINCT ON (r.month) … ORDER BY r.month DESC, r.version DESC` over `supervision_reports r` where `r.teacher_id = $1` and `exists` a send of `r.id`; `sentAt = (select min(s.created_at) from supervision_report_sends s where s.report_id = r.id)`. `sentReportOf`: same predicate plus `r.id = $2`, mapped with the existing `StoredReport` row mapper.

- [ ] **Step 4: Run, expect PASS.**

- [ ] **Step 5: Write the failing use case tests** (fake repo + fake teacher repo, as the file already does)

```ts
it("lists the session's teacher's sent reports (OOC-178)", …) // findByUserId → A; sentReportsOf called with A
it("answers [] to an account with no file, reading no report", …) // findByUserId → null; sentReportsOf not called
it("prints an own sent version and audits the download", …) // auditDownload called with { actorId: userId, report }
it("refuses a version that is not theirs or not sent with the same not-found", …) // sentReportOf → null → SupervisionReportNotFoundError, auditDownload not called
it("refuses any id to an account with no file, reading nothing", …) // SupervisionReportNotFoundError, sentReportOf not called
```

- [ ] **Step 6: Run `pnpm --filter @ooc/api test supervision-report-usecases-domain`, expect FAIL; implement the two use cases with `ownTeacherId`; run, expect PASS.**

- [ ] **Step 7: Commit** — `feat(api): the teacher's sent supervision reports (OOC-178)`

---

### Task 2: API routes, permission, container

**Files:**
- Modify: `packages/domain/src/identity/permissionCatalog.ts` (add `teaching.own_feedback` after `teaching.own_classroom_access`)
- Modify: `apps/api/src/container.ts` (`supervision.reports.listOwn` / `getOwn`, built with `reports` and the teacher repository already in the container)
- Create: `apps/api/src/http/teaching/OwnSupervisionReportRoutes.ts`
- Modify: `apps/api/src/app.ts` (register both routes where the other `/teaching` routes are registered)
- Modify: `apps/api/src/tests/teaching-routes.test.ts`
- Modify: `apps/api/CLAUDE.md` (section "Reportes a docentes": the two rows and the scope)

**Interfaces:**
- Consumes: Task 1 use cases; `container.documents.supervisionReports.render(data)` → `{ pdf, fileName }`.
- Produces:
  - `GET /teaching/supervision-reports` → `200 { items: { id: string; month: string; version: number; sentAt: string }[] }`, `.can("teaching.own_feedback")`.
  - `GET /teaching/supervision-reports/:reportId/pdf` (`reportId` uuid) → PDF with the same headers as `downloadSupervisionReportRoute` (`Content-Type`, `Content-Disposition` via `contentDisposition`, `Cache-Control: no-store`); `404`, `503` with `ErrorResponseSchema`; `.can("teaching.own_feedback")`.

- [ ] **Step 1: Write the failing route tests**
  - Add both paths to `TEACHING_ROUTES` (the "refuse every cargo but teacher" loop then covers 403 for every staff cargo).
  - New `describe("the teacher's supervision reports are only their own sent ones (OOC-178)")`:
    - list: `findByUserId → teacherFile(A_TEACHER)`, spy `DrizzleSupervisionReportRepository.prototype.sentReportsOf` → one row; expect called with `A_TEACHER` and body `{ items: [{ id, month: "2026-10", version: 1, sentAt: "<iso>" }] }` with **exactly** those keys.
    - no file: `findByUserId → null` → list `{ items: [] }` and `pdf` 404, neither repo method called.
    - pdf of a version not theirs: `sentReportOf → null` → 404, `render` not called.
- [ ] **Step 2: Run `pnpm --filter @ooc/api test teaching-routes permission-catalog`, expect FAIL.**
- [ ] **Step 3: Add the permission, the container wiring, the routes file and the registration.** Route docs tag `Teaching`.
- [ ] **Step 4: Run `pnpm --filter @ooc/api test teaching-routes permission-catalog` and `pnpm --filter @ooc/api exec tsc --noEmit`, expect PASS.** `permission-catalog.test.ts` also requires the label (Task 3 adds it to the app; if the API test checks only the route side, it passes here).
- [ ] **Step 5: Update `apps/api/CLAUDE.md` and commit** — `feat(api): teacher routes for their supervision reports (OOC-178)`

---

### Task 3: Docente portal block, flag, copy and docs

**Files:**
- Modify: `apps/app/src/lib/feature-flags/registry.ts` (`teacher.supervision_reports`, comment naming OOC-178)
- Create: `apps/app/src/lib/supervision-reports/own.ts` (server: `listOwnSupervisionReports(): Promise<OwnSupervisionReport[] | null>`; type `OwnSupervisionReport = { id: string; month: string; version: number; sentAt: string }`)
- Create: `apps/app/src/lib/supervision-reports/own-client.ts` (client: `downloadOwnSupervisionReport(reportId: string): Promise<{ ok: true } | { ok: false; failure: 'unavailable' | 'generic' }>`, same save-by-header pattern as `downloadGradeRecord`, fallback name `reporte-supervision.pdf`)
- Create: `apps/app/src/app/[locale]/docente/(panel)/home/own-supervision-reports.tsx` (server component, `{ reports: OwnSupervisionReport[] | null; locale: Locale }`: `null` → load error line, `[]` → `null`, else title + `HelpHint` + one row per month: month label, "Enviado el <date>", download button — a small client component in the same folder)
- Modify: `apps/app/src/app/[locale]/docente/(panel)/home/teacher-home.tsx` and `page.tsx` (read the flag; when on, fetch in the existing `Promise.all` and render the block right after `OwnGradeRecords`)
- Modify: `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` — keys `supervision_report.own_title`, `.own_subtitle`, `.own_sent_on`, `.own_download`, `.own_load_error`, `.own_download_error`, `.own_unavailable`; `help.supervision_report_own_what` / `_how`; permission label `…teaching.own_feedback` next to `own_classroom_access`
- Modify: `CLAUDE.md` (root, item "Reportes de supervisão a docentes": replace "O docente ver o feedback no portal é a OOC-178." with a sentence on what is live), `docs/ROADMAP.md` (OOC-178 state row), `apps/app/README.md` ("Estado por tela", docente home)

**Interfaces:**
- Consumes: Task 2 routes via `apiFetch('/api/v1/teaching/supervision-reports')` and `/api/v1/teaching/supervision-reports/<id>/pdf`.

- [ ] **Step 1: Invoke the `screen-help` skill** and write the (?) texts with it.
- [ ] **Step 2: Write the components, flag, readers and the three locales.** Month label: format `YYYY-MM` with the locale's month name and year (reuse the formatter the backoffice reports tab uses for the month). Date: Lima, via the existing `@/lib/format` date helper.
- [ ] **Step 3: Run `pnpm --filter @ooc/app exec tsc --noEmit`, `pnpm --filter @ooc/app lint`, `pnpm --filter @ooc/app test` (includes `permission-matrix.test.ts` and the locale key parity) and `pnpm --filter @ooc/api test permission-catalog`; expect PASS.**
- [ ] **Step 4: See it with the `preview` skill** as a teacher with a sent report (flag forced on locally); check light/dark and phone width.
- [ ] **Step 5: Update the three docs and commit** — `feat(app): the teacher's supervision reports on the portal home (OOC-178)` and `docs: teacher supervision reports in the portal (OOC-178)`
