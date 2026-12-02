# Pirâmide de risco mensal (OOC-214) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Calcular a pirâmide de risco mensal de cada docente a partir das supervisões e incidências, com ajuste manual, fechamento à mão que congela o mês, e parâmetros editáveis.

**Architecture:** Função pura no domínio (`riskPyramid.ts`) faz toda a regra, em inteiros. Um repositório Drizzle lê as entradas do mês e grava ajustes e fechamentos (append-only, lock consultivo por mês); use cases em `SupervisionRiskUseCases.ts`; rotas em `SupervisionRiskRoutes.ts`. No app, a aba *Pirámide* e o bloco *Reglas de la pirámide* em Configuración.

**Tech Stack:** TypeScript, Fastify + zod (`RouteBuilder`), Drizzle + Postgres, vitest, Next.js App Router + next-intl.

**Spec:** `docs/superpowers/specs/2026-12-01-supervision-risk-pyramid-design.md` — leia antes de qualquer tarefa; a regra do cálculo está lá, não repetida aqui.

## Global Constraints

- Código, commits, branch, comentários em inglês; conversa e docs internas em português (`CLAUDE.md` §4, §9).
- Zero string de UI em `.ts`/`.tsx`: todo texto em `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json`, mesma estrutura de chaves; enum nunca aparece na tela.
- Número de regra nunca constante no código: os 15 parâmetros vêm de `platform_settings`; `DEFAULT_RISK_RULES` só existe para a migration/testes e tem de bater com os defaults do schema.
- Fatores e média do Destacado em **centésimos inteiros** (`60`, `167`, `485`); nenhuma comparação de limite em float.
- Tabelas novas append-only levam **REVOKE e trigger** `forbid_history_rewrite()` (`packages/db/CLAUDE.md`), e entram em `packages/db/tests/privileges.test.ts` nas duas seções (grant e trigger).
- `audit_log` só com ids e nomes de campos, nunca nível, motivo ou valor.
- Toda rota nova declara `.can(...)`; permissão nova entra no `permissionCatalog.ts` com rótulo nos três locales **no mesmo PR** (`permission-catalog.test.ts`, `permission-matrix.test.ts`).
- Toda ação de bitácora nova entra em `packages/domain/src/identity/auditCatalog.ts` (`audit-catalog.test.ts`).
- Mês é `YYYY-MM`, dia em Lima (`limaDayAndHour` de `packages/domain/src/renewal/courseEndingRenewal.ts`).
- Docente demo (`teachers.is_demo`) fica fora; supervisões e incidências com `deleted_at` ficam fora.
- Trabalhar no worktree `/home/miguel/projects/only-one-coin-ooc-214`, branch `feat/ooc-214-risk-pyramid`. Testes de banco: memória `local-postgres-podman-netns` (rodar no netns do container, banco descartável).
- Dois PRs: **PR 1** = Tasks 1–6 (domínio, dados, API, docs); **PR 2** = Tasks 7–9 (telas, docs).

## Review Focus

1. Mês sem nenhuma supervisão nem incidência — `GET` devolve `rows: []` e contagens zeradas; fechar grava o mês com zero resultados (Task 4 e 5).
2. Supervisão de uma versão de formulário sem a chave `respectCriterionKey` — não dispara grave nem quebra (Task 1).
3. Ajuste para docente que só tem incidência (sem supervisão) — é linha do mês, aceita ajuste; média 0, sem Destacado (Task 1 e 4).
4. Ajuste concorrente com o fechamento — depois do fechamento o ajuste recebe 409, e o resultado congelado contém o último ajuste aceito antes (Task 3).
5. Parâmetros com `low ≥ medium` ou `medium ≥ high`, ou chave de critério que não existe no formulário vigente — 422 com o campo, banco intocado (Task 1 e 4); a tela mostra o erro no campo (Task 9).

---

## PR 1 — domínio, dados e API

### Task 1: Regra da pirâmide no domínio

**Files:**
- Create: `packages/domain/src/supervision/riskPyramid.ts`
- Modify: `packages/domain/src/supervision/errors.ts` (erros da pirâmide), `packages/domain/src/index.ts` (exports)
- Test: `apps/api/src/tests/supervision-risk-domain.test.ts` (os testes de domínio do módulo vivem em `apps/api/src/tests`, como `supervision-incident-domain.test.ts`)

**Interfaces — Produces:**

```ts
export const RISK_LEVELS = ["standout", "none", "low", "medium", "high"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_TRENDS = ["insufficient", "improved", "stable", "worsened"] as const;
export type RiskTrend = (typeof RISK_TRENDS)[number];
export type RiskCalcNote = "grave" | "lowered" | null;
/** high 4 · medium 3 · low 2 · none 1 · standout 0 — for sorting and counting. */
export function riskRank(level: RiskLevel): number;

export interface RiskRules {
  scoreThreshold: number; lateModeratePoints: number; lateMajorPoints: number; followUpPoints: number;
  lowPoints: number; mediumPoints: number; highPoints: number;
  respectCriterionKey: string; respectGraveScore: number;
  trendMinSupervisions: number; trendImprovedFactor: number; trendWorsenedFactor: number; // hundredths
  lowerIfImproved: boolean;
  standoutMinSupervisions: number; standoutMinAverage: number; // hundredths
}
export const DEFAULT_RISK_RULES: RiskRules; // 3,1,2,2,5,10,20,"E3",2,4,60,167,true,2,485
/** [min, max] per numeric field — the spec's table; mirrored by the migration CHECKs. */
export const RISK_RULE_BOUNDS: Record<Exclude<keyof RiskRules, "respectCriterionKey" | "lowerIfImproved">, readonly [number, number]>;
/** Integers within bounds, low < medium < high, key trimmed 1–20 chars and one of `criterionKeys`. Throws SupervisionRiskRulesInvalidError({ path }). */
export function normalizeRiskRules(rules: RiskRules, criterionKeys: readonly string[]): RiskRules;
export function changedRiskRules(before: RiskRules, after: RiskRules): (keyof RiskRules)[];

export interface RiskSupervisionInput {
  teacherId: string; sessionDate: string; createdAt: Date;
  arrival: SupervisionArrival; requiresFollowUp: boolean;
  scores: Record<string, number>;
  /** The criteria of its form version, in form order (for labels and tie order). */
  criteria: { key: string; label: string }[];
}
export interface RiskIncidentInput { teacherId: string; points: number; grave: boolean }
export interface RiskTeacher { teacherId: string; teacherName: string }
export type RiskFailure = { kind: "criterion"; key: string; label: string; count: number } | { kind: "late"; count: number };
export interface RiskAdjustment { teacherId: string; level: RiskLevel | null; reason: string; createdAt: Date; createdByName: string | null }

export interface RiskRow {
  teacherId: string; teacherName: string;
  supervisionCount: number; scoreSum: number; scoreCount: number;
  supervisionPoints: number; incidentPoints: number; totalPoints: number;
  grave: boolean; trend: RiskTrend; calcNote: RiskCalcNote; autoLevel: RiskLevel;
  topFailures: RiskFailure[];
  adjustedLevel: RiskLevel | null; adjustmentReason: string | null; finalLevel: RiskLevel;
}
export interface RiskMonthSnapshot {
  teachers: RiskTeacher[]; supervisions: RiskSupervisionInput[]; incidents: RiskIncidentInput[];
  /** Latest per teacher. */ adjustments: RiskAdjustment[]; rules: RiskRules;
}
/** One row per teacher with a supervision or incident; sorted finalLevel rank desc, total desc, name (localeCompare "es"). */
export function computeRiskMonth(snapshot: RiskMonthSnapshot): RiskRow[];
export function supervisionRiskPoints(s: RiskSupervisionInput, rules: RiskRules): number;

export const RISK_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export function previousMonth(month: string): string;
export function limaMonth(now: Date): string;
export const MAX_RISK_REASON_LENGTH = 1000;
```

Erros novos em `errors.ts` (padrão dos existentes):
`SupervisionRiskRulesInvalidError` (Unable, `supervision.risk_rules_invalid`, `path` obrigatório) · `SupervisionRiskMonthInvalidError` (Unable, `supervision.risk_month_invalid`, path `month`) · `SupervisionRiskMonthNotClosableError` (Unable, `supervision.risk_month_not_closable`) · `SupervisionRiskMonthClosedError` (Conflict, `supervision.risk_month_closed`) · `SupervisionRiskTeacherNotInMonthError` (NotFound, `supervision.risk_teacher_not_in_month`) · `SupervisionRiskFieldInvalidError` (Unable, `supervision.risk_field_invalid`, `path`).

- [ ] **Step 1: Write the failing tests** in `supervision-risk-domain.test.ts`. Builder `sup({ scores, arrival, requiresFollowUp, sessionDate, createdAt })` com todas as 15 chaves da versão 2027 (A1…E4) em 5 por padrão. Casos (nomes = o que asserem):
  - `supervisionRiskPoints`: nota 3→1, 2→2, 1→3, 4 e 5→0 (uma nota baixa por vez); `late_moderate` +1, `late_major` +2, `late_minor`/`on_time`/`early` +0; follow-up +2.
  - total soma incidências; incidência `grave` → `grave: true`, `autoLevel: "high"`, `calcNote: "grave"` mesmo com total 0.
  - `E3 = 2` → grave; `E3 = 3` → não grave (só 1 ponto); supervisão cujo `scores` não tem `E3` → não grave, sem erro.
  - limites: total 4 → `none`, 5 → `low`, 9 → `low`, 10 → `medium`, 19 → `medium`, 20 → `high`.
  - Destacado: 2 supervisões todas 5 → `standout`; 1 supervisão → `none`; total 1 → não `standout`; média exata 4,85 (4 supervisões = 60 notas só de 4 e 5, soma 291) → `standout`; soma 290 (4,833…) → `none`; incidência GRAVE + notas 5 → `high`, nunca `standout`.
  - tendência: 3 supervisões → `insufficient`; 4 com pontos `[4,4,0,0]` → `improved`; `[0,0,2,2]` → `worsened` (`a = 0`, `b ≥ 1`); `[0,0,0,0]` → `stable`; 5 supervisões dividem `h = 2` / 3; fronteira `b = 0,6a` exata (`[5,5,3,3]`) → `improved`; `b = 1,67a`… usar `[3,3,5,5]` não cruza (b=5 < 5,01) → `stable` e `[3,3,6,6]` → `worsened`; ordem por `sessionDate` e depois `createdAt` (entrada embaralhada dá o mesmo resultado).
  - `lowerIfImproved`: `improved` com total 10 → `low`, `calcNote: "lowered"`; com a regra desligada → `medium`; `improved` em `none` fica `none`; com grave não desce.
  - docente só com incidência: `supervisionCount 0`, `scoreCount 0`, nunca `standout`.
  - `topFailures`: no máximo 3, ordem por contagem, empate pela ordem do formulário, `late` por último no empate; `late_minor` não conta.
  - ajuste: `adjustedLevel`/`finalLevel` seguem o ajuste; ajuste com `level: null` → `finalLevel = autoLevel`, `adjustedLevel: null`.
  - ordenação das linhas por `finalLevel` (rank), depois total, depois nome.
  - `normalizeRiskRules`: `DEFAULT_RISK_RULES` passa; `lowPoints 10, mediumPoints 10` → erro `path: "mediumPoints"`; `standoutMinAverage 501` → `path: "standoutMinAverage"`; `1.5` → erro; chave `"Z9"` fora de `criterionKeys` → `path: "respectCriterionKey"`.
  - `previousMonth("2026-01") === "2025-12"`; `limaMonth(new Date("2026-12-01T04:00:00Z")) === "2026-11"`.

- [ ] **Step 2: Run** `pnpm --filter @ooc/api exec vitest run src/tests/supervision-risk-domain.test.ts` — Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implement `riskPyramid.ts`** seguindo a seção "Regra do cálculo" do spec. Comparações inteiras exatamente como o spec escreve (`100 × somaB × h ≤ improved × somaA × (n − h)` com `somaA > 0`; `worsened`: `somaB ≥ n − h` e `100 × somaB × h ≥ worsened × somaA × (n − h)`; média: `100 × scoreSum ≥ standoutMinAverage × scoreCount`). `limaMonth` = os 7 primeiros caracteres de `limaDayAndHour(now).day`. Exportar tudo por `index.ts`.

- [ ] **Step 4: Run** o mesmo comando — Expected: PASS. Depois `pnpm typecheck:domain` — sem erros.

- [ ] **Step 5: Commit** `feat(domain): risk pyramid rule (OOC-214)`.

### Task 2: Schema e migration

**Files:**
- Modify: `packages/db/src/schema.ts` (15 colunas em `platformSettings`; tabelas `supervisionRiskAdjustments`, `supervisionRiskMonths`, `supervisionRiskResults` ao lado de `supervisionIncidents`)
- Create: `packages/db/migrations/0090_supervision_risk.sql` (gerada por `pnpm --filter @ooc/db exec drizzle-kit generate --name supervision_risk`, depois acrescida à mão), snapshot e journal gerados
- Modify: `packages/db/tests/privileges.test.ts`
- Modify: `packages/db/CLAUDE.md` (linha `0090`)

**Interfaces — Produces:** tabelas e colunas com os nomes do spec ("Parâmetros" e "Dados"); exports Drizzle `supervisionRiskAdjustments`, `supervisionRiskMonths`, `supervisionRiskResults`; colunas camelCase em `platformSettings` com o mesmo nome dos campos de `RiskRules` prefixados por `risk` (`riskScoreThreshold`, …, `riskStandoutMinAverage`).

- [ ] **Step 1: Write the failing privilege tests** — em `privileges.test.ts`, nas seções de grant e de trigger, `refuses UPDATE`/`refuses DELETE` para `supervision_risk_adjustments`, `supervision_risk_months` e `supervision_risk_results` (no padrão de `supervision_forms`), e `blocks TRUNCATE … cascade` para `supervision_risk_months` (tem FK entrando).

- [ ] **Step 2: Run** `pnpm test:db` no netns com um banco descartável migrado — Expected: FAIL (tabelas não existem).

- [ ] **Step 3: Edit the schema** — colunas `platform_settings` `NOT NULL` com default e CHECK por faixa do spec (um CHECK por coluna, nome `platform_settings_<coluna>_check`) mais `platform_settings_risk_points_order_check` (`low < medium < high`). Tabelas: `level`/`auto_level`/`adjusted_level`/`final_level` como `text` com CHECK nos cinco valores (`adjusted`/`level` aceitam nulo); `trend` com CHECK nos quatro; `calc_note` nulo ou `grave`/`lowered`; `month` `char(7)` com CHECK `~ '^\d{4}-(0[1-9]|1[0-2])$'`; `reason` CHECK `length between 1 and 1000`; `created_at` só (append-only, sem `timestamps()`); único `supervision_risk_months_month_uidx`; único `(month_id, teacher_id)` em resultados; índice `supervision_risk_adjustments_month_teacher_idx (month, teacher_id, created_at)`. FKs para `teachers` e `supervision_risk_months` `ON DELETE restrict`.

- [ ] **Step 4: Generate the migration** e acrescentar à mão, como a `0089`: FKs para `"user"` (`created_by_user_id`, `closed_by_user_id`), `REVOKE UPDATE, DELETE` das três tabelas para `ooc_app` e um trigger `<tabela>_append_only` `BEFORE UPDATE OR DELETE OR TRUNCATE … EXECUTE FUNCTION forbid_history_rewrite()` em cada uma. Conferir o `when` do journal (`packages/db/CLAUDE.md`).

- [ ] **Step 5: Run** `pnpm test:db` (inclui `journal.test.ts` e `soft-delete.test.ts`) — Expected: PASS. `pnpm typecheck:db` limpo.

- [ ] **Step 6: Commit** `feat(db): risk pyramid rules and tables (OOC-214)`.

### Task 3: Repositório

**Files:**
- Create: `packages/domain/src/supervision/ports/ISupervisionRiskRepository.ts`
- Create: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionRiskRepository.ts`
- Test: `apps/api/src/infra/persistence/supervision/SupervisionRisk.integration.test.ts`

**Interfaces:**
- Consumes: tipos da Task 1, tabelas da Task 2, `monthRange` (`./monthRange.js`).
- Produces:

```ts
export interface RiskClosedMonth {
  month: string; closedAt: Date; closedByName: string | null; rules: RiskRules; rows: RiskRow[];
}
export interface ISupervisionRiskRepository {
  rules(): Promise<RiskRules>;
  /** Criterion keys of the newest form version — what respectCriterionKey may name. */
  currentCriteria(): Promise<{ key: string; label: string }[]>;
  updateRules(input: { actorId: string; rules: RiskRules; changed: string[] }): Promise<void>;
  /** Live (not closed) inputs of the month, with the latest adjustment per teacher and today's rules. */
  snapshot(month: string): Promise<RiskMonthSnapshot>;
  closedMonth(month: string): Promise<RiskClosedMonth | null>;
  adjustmentHistory(month: string, teacherId: string): Promise<RiskAdjustment[]>; // newest first
  /** Under the month's advisory lock; SupervisionRiskMonthClosedError when closed. Audits `supervision.risk_adjusted`. */
  adjust(input: { actorId: string; month: string; teacherId: string; level: RiskLevel | null; reason: string }): Promise<void>;
  /** Under the lock: re-checks closed, reads the snapshot in the same transaction, stores compute(snapshot). Audits `supervision.risk_month_closed`. */
  close(input: { actorId: string; month: string; compute: (s: RiskMonthSnapshot) => RiskRow[] }): Promise<{ teachers: number }>;
  /** Records of a closed month created, updated or retired after closedAt (spec, "Fechar o mês"). */
  lateRecords(month: string, closedAt: Date): Promise<number>;
}
```

- [ ] **Step 1: Write the failing integration tests** (padrão de `SupervisionIncident.integration.test.ts` para semear docente, sub-turma, supervisão e incidência):
  - `snapshot` traz só supervisões com `session_date` no mês e incidências com `incident_date` no mês; exclui `deleted_at` e docente `is_demo`; `criteria` vem da versão do formulário da supervisão, na ordem dos grupos.
  - `snapshot.adjustments` traz só o mais novo por docente.
  - `close` grava mês e linhas (com o ajuste vigente e `rules` iguais às de hoje); um segundo `close` → `SupervisionRiskMonthClosedError`; mês vazio fecha com `teachers: 0`.
  - `adjust` depois de `close` → `SupervisionRiskMonthClosedError`.
  - `closedMonth` devolve as linhas gravadas; mudar `updateRules` depois não muda `closedMonth(...).rules`.
  - `lateRecords` conta supervisão criada e incidência aposentada depois do `closedAt`, e não conta as de antes.
  - `updateRules` grava e `rules()` lê de volta; o `audit_log` tem `supervision.risk_rules_updated` com `{ fields }`.

- [ ] **Step 2: Run** `pnpm test:api:db -- SupervisionRisk` no netns — Expected: FAIL.

- [ ] **Step 3: Implement** o repositório. Lock: `select pg_advisory_xact_lock(hashtext('supervision_risk:' || $month))` no início das transações de `adjust` e `close`. `closedByName`/`createdByName` pelo subselect em `"user"` como no repositório de incidências. `top_failures` gravado como jsonb do `RiskFailure[]`. Auditorias: `supervision.risk_adjusted` `{ month, teacherId }`, `supervision.risk_month_closed` `{ month, teachers }`, `supervision.risk_rules_updated` `{ fields }`, `targetId` = o id da linha inserida (ajuste, mês) ou nulo (regras).

- [ ] **Step 4: Run** de novo — Expected: PASS.

- [ ] **Step 5: Commit** `feat(api): risk pyramid repository (OOC-214)`.

### Task 4: Use cases

**Files:**
- Create: `packages/domain/src/supervision/SupervisionRiskUseCases.ts`
- Modify: `packages/domain/src/index.ts`, `packages/domain/src/identity/auditCatalog.ts` (as três ações)
- Test: `apps/api/src/tests/supervision-risk-usecases.test.ts` (repositório em memória/fake)

**Interfaces — Produces** (todas `extends BaseUseCase`, relógio injetável `now: () => Date` como em `RecordIncidentUseCase`):

```ts
export interface RiskRowView extends RiskRow { previousLevel: RiskLevel | null; previousProvisional: boolean }
export interface RiskMonthView {
  month: string;
  closed: { closedAt: Date; closedByName: string | null } | null;
  lateRecords: number; // 0 when open
  levelCounts: Record<RiskLevel, number>;
  rows: RiskRowView[];
}
GetRiskMonthUseCase.run({ month?: string }): Promise<RiskMonthView>        // default previousMonth(limaMonth(now))
AdjustRiskLevelUseCase.run({ actorId, month, teacherId, level: RiskLevel | null, reason }): Promise<void>
ListRiskAdjustmentsUseCase.run({ month, teacherId }): Promise<RiskAdjustment[]>
CloseRiskMonthUseCase.run({ actorId, month }): Promise<{ teachers: number }>
GetRiskRulesUseCase.run(): Promise<{ rules: RiskRules; criteria: { key: string; label: string }[] }>
UpdateRiskRulesUseCase.run({ actorId, rules }): Promise<RiskRules>
```

- [ ] **Step 1: Write the failing tests:**
  - mês inválido (`"2026-13"`) ou depois do mês atual em Lima → `SupervisionRiskMonthInvalidError` em Get, Adjust e Close.
  - Get de mês aberto calcula do `snapshot`; de mês fechado lê `closedMonth` e `lateRecords`; `levelCounts` conta `finalLevel` com zeros nos cinco.
  - `previousLevel`: anterior fechado → nível final gravado, `previousProvisional: false`; anterior aberto → calculado ao vivo, `true`; docente ausente no anterior → `null`.
  - Adjust: motivo vazio/só espaço ou > 1000 → `SupervisionRiskFieldInvalidError({ path: "reason" })`; docente sem linha no mês → `SupervisionRiskTeacherNotInMonthError`; motivo gravado aparado; aceita o mês atual.
  - Close: mês atual → `SupervisionRiskMonthNotClosableError`; mês anterior chama `close` com `compute = computeRiskMonth`.
  - UpdateRules: normaliza com as chaves de `currentCriteria()`; sem mudança não grava; com mudança passa `changed`.
  - `auditCatalog` tem as três ações (o `audit-catalog.test.ts` existente cobre a varredura).

- [ ] **Step 2: Run** `pnpm --filter @ooc/api exec vitest run src/tests/supervision-risk-usecases.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS; `pnpm typecheck:domain`.
- [ ] **Step 5: Commit** `feat(domain): risk pyramid use cases (OOC-214)`.

### Task 5: Rotas, permissão e container

**Files:**
- Create: `apps/api/src/http/supervision/SupervisionRiskRoutes.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/container.ts` (`useCases.supervision.risk.{month, adjust, adjustments, close, rules, updateRules}`)
- Modify: `packages/domain/src/identity/permissionCatalog.ts` (`supervision.metrics`, `area: "supervision"`, `access: "view"`, `defaultRoles: ["master", "admin", "academic_supervisor", "analyst"]`)
- Modify: `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` → `bo.permissions.capability.supervision.metrics` (rótulo: es "Ver la pirámide de riesgo", pt "Ver a pirâmide de risco", en "View the risk pyramid")
- Test: `apps/api/src/tests/supervision-risk-routes.test.ts`

**Interfaces:** rotas exatamente como a tabela "Rotas" do spec; `:month` validado por `RISK_MONTH` (400 do zod fora do formato); corpo do ajuste `{ level: z.enum(RISK_LEVELS).nullable(), reason: z.string().max(MAX_RISK_REASON_LENGTH * 2) }`; corpo das regras = `RiskRules` com `z.number()` (a validação de faixa é do domínio). Respostas com datas em ISO 8601. `POST …/close` → `200 { teachers }`; ajuste → `204`.

- [ ] **Step 1: Write the failing route tests** (padrão `supervision-incident-routes.test.ts`): para cada rota, `teacher`, `sales` e `billing` → 403; `analyst` → 200 nas de leitura e 403 em ajuste/fechar/PUT regras; `academic_supervisor` → passa em todas (use cases mockados); 409 do mês fechado e 422 das regras viram a resposta de erro padrão com `reason`.
- [ ] **Step 2: Run** `pnpm --filter @ooc/api exec vitest run src/tests/supervision-risk-routes.test.ts src/tests/permission-catalog.test.ts` e `pnpm --filter @ooc/app exec vitest run src/lib/backoffice/permission-matrix.test.ts` — FAIL.
- [ ] **Step 3: Implement** rotas, registro em `app.ts` (bloco "Supervision risk pyramid (OOC-214)") e container.
- [ ] **Step 4: Run** os mesmos e `pnpm test:api`, `pnpm typecheck:api`, `pnpm lint` — PASS.
- [ ] **Step 5: Commit** `feat(api): risk pyramid routes (OOC-214)`.

### Task 6: Docs do PR 1

**Files:** `CLAUDE.md` (§1 item novo da pirâmide no bloco do Módulo de Supervisión, com as decisões e o "a confirmar"; §6 lista append-only com as três tabelas e `0090`; §8 "Perfis do Módulo de Supervisión": `supervision.metrics` nasceu), `apps/api/CLAUDE.md` ("Supervisão de aula": subseção da pirâmide — lock, fechamento, `lateRecords`), `docs/ROADMAP.md` (linha OOC-214 🟡 em PR; corrigir as linhas atrasadas da OOC-168/169/172/173 para no ar).

- [ ] **Step 1:** Escrever as três docs.
- [ ] **Step 2:** `git diff --stat` mostra só docs; commit `docs: risk pyramid (OOC-214)`.
- [ ] **Step 3:** Abrir o PR 1 (inglês, rodapé de atribuição) e linkar.

---

## PR 2 — telas

### Task 7: Camada de dados do app

**Files:**
- Create: `apps/app/src/lib/backoffice/supervision-risk-shared.ts`, `supervision-risk.ts` (leituras no servidor, `null` = falha), `supervision-risk-client.ts` (escritas pelo proxy `/api/v1`)
- Modify: `apps/app/src/lib/backoffice/permissions.ts` (`canViewSupervisionMetrics` → `supervision.metrics`; `canEditAllSupervisions` → `supervision.edit_all`, se ainda não existir)
- Test: `apps/app/src/lib/backoffice/supervision-risk-shared.test.ts`

**Interfaces — Produces:**

```ts
// shared
export type RiskLevel = 'standout' | 'none' | 'low' | 'medium' | 'high'  // + RiskTrend, RiskCalcNote, RiskFailure, RiskRowView, RiskMonthView (datas como string), RiskRules
export type RiskRulesForm = Record<keyof RiskRules, string | boolean> // factors/average as "0,60" | "1,67" | "4,85" decimals
export function rulesToForm(rules: RiskRules): RiskRulesForm
export function formToRules(form: RiskRulesForm): { ok: true; rules: RiskRules } | { ok: false; field: keyof RiskRules }
export type RiskErrorKey = 'month_closed' | 'not_closable' | 'not_in_month' | 'reason_invalid' | 'rules_invalid' | 'failed'
export function riskErrorOf(reason: string | undefined): RiskErrorKey
// server
getRiskMonth(month?: string): Promise<RiskMonthView | null>
getRiskRules(): Promise<{ rules: RiskRules; criteria: { key: string; label: string }[] } | null>
getRiskAdjustments(month: string, teacherId: string): Promise<RiskAdjustment[] | null>
// client
adjustRiskLevel(month, teacherId, body: { level: RiskLevel | null; reason: string }): Promise<{ ok: true } | { ok: false; error: RiskErrorKey; field?: string }>
closeRiskMonth(month): Promise<{ ok: true; teachers: number } | { ok: false; error: RiskErrorKey }>
updateRiskRules(rules: RiskRules): Promise<{ ok: true; rules: RiskRules } | { ok: false; error: RiskErrorKey; field?: string }>
```

- [ ] **Step 1: Write the failing tests:** `rulesToForm(DEFAULT)` dá `"0,60"`, `"1,67"`, `"4,85"`; `formToRules` aceita vírgula e ponto (`"4.85"` → 485), recusa `"4,855"` (mais de 2 casas) com o campo, recusa `low ≥ medium` com `field: "mediumPoints"`; `riskErrorOf("supervision.risk_month_closed") === "month_closed"`, desconhecido → `"failed"`.
- [ ] **Step 2: Run** `pnpm --filter @ooc/app exec vitest run src/lib/backoffice/supervision-risk-shared.test.ts` — FAIL.
- [ ] **Step 3: Implement** (padrão `supervision-incidents*.ts`).
- [ ] **Step 4: Run** — PASS; `pnpm typecheck:app`.
- [ ] **Step 5: Commit** `feat(app): risk pyramid data layer (OOC-214)`.

### Task 8: Aba *Pirámide*

**Files:**
- Create: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/pyramid/page.tsx` (servidor: `?month=`, `notFound()` sem `canViewSupervisionMetrics`), `pyramid/risk-table.tsx` (cliente: linhas expansíveis; cartões no celular), `pyramid/adjust-dialog.tsx`, `pyramid/close-month-button.tsx`
- Modify: `supervision/supervision-tabs.tsx` (aba *Pirámide* para `canViewSupervisionMetrics`; o `reads` deixa de ser condição para ela)
- Modify: os três `messages/backoffice/*.json` → `bo.supervision.pyramid.*` (tab, título, navegação de mês, *Mes abierto…*, *Cerrado el … por …*, aviso de registros posteriores com plural ICU, cabeçalhos, os 5 níveis, 4 tendências, 2 notas do cálculo, *Ingreso tardío*, *provisional*, ajuste/fechamento e seus erros, (?) de cada coluna e selo)

Comportamento: a seção "Telas" do spec, inclusive o esboço. A linha expandida carrega o histórico de ajustes sob demanda (`getRiskAdjustments` via rota do proxy). Botões só com `canEditAllSupervisions`; *Cerrar mes* só se o mês é anterior ao atual e aberto; depois de ajustar ou fechar, `router.refresh()`. Ícones/cores dos níveis pelos tokens existentes de selo (`Badge`), nunca o emoji como único sinal. Usar a skill `screen-help` para os (?).

- [ ] **Step 1:** Implementar página e componentes.
- [ ] **Step 2: Verify** `pnpm typecheck:app`, `pnpm lint` (pega string literal), `pnpm --filter @ooc/app test` — PASS.
- [ ] **Step 3: Verify in the browser** com a skill `preview` (cargo `academic_supervisor`): semear duas supervisões e uma incidência num mês passado, conferir a linha, ajustar, fechar e ver o selo; como `analyst`, sem botões; largura de celular sem rolagem horizontal.
- [ ] **Step 4: Commit** `feat(app): risk pyramid tab (OOC-214)`.

### Task 9: *Reglas de la pirámide* em Configuración e docs do PR 2

**Files:**
- Create: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/settings/risk-rules-editor.tsx`
- Modify: `supervision/settings/page.tsx` (carrega `getRiskRules()`; erro de leitura no padrão dos outros blocos), os três locales (`bo.supervision.risk_rules.*`: título, os 15 rótulos com (?) que explica a regra de cada um, salvar, erro por campo), `apps/app/README.md` ("Estado por tela": Pirámide e Configuración), `docs/ROADMAP.md` (OOC-214)

Comportamento: 15 campos; fatores e média como decimal (`formToRules`); o critério "Trato respetuoso" é um `select` com `criteria` (rótulo do formulário, grava a chave); `lowerIfImproved` é um switch; erro da API (`field`) marca o campo.

- [ ] **Step 1:** Implementar o editor e a página.
- [ ] **Step 2: Verify** `pnpm typecheck:app`, `pnpm lint`, `pnpm --filter @ooc/app test` — PASS; no `preview`, salvar `low = 10` com `medium = 10` mostra o erro no campo e não grava.
- [ ] **Step 3:** Docs; commit `feat(app): risk pyramid rules editor (OOC-214)` e `docs: risk pyramid screens (OOC-214)`.
- [ ] **Step 4:** Abrir o PR 2 e linkar; atualizar a OOC-214 no NR Hub (sem mover para Done enquanto o "Pronto quando" do painel de métricas depender da OOC-175 — comentar isso no ticket).
