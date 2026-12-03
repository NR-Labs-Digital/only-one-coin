# Envio do reporte de supervisão por e-mail (OOC-177) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The supervision coordination sends each teacher's frozen monthly report (OOC-174) to the teacher's personal e-mail, with the PDF attached, keeps a record of every send, and can retry, resend a new version, or send itself a proof.

**Architecture:** The outbox gains an `attachment` reference (never bytes); the `send-email` worker resolves it into the report PDF at send time, one render at a time, and the provider carries attachments to Brevo. An append-only `supervision_report_sends` table records each attempt (report version, recipient, attempt number, outbox row), written in the same transaction as the outbox rows. Pure domain functions decide each row's send state; new routes behind `supervision.reports_send` and a new *Envío* column in the existing *Reportes* tab.

**Tech Stack:** TypeScript, `packages/domain` (pure), `packages/notifications` (templates + Brevo), Drizzle + Postgres (`packages/db`), Fastify (`apps/api`, `RouteBuilder`), BullMQ worker `send-email`, WeasyPrint, Next.js + next-intl (`apps/app`), vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-supervision-report-email-design.md` — read it first. The OOC-174 spec and plan (`docs/superpowers/specs/2026-12-02-supervision-teacher-reports-design.md`, `docs/superpowers/plans/2026-12-02-supervision-teacher-reports.md`) show the code this builds on.

## Global Constraints

- Work only in the worktree `/home/miguel/projects/ooc-177`, branch `feat/ooc-177-supervision-report-email`. Run `pnpm install --frozen-lockfile --prefer-offline` once.
- DB tests run against local Postgres in the podman netns (see memory `local-postgres-podman-netns`); start containers with `setsid`.
- Commits, comments, identifiers in English; conventional commits; every commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Zero UI string in `.ts/.tsx`; all screen text in `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` with identical keys. E-mail text in `packages/notifications/src/locales/{es-PE,pt-BR,en}.json`; the e-mail is sent in `es-PE`.
- The PDF is never stored — not in the outbox, Redis, nor the bucket. The outbox `attachment` holds only `{ "kind": "supervision_report", "reportId": "<supervision_reports.id>" }`.
- `supervision_report_sends` is append-only (no UPDATE/DELETE grant for `ooc_app`, trigger for the owner), like `supervision_reports` in `0091`.
- `audit_log` never carries an e-mail address. New actions enter `packages/domain/src/identity/auditCatalog.ts` in the same task.
- Permission `supervision.reports_send`: area `supervision`, `access: "edit"`, `defaultRoles: ["master", "admin", "academic_supervisor"]`; labels in the three app locales.
- Template key `supervision_report`, audience `teacher`, `stage: null`, `conditional: false`, `emitted: true`; NOT in `EDITABLE_EMAIL_KEYS`, NOT a push key, NOT in the OOC-90 undelivered list.
- Demo teachers are out (already true of OOC-174's lists). Inactive teachers are in, flagged.
- Everything sits behind the existing flag `backoffice.supervision`.

## Review Focus

1. Two simultaneous *Enviar reportes del mes* clicks → each teacher gets exactly one attempt 1 and one outbox row; no 500. Integration test in Task 3.
2. The teacher's personal e-mail corrected after a send → the row becomes sendable again and the lot sends attempt 1 to the new address. Domain test in Task 3.
3. WeasyPrint down when the worker sends → the row is retried (transient), never sent without the PDF; a reference to a missing report fails for good. Test in Task 2.
4. The report remade between listing and clicking *Enviar* → the newest version goes out. Use-case test in Task 3.
5. A send blocked by the staging allowlist or bounced → *Reenviar* is offered and writes attempt 2; a delivered or queued send is refused with 409. Domain + use-case tests in Task 3.

---

### Task 1: The `supervision_report` e-mail template

**Files:**
- Modify: `packages/domain/src/notification/emailCatalog.ts` (audience `teacher`, entry `supervision_report`)
- Modify: `packages/domain/src/notification/EmailNotification.ts` (`EmailTemplateVars.supervision_report`)
- Create: `packages/domain/src/notification/supervisionReportEmails.ts`; export from `packages/domain/src/index.ts`
- Modify: `packages/notifications/src/locales/{es-PE,pt-BR,en}.json` (`templates.supervision_report`)
- Modify: `packages/notifications/src/render/renderEmail.ts` (format the `month` var)
- Modify: `apps/api/src/http/email/emailPreviewSamples.ts` (sample)
- Modify: `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` (template name + trigger, audience label `teacher`), `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/emails/emails-view.tsx` (audience filter knows `teacher`)
- Test: `apps/api/src/tests/email-templates.test.ts`, `apps/api/src/tests/supervision-report-email-domain.test.ts` (new), `apps/app/src/lib/backoffice/email-catalog.test.ts` (existing, must pass)

**Interfaces:**
- Produces:
  - `EMAIL_AUDIENCES = ["student", "staff", "teacher"]`
  - `EmailTemplateVars["supervision_report"] = { recipientName: string; teacherName: string; month: string }` (`month` is `YYYY-MM`)
  - `export function supervisionReportEmail(input: { reportId: string; data: SupervisionReportData; to: string; attempt: number }): EmailNotification` — `templateKey: "supervision_report"`, `locale: "es-PE"`, vars from `data.teacherFirstName`, `data.teacherName`, `data.month`; `dedupeKey: \`supervision_report:${reportId}:${to.trim().toLowerCase()}:${attempt}\``.

- [ ] **Step 1: Write the failing tests**
  - `supervision-report-email-domain.test.ts`: `supervisionReportEmail({ reportId: "r1", data, to: " Ana@Mail.com ", attempt: 2 })` → `dedupeKey === "supervision_report:r1:ana@mail.com:2"`, `locale === "es-PE"`, `vars` equal `{ recipientName: "Ana", teacherName: "Ana Pérez", month: "2026-11" }`.
  - `email-templates.test.ts`: rendering `supervision_report` in `es-PE` with the sample has the subject `Reporte de supervisión · Ana Pérez · noviembre de 2026` (whatever `Intl` gives for `{ month: "long", year: "numeric" }` in `es-PE`, Lima time zone not involved — format the `YYYY-MM` as the 1st of the month in UTC) and the greeting with `Ana`; same shape in `pt-BR` and `en`. Follow how the file already tests `complaint_answered`.

- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @ooc/api test -- supervision-report-email email-templates`. Expected: FAIL (unknown template key / missing export).

- [ ] **Step 3: Implement** the catalog entry, the vars type, the builder, the three locale blocks (subject `Reporte de supervisión · {teacherName} · {month}`; preheader; paragraphs: "adjuntamos el reporte de retroalimentación de las clases supervisadas en {month}", a short thanks; signature line "Equipo de Supervisión · Only One Coin" — no request to confirm receipt), the `month` formatting in `renderEmail` (`name === "month"` and value matches `^\d{4}-\d{2}$`), the preview sample, and the app labels. The tsc check that `EmailTemplateKey` equals the emitted entries must pass.

- [ ] **Step 4: Run to verify they pass** — same command, plus `pnpm --filter @ooc/app test -- email-catalog` and `pnpm -w tsc --noEmit` (or the repo's typecheck script). Expected: PASS.

- [ ] **Step 5: Commit** — `feat(notifications): supervision report e-mail template (OOC-177)`.

---

### Task 2: Attachments through the outbox, worker and provider

**Files:**
- Create: `packages/db/migrations/0093_outbox_attachment.sql` (+ snapshot/journal via Drizzle Kit) — `ALTER TABLE outbox ADD COLUMN attachment jsonb` (nullable)
- Modify: `packages/db/src/schema.ts` (`outbox.attachment`)
- Modify: `packages/notifications/src/NotificationProvider.ts`, `providers/BrevoNotificationProvider.ts`, `providers/LogNotificationProvider.ts`
- Modify: `apps/api/src/infra/persistence/notification/DrizzleOutboxRepository.ts` (`OutboxEmailRow.attachment`, read in `findById`)
- Modify: `apps/api/src/workers/deliverOutboxEmail.ts`, `apps/api/src/workers/send-email.worker.ts`, wiring in `apps/api/src/container.ts` / `app.ts`
- Create: `apps/api/src/documents/supervisionReport/SupervisionReportAttachmentResolver.ts`
- Test: `apps/api/src/tests/email-delivery.test.ts` (extend), `apps/api/src/tests/brevo-provider.test.ts` (or wherever Brevo is tested today — extend that file)

**Interfaces:**
- Produces:
  - `OutgoingEmail.attachments?: { fileName: string; content: Uint8Array }[]`
  - `export type OutboxAttachmentRef = { kind: "supervision_report"; reportId: string }` in `DrizzleOutboxRepository.ts`; `OutboxEmailRow.attachment: OutboxAttachmentRef | null` (an unknown shape in the column reads as a ref the resolver returns `null` for)
  - `export interface OutboxAttachmentResolver { resolve(ref: OutboxAttachmentRef): Promise<{ fileName: string; content: Uint8Array } | null> }` in `deliverOutboxEmail.ts`; `DeliverOutboxEmailDeps.attachments: OutboxAttachmentResolver`
  - `class SupervisionReportAttachmentResolver implements OutboxAttachmentResolver` — constructor `(reports: { byId(id: string): Promise<StoredReport | null> }, pdf: SupervisionReportPdf)`; renders one PDF at a time (a promise-chain mutex inside the instance). Task 3 adds `byId` to the report repository; until then the resolver takes the narrow interface above.

- [ ] **Step 1: Write the failing tests**
  - Brevo: `sendEmail({ ..., attachments: [{ fileName: "r.pdf", content: new Uint8Array([1,2,3]) }] })` posts `attachment: [{ name: "r.pdf", content: "AQID" }]`; without attachments the body has no `attachment` key.
  - `deliverOutboxEmail`:
    - row with `attachment` ref and a resolver returning a file → provider receives `attachments` with that file, outcome `sent`;
    - resolver returns `null` → `recordFailedAttempt(id, "attachment_missing", true)`, outcome `failed`, provider never called;
    - resolver throws `DocumentRenderUnavailableError` and not final attempt → `recordFailedAttempt(id, "attachment_render", false)` and the call throws (retry); on the final attempt → outcome `failed`;
    - row without attachment → resolver never called.
  - Resolver: two concurrent `resolve` calls → the second `pdf.render` starts only after the first resolves (fake renderer with a deferred).

- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @ooc/api test -- email-delivery brevo`. Expected: FAIL.

- [ ] **Step 3: Implement.** Migration via the repo's Drizzle Kit generate command (see `packages/db/CLAUDE.md`); the provider maps to base64 with `Buffer.from(content).toString("base64")`; the log provider logs file names and byte sizes only. In `deliverOutboxEmail`, resolve the attachment before `wordingFor`'s send, inside the existing error handling. The worker deps build `new SupervisionReportAttachmentResolver(repo, new SupervisionReportPdf(renderer))` from the same singletons the report routes use.

- [ ] **Step 4: Run to verify they pass** — same command plus `pnpm test:db` (migration on a clean DB). Expected: PASS.

- [ ] **Step 5: Commit** — `feat(api): e-mail attachments resolved by the send worker (OOC-177)`.

---

### Task 3: Send records, rules and use cases

**Files:**
- Create: `packages/db/migrations/0094_supervision_report_sends.sql` — table, index, grants and owner trigger copied from the `supervision_reports` block of `0091`
- Modify: `packages/db/src/schema.ts`, `packages/db/tests/privileges.test.ts`
- Create: `packages/domain/src/supervision/report/reportSends.ts`; export from `index.ts`
- Modify: `packages/domain/src/supervision/ports/ISupervisionReportRepository.ts`, `packages/domain/src/supervision/SupervisionReportUseCases.ts`, `packages/domain/src/supervision/errors.ts`
- Modify: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionReportRepository.ts`
- Modify: `packages/domain/src/identity/auditCatalog.ts` (`supervision_report.sent`, `supervision_report.proof_sent`)
- Test: `apps/api/src/tests/supervision-report-sends-domain.test.ts` (new), `apps/api/src/tests/supervision-report-usecases-domain.test.ts` (extend), `apps/api/src/infra/persistence/supervision/SupervisionReport.integration.test.ts` (extend)

**Table** `supervision_report_sends`: `id uuid pk`, `report_id uuid not null → supervision_reports(id) restrict`, `teacher_id uuid not null → teachers(id) restrict`, `month text not null` (same CHECK as `supervision_reports`), `recipient text not null`, `attempt integer not null check (attempt >= 1)`, `outbox_id uuid not null → outbox(id) restrict`, `sent_by_user_id text not null`, `created_at timestamptz not null default now()`. Unique `(report_id, lower(recipient), attempt)`; index `(month)`.

**Interfaces:**
- Produces (domain, `reportSends.ts`):
  - `export type ReportDelivery = "queued" | "sent" | "delivered" | "bounced" | "blocked" | "failed"`
  - `export function reportDeliveryOf(outboxStatus: "pending" | "sent" | "blocked" | "failed", deliveryStatus: EmailDeliveryStatus | null): ReportDelivery` — `pending`→`queued`; `failed`→`failed`; `blocked`→`blocked`; `sent` + null→`sent`; + `delivered`→`delivered`; + `soft_bounced`/`hard_bounced`→`bounced`; + `blocked`/`unsubscribed`→`blocked`.
  - `export const RETRYABLE_DELIVERIES: ReadonlySet<ReportDelivery>` = `bounced`, `blocked`, `failed`.
  - `export interface ReportSendRecord { reportId: string; version: number; recipient: string; attempt: number; sentAt: Date; sentByName: string | null; delivery: ReportDelivery }`
  - `export interface ReportSendState { last: ReportSendRecord | null; sameAsCurrent: boolean; neverSentCurrent: boolean; canRetry: boolean; nextAttempt: number }`
  - `export function reportSendStateOf(sends: ReportSendRecord[], current: { reportId: string; email: string | null } | null): ReportSendState` — `last` = newest by `sentAt` overall; the current pair compares e-mails trimmed and lowercased; `neverSentCurrent` = report and e-mail present and no send of the pair; `canRetry` = the pair's newest attempt is in `RETRYABLE_DELIVERIES`; `nextAttempt` = pair's max attempt + 1 (1 when none); `sameAsCurrent` = `last` is of the current pair.
- Produces (port additions):
  - `teacherContacts(ids: string[]): Promise<{ teacherId: string; personalEmail: string | null; active: boolean }[]>`
  - `monthSends(month: string): Promise<(ReportSendRecord & { teacherId: string })[]>` (delivery mapped by `reportDeliveryOf` in the repository)
  - `reportById(id: string): Promise<StoredReport | null>` (used by the Task 2 resolver)
  - `recordSends(input: { actorId: string; month: string; sends: { report: StoredReport; recipient: string; attempt: number }[]; audit: Record<string, unknown> }): Promise<number>` — one transaction: per send, insert the outbox row (`supervisionReportEmail`, `attachment` ref, `push_status` null) `ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`; only when a row came back, insert the send (`ON CONFLICT DO NOTHING`); then `audit_log` `supervision_report.sent` with `input.audit` only when ≥ 1 was inserted. Returns how many.
  - `recordProof(input: { actorId: string; month: string; to: string; reports: StoredReport[] }): Promise<number>` — outbox rows with `is_proof = true`, the attachment ref, `dedupe_key` `supervision_report_proof:<randomUUID>`; audit `supervision_report.proof_sent` `{ month, count }`.
- Produces (use cases, `SupervisionReportUseCases.ts`):
  - `SupervisionReportRow` gains `active: boolean`, `hasPersonalEmail: boolean`, `send: (ReportSendState & {})` — the API shapes it (Task 4).
  - `SendSupervisionReportsUseCase.run({ actorId, month }): Promise<{ sent: number; withoutEmail: number; stale: number }>` — month must have ended (`SupervisionReportMonthOpenError`); for each teacher's latest report: no e-mail → counted in `withoutEmail`; `neverSentCurrent` → attempt 1; everything else skipped (no retries in the lot). Audit `{ month, count, withoutEmail }`.
  - `SendSupervisionReportUseCase.run({ actorId, teacherId, month }): Promise<{ attempt: number }>` — reads the latest report at call time; none → existing `SupervisionReportNotFoundError`; no e-mail → `SupervisionReportTeacherWithoutEmailError` (422 `supervision_report.teacher_without_email`); `neverSentCurrent` or `canRetry` → `nextAttempt`; else `SupervisionReportAlreadySentError` (409 `supervision_report.already_sent`); `recordSends` returning 0 (lost a race) → also `already_sent`. Audit `{ teacherId, month, version, attempt }`.
  - `SendSupervisionReportProofUseCase.run({ actorId, actorEmail, month }): Promise<{ sent: number }>` — the first 3 latest reports of the month ordered by teacher name; none → `SupervisionReportNotFoundError`.

- [ ] **Step 1: Write the failing tests**
  - Domain `reportSendStateOf`: no sends → `neverSentCurrent: true, nextAttempt: 1`; delivered send of the pair → `canRetry: false, neverSentCurrent: false`; bounced attempt 1 → `canRetry: true, nextAttempt: 2`; send of version 1, current version 2 → `neverSentCurrent: true, sameAsCurrent: false`; send to `ana@old.com`, current `Ana@New.com` → `neverSentCurrent: true`; send to `ANA@mail.com`, current ` ana@mail.com ` → same pair; `email: null` → `neverSentCurrent: false, canRetry: false`. `reportDeliveryOf` table as above.
  - Use cases (fake repo): lot skips without-email, inactive teacher is sent, already-sent pair skipped, retryable pair NOT retried; individual send on a queued send → `SupervisionReportAlreadySentError`; on a blocked send → attempt 2; report remade after listing → the send uses the newest `StoredReport`; open month → `SupervisionReportMonthOpenError`; proof sends at most 3, to `actorEmail`.
  - Integration: `recordSends` twice concurrently with the same input → one outbox row and one send per teacher, total 1; the outbox row has `attachment = { kind: "supervision_report", reportId }` and `is_proof = false`; `monthSends` maps an outbox `hard_bounced` row to `bounced`. `privileges.test.ts`: UPDATE/DELETE on `supervision_report_sends` refused.

- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @ooc/api test -- supervision-report-sends supervision-report-usecases` and `pnpm test:api:db -- SupervisionReport` and `pnpm test:db -- privileges`. Expected: FAIL.

- [ ] **Step 3: Implement** the migration, the pure module, port, repository, errors (register them where `supervision_report.*` errors are mapped to HTTP today), use cases and the audit catalog entries. Wire `reportById` into the Task 2 resolver in `container.ts`.

- [ ] **Step 4: Run to verify they pass** — the same commands plus `apps/api/src/tests/audit-catalog.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit** — `feat(api): supervision report send records and rules (OOC-177)`.

---

### Task 4: Routes and permission

**Files:**
- Modify: `apps/api/src/http/supervision/SupervisionReportRoutes.ts`, route registration in `apps/api/src/app.ts`, `apps/api/src/container.ts`
- Modify: `packages/domain/src/identity/permissionCatalog.ts`
- Modify: `apps/api/src/shared/http/rateLimit.ts` (`supervisionReportProof: { name: "supervision-report-proof", by: "user", limit: 10, windowSeconds: 60 * MINUTE }`)
- Modify: `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` (permission label)
- Test: `apps/api/src/tests/supervision-report-routes.test.ts` (extend); `permission-catalog.test.ts` and `apps/app/src/lib/backoffice/permission-matrix.test.ts` must pass

**Interfaces:**
- Consumes: Task 3 use cases.
- Produces:
  - `GET /supervision/reports?month=` rows gain `active: boolean`, `hasPersonalEmail: boolean`, `send: { last: { version, attempt, sentAt (ISO), sentByName, delivery } | null; sameAsCurrent; neverSentCurrent; canRetry }`; the view gains `canSend: boolean` (the session has `supervision.reports_send`, read like other handlers read session permissions — `staffAccess.permissionsOf`). No e-mail address in the response.
  - `POST /supervision/reports/send` `{ month }` → 200 `{ sent, withoutEmail, stale }`; `.can("supervision.reports_send")`.
  - `POST /supervision/reports/:teacherId/:month/send` → 200 `{ attempt }`; 404 / 409 / 422 per Task 3.
  - `POST /supervision/reports/proof` `{ month }` → 202 `{ sent }`; `.can("supervision.reports_send")`, `.rateLimit(RATE_LIMITS.staff, RATE_LIMITS.supervisionReportProof)`; `actorEmail` from the session user.

- [ ] **Step 1: Write the failing tests** — for each new route: 403 for `analyst` and for a role with only `supervision.reports`; 200/202 for `academic_supervisor`; 409 `supervision_report.already_sent` and 422 `supervision_report.teacher_without_email` mapped; the list response never contains `@`.
- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @ooc/api test -- supervision-report-routes permission-catalog`. Expected: FAIL.
- [ ] **Step 3: Implement** the routes in the existing file's style, the permission entry and label, the rate limit.
- [ ] **Step 4: Run to verify they pass** — same command plus `pnpm --filter @ooc/app test -- permission-matrix`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(api): send supervision reports by e-mail (OOC-177)`.

---

### Task 5: The *Envío* column in the Reportes tab

**Files:**
- Modify: `apps/app/src/lib/backoffice/supervision-reports-shared.ts` (+ `.test.ts`), `supervision-reports-client.ts`
- Modify: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/reports/page.tsx`, `reports-table.tsx`
- Modify: `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json`

**Interfaces:**
- Consumes: Task 4 response.
- Produces:
  - `export type SendState = "no_report" | "without_email" | "unsent" | "new_version" | "email_changed" | "sent"` and `export function sendStateOf(row: SupervisionReportRowView): SendState` — no report → `no_report`; no e-mail → `without_email`; `last` null → `unsent`; `neverSentCurrent` and `last.version !== row.report.version` → `new_version`; `neverSentCurrent` otherwise → `email_changed`; else `sent` (the delivery label and `canRetry` decide the button).
  - Client: `sendSupervisionReports(month): Promise<Result<{ sent: number; withoutEmail: number; stale: number }>>`, `sendSupervisionReport(teacherId, month): Promise<Result<{ attempt: number }>>`, `sendSupervisionReportProof(month): Promise<Result<{ sent: number }>>`; `reportErrorOf` learns `already_sent` and `teacher_without_email`.

- [ ] **Step 1: Write the failing tests** — `supervision-reports-shared.test.ts`: one case per `SendState` branch above.
- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @ooc/app test -- supervision-reports-shared`. Expected: FAIL.
- [ ] **Step 3: Implement** the column per the spec's sketch: state text plus delivery (`queued`/`sent`/`delivered`/`bounced`/`blocked`/`failed`) and date; *Fuera del cuadro* badge when `!active`; *Sin correo personal* links to the teacher's file in the backoffice; per-row *Enviar* (`unsent`/`new_version`/`email_changed`) or *Reenviar* (`canRetry`); footer buttons *Enviar prueba a mí* and *Enviar reportes del mes (n)* where `n` counts rows with a report, an e-mail and `neverSentCurrent`; the lot's confirmation states how many go, how many lack e-mail, how many are stale and how many are out of the board; *Rehacer*'s confirmation adds "ya enviado — la versión nueva queda sin enviar" when `last` is of the current version. Without `canSend`, no send buttons, the column stays. (?) on the column, each state and both buttons (skill `screen-help`). Mobile rules from `apps/app/CLAUDE.md`.
- [ ] **Step 4: Run to verify they pass** — same command, `pnpm --filter @ooc/app lint` and the app typecheck. Then check in the browser with the `preview` skill as `academic_supervisor` (flag `backoffice.supervision` on): generate a past month, send the lot, see the rows go *Enviado*, send a proof. Expected: PASS and the screen behaves as described.
- [ ] **Step 5: Commit** — `feat(app): send supervision reports from the Reportes tab (OOC-177)`.

---

### Task 6: Documentation

**Files:** `CLAUDE.md` (§1 supervision item: OOC-177 built; §5 e-mail count to 36 with `supervision_report`; §6 append-only list gets `supervision_report_sends` (`0094`); §8 OOC-162 paragraph: `supervision.reports_send` live), `apps/api/CLAUDE.md` (Notificações: attachment reference resolved by the worker, one render at a time; Supervisão: the send rules, routes, audit), `packages/db/CLAUDE.md` (`0093`, `0094`), `docs/ROADMAP.md` (Estado), `apps/app/README.md` (Estado por tela), the spec's Estado line.

- [ ] **Step 1:** Update each file; the decisions "a confirmar com o dono" from the spec go with the §1 text.
- [ ] **Step 2:** `pnpm lint` and the full `pnpm --filter @ooc/api test`, `pnpm --filter @ooc/app test`. Expected: PASS.
- [ ] **Step 3: Commit** — `docs: supervision report e-mail (OOC-177)`.
