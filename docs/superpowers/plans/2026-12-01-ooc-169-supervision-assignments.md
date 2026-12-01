# Atribuição de sub-turmas por supervisora (OOC-169) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coordenação atribui sub-turmas a supervisoras (inclusive a si mesma), e a supervisora só registra supervisão em sub-turma atribuída a ela.

**Architecture:** Tabela nova `supervision_assignments` (N supervisoras por sub-turma, `deleted_at`). Domínio puro em `packages/domain/src/supervision/` com porta própria `ISupervisionAssignmentRepository`; a elegibilidade da supervisora (`supervision.record_own` pelo cargo efetivo) entra no usecase como função injetada, ligada no container ao `StaffAccessRegistry`. As rotas OOC-168 de sub-turmas e de registro passam a filtrar pela atribuição da sessão. Tela nova *Asignación* em `/backoffice/supervision/assignments`.

**Tech Stack:** Postgres + Drizzle (migration escrita à mão + snapshot pelo `db:generate`), Fastify `RouteBuilder`, Vitest (unit + `*.integration.test.ts`), Next.js App Router + next-intl.

**Spec:** `docs/superpowers/specs/2026-12-01-supervision-base-design.md` (seção "PR 1 — Atribuição (OOC-169)" e "Comum aos três PRs").

## Global Constraints

- Worktree `/home/miguel/projects/ooc-supervision-base`, branch `feat/ooc-169-supervision-base`. Nunca o checkout principal.
- Código, commits, branch, PR e comentários em inglês; conversa e docs internas em português (CLAUDE.md §4, §9).
- Zero string de UI em `.ts`/`.tsx`: todo texto nos três locales `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json`, mesma estrutura de chaves.
- Sem DELETE físico: tirar atribuição é `deleted_at`.
- `audit_log` só com ids e nomes, nunca valor de campo.
- Toda rota nova declara `.can(...)`; permissão nova `supervision.assign` (access `edit`, padrão `master`, `admin`, `academic_supervisor`), com rótulo nos três locales, fora de `MFA_SENSITIVE_PERMISSIONS`.
- Ação de bitácora nova no `packages/domain/src/identity/auditCatalog.ts` no mesmo PR.
- Tudo atrás da flag `backoffice.supervision` (já existe; a seção inteira já é gated).
- Testes de banco: Postgres local em podman — ver memória `local-postgres-podman-netns` (banco descartável, `npx drizzle-kit migrate`, rodar no netns do container). Nunca contra a URL do Neon.

## Review Focus

1. **Mesmo par atribuído duas vezes, ou dois `PUT` simultâneos** → nenhum erro e nenhuma linha duplicada; a corrida que bate no índice único é engolida como "já atribuída". Teste no Task 3.
2. **Conta que perdeu `supervision.record_own` (ou foi bloqueada) depois de atribuída** → não aparece no seletor, a atribuição continua na lista marcada `eligible: false`, e `GET /supervision/module-runs` dela não devolve nada além do que a rota já recusa. Teste no Task 2.
3. **Atribuição tirada depois de a supervisão ser registrada** → a supervisora ainda lê e corrige a própria supervisão. Teste no Task 3.
4. **Turma fechada/aposentada/ocultada ou sub-turma retirada depois de atribuída** → some da lista de atribuição e de `module-runs`; a linha de atribuição fica. Teste no Task 3.
5. **`add` e `remove` com o mesmo id no mesmo `PUT`** → 400. Teste no Task 4.

---

### Task 1: Tabela `supervision_assignments`

**Files:**
- Modify: `packages/db/src/schema.ts` (logo depois de `supervisionScores`)
- Create: `packages/db/migrations/0087_supervision_assignments.sql` (+ `meta/0087_snapshot.json` e `_journal.json` via `pnpm db:generate`)
- Modify: `packages/db/tests/soft-delete.test.ts` (lista `SOFT_DELETABLE`)

**Interfaces:**
- Produces: `supervisionAssignments` (Drizzle table) com colunas `id`, `supervisorUserId`, `classGroupModuleId`, `assignedByUserId`, `createdAt`, `deletedAt`; índice único parcial `supervision_assignments_live_uidx`.

- [ ] **Step 1:** Adicionar `"supervision_assignments"` a `SOFT_DELETABLE` em `soft-delete.test.ts` (ordem alfabética, depois de `students`).
- [ ] **Step 2:** Rodar `pnpm --filter @ooc/db test` contra banco migrado → FAIL (tabela não existe).
- [ ] **Step 3:** Em `schema.ts`, `supervisionAssignments = pgTable("supervision_assignments", { id: uuidPk(), supervisorUserId: text("supervisor_user_id").notNull(), classGroupModuleId: uuid(...).notNull().references(() => classGroupModules.id, { onDelete: "restrict" }), assignedByUserId: text("assigned_by_user_id").notNull(), createdAt: timestamptz not null default now(), ...softDeletable() })` com `uniqueIndex("supervision_assignments_live_uidx").on(supervisorUserId, classGroupModuleId).where(deleted_at is null)` e `index("supervision_assignments_run_idx").on(classGroupModuleId).where(deleted_at is null)`. Siga o helper de `softDeletable()` e o comentário de cabeçalho no estilo de `supervisions`.
- [ ] **Step 4:** `pnpm db:generate` → renomear o arquivo gerado para `0087_supervision_assignments.sql` (e o `tag` no journal). Acrescentar à mão, no fim, as duas FKs para `"user"` (`supervisor_user_id` e `assigned_by_user_id`, `ON DELETE restrict`), com o comentário igual ao da `0086`. Conferir `tests/journal.test.ts` (`when` crescente).
- [ ] **Step 5:** Migrar banco descartável e rodar `pnpm --filter @ooc/db test` → PASS (soft-delete, privileges, journal).
- [ ] **Step 6:** Commit `feat(db): supervision assignments table (OOC-169)`.

---

### Task 2: Domínio — atribuição e escopo do registro

**Files:**
- Create: `packages/domain/src/supervision/Assignment.ts`
- Create: `packages/domain/src/supervision/ports/ISupervisionAssignmentRepository.ts`
- Create: `packages/domain/src/supervision/SupervisionAssignmentUseCases.ts`
- Modify: `packages/domain/src/supervision/errors.ts`, `ports/ISupervisionRepository.ts`, `SupervisionUseCases.ts`, `packages/domain/src/index.ts`
- Test: `apps/api/src/tests/supervision-domain.test.ts` (onde os testes de domínio da 168 já moram; fakes em memória)

**Interfaces:**
- Produces (`Assignment.ts`):
  ```ts
  export interface StaffAccountRef { userId: string; name: string; email: string; role: Role; profileId: string | null }
  export interface AssignedSupervisor { userId: string; name: string; role: Role; profileId: string | null; eligible: boolean }
  export interface AssignableModuleRun {
    classGroupModuleId: string; classGroupId: string; classGroupCode: string; classGroupStatus: ClassGroupStatus;
    courseName: string; periodId: string; periodName: string;
    teacherId: string | null; teacherName: string | null;
    module: number | null; fullCourse: boolean; slots: WeeklySlot[];
    /** Confirmed seats in this run — 0 shows "Sin alumnos". */
    studentCount: number;
    supervisors: AssignedSupervisor[];
  }
  export interface AssignableRunFilter {
    periodId?: string; teacherId?: string; supervisorUserId?: string; unassigned?: boolean; page: number; pageSize: number;
  }
  /** Whether a cargo holds `supervision.record_own` — the API wires it to the StaffAccessRegistry. */
  export type CanSupervise = (subject: { role: Role; profileId: string | null }) => boolean;
  ```
  (`AssignedSupervisor.eligible` é preenchido pelo usecase, não pelo repositório; o repositório devolve com `eligible: true` e o usecase sobrescreve.)
- Produces (`ISupervisionAssignmentRepository`):
  ```ts
  /** Live staff accounts: not student/guardian, not banned, not erased, not a demo teacher's. */
  staffAccounts(): Promise<StaffAccountRef[]>;
  staffAccount(userId: string): Promise<StaffAccountRef | null>;
  assignableRuns(filter: AssignableRunFilter): Promise<{ items: AssignableModuleRun[]; total: number }>;
  /** Of these ids, the ones that are assignable now (run alive; class group not closed, retired, erased or demo). */
  assignableRunIds(ids: string[]): Promise<Set<string>>;
  /** Live rows added / retired in one transaction with one `supervision.assignment.changed` entry when anything changed; idempotent. */
  change(input: { actorId: string; supervisorUserId: string; add: string[]; remove: string[] }): Promise<{ added: string[]; removed: string[] }>;
  ```
- Produces (errors, `errors.ts`, mesmo padrão dos existentes): `SupervisionSupervisorNotEligibleError` (422, reason `supervision.supervisor_not_eligible`), `SupervisionModuleRunNotAssignableError` (422, reason `supervision.module_run_not_assignable`).
- Produces (usecases): `ListSupervisorsUseCase` (`run(): Promise<StaffAccountRef[]>`, só as elegíveis, por nome), `ListAssignableRunsUseCase` (`run(filter): Promise<{items, total}>`, com `eligible` calculado), `ChangeSupervisionAssignmentsUseCase` (`run({actorId, supervisorUserId, add, remove}): Promise<{added, removed}>`). Os três recebem `(repo, canSupervise: CanSupervise)` no construtor (o último também).
- Changes (`ISupervisionRepository`): `supervisableRuns(supervisorUserId: string)` e `supervisableRun(classGroupModuleId: string, supervisorUserId: string)` — só sub-turmas com atribuição viva para essa supervisora. `ListSupervisableModuleRunsUseCase.run({ supervisorUserId })`; `RecordSupervisionUseCase` passa `input.actorId`.

- [ ] **Step 1: Testes que falham** (em `supervision-domain.test.ts`, fakes em memória):
  - `change refuses a supervisor whose cargo lacks record_own` → `ChangeSupervisionAssignmentsUseCase` com `canSupervise = () => false` rejeita com `SupervisionSupervisorNotEligibleError`; também quando `staffAccount` devolve `null`.
  - `change refuses a run that is not assignable` → `add: [X]` com `assignableRunIds` sem X → `SupervisionModuleRunNotAssignableError`, e `change` do fake nunca é chamado.
  - `change lets anyone remove, even a run no longer assignable` → `remove: [X]` com X fora de `assignableRunIds` chega ao `change`.
  - `listSupervisors keeps only who can supervise, by name` → de três contas, `canSupervise` aceita duas; resultado ordenado por `name`.
  - `listAssignableRuns marks a supervisor who lost the permission` → `supervisors[0].eligible === false` quando `canSupervise` recusa o cargo dela.
  - `record refuses a run not assigned to the session` → fake `supervisableRun(id, "u1")` devolve `null` → `SupervisionModuleRunNotSupervisableError`; e o fake recebeu `"u1"` como segundo argumento.
- [ ] **Step 2:** `pnpm --filter @ooc/api exec vitest run src/tests/supervision-domain.test.ts` → FAIL (tipos/usecases não existem).
- [ ] **Step 3:** Implementar os arquivos acima e exportar tudo em `packages/domain/src/index.ts`. Ajustar os testes antigos da 168 que chamam `supervisableRuns()`/`supervisableRun(id)` sem supervisora.
- [ ] **Step 4:** Rodar o mesmo comando → PASS; `pnpm --filter @ooc/domain exec tsc --noEmit` limpo.
- [ ] **Step 5:** Commit `feat(domain): supervision assignments and assigned-only recording (OOC-169)`.

---

### Task 3: Persistência — repositório de atribuição e filtro de sub-turmas

**Files:**
- Create: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionAssignmentRepository.ts`
- Modify: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionRepository.ts` (`runs()` com join na atribuição viva)
- Test: `apps/api/src/infra/persistence/supervision/SupervisionAssignment.integration.test.ts` (novo, mesmo esqueleto de `Supervision.integration.test.ts`: pool, transação sempre desfeita); ajustar `Supervision.integration.test.ts` para atribuir antes de listar/registrar.

**Interfaces:**
- Consumes: `ISupervisionAssignmentRepository`, `ISupervisionRepository` (Task 2); `supervisionAssignments` (Task 1).
- Produces: `DrizzleSupervisionAssignmentRepository(db: Db)`.

Regras de SQL que o teste fixa:
- **Atribuível:** `class_group_modules.deleted_at is null`, `class_groups.status <> 'closed'`, `class_groups.deleted_at is null`, `class_groups.erased_at is null`, `not class_groups.is_demo`. Docente é `left join` (pode ser nulo).
- **`studentCount`:** `count(*)` de `enrollments` com `class_group_module_id = run`, `seat_status = 'confirmed'`, `deleted_at is null`.
- **`staffAccounts`:** mesma condição de `ListStaffQuery` (role fora de `student`/`guardian`, `"deletedAt" is null`, não docente demo) **e** `not banned`.
- **Ordem da lista:** período (mais novo primeiro), depois código da turma, depois módulo. `unassigned` = sem nenhuma atribuição viva. Filtro `supervisorUserId` = tem atribuição viva dela.
- **`change`:** insere os `add` que não estão vivos (`onConflictDoNothing` no índice parcial, ou catch do `uniqueViolationOf(error) === "supervision_assignments_live_uidx"`), põe `deleted_at = now()` nos `remove` vivos, devolve só o que de fato mudou; uma entrada `supervision.assignment.changed` com `{ supervisorUserId, added, removed }` e `targetId = supervisorUserId` apenas se algo mudou.

- [ ] **Step 1: Testes de integração que falham:**
  - `lists assignable runs with student count and supervisors` — sub-turma com 2 vagas confirmadas e 1 reservada → `studentCount === 2`; supervisora atribuída aparece em `supervisors`.
  - `closed, retired, erased or demo class groups and retired runs are not assignable` — cada caso fora de `assignableRuns` e de `assignableRunIds`; a linha de atribuição continua no banco (`select` direto).
  - `change is idempotent and audits once` — `add [R]` duas vezes → uma linha viva, segunda chamada devolve `added: []`, e exatamente uma entrada `supervision.assignment.changed`.
  - `remove retires the live row` — depois de `remove [R]`, `deleted_at` não nulo e `assignableRuns({ unassigned: true })` volta a trazer R.
  - `staffAccounts leaves out students, banned and erased accounts`.
  - (em `Supervision.integration.test.ts`) `supervisableRuns returns only the runs assigned to the supervisor` e `a supervision stays readable and correctable after the assignment is removed`.
- [ ] **Step 2:** Rodar `pnpm --filter @ooc/api test:db` no netns do Postgres → FAIL.
- [ ] **Step 3:** Implementar o repositório e o join `innerJoin(supervisionAssignments, and(eq(classGroupModuleId), eq(supervisorUserId, :id), isNull(deletedAt)))` em `runs()`.
- [ ] **Step 4:** Rodar de novo → PASS.
- [ ] **Step 5:** Commit `feat(api): supervision assignment repository (OOC-169)`.

---

### Task 4: Rotas, permissão e bitácora

**Files:**
- Create: `apps/api/src/http/supervision/SupervisionAssignmentRoutes.ts`
- Modify: `apps/api/src/http/supervision/SupervisionRoutes.ts` (`module-runs` e `POST` passam a sessão), `apps/api/src/container.ts` (novo repo + usecases; `canSupervise = (s) => staffAccess.has(s, "supervision.record_own")`), `apps/api/src/app.ts` (registrar as rotas junto das da 168)
- Modify: `packages/domain/src/identity/permissionCatalog.ts` (`supervision.assign`), `packages/domain/src/identity/auditCatalog.ts` (`"supervision.assignment.changed": { key: "supervision_assignment_changed", entity: "platform", subject: "none" }`)
- Test: `apps/api/src/tests/supervision-assignment-routes.test.ts` (novo, mesmo padrão de `supervision-routes.test.ts`); `apps/api/src/tests/supervision-routes.test.ts` (ajustar `module-runs`)

**Interfaces:**
- Consumes: usecases do Task 2 em `container.useCases.supervision.assignments.{supervisors, runs, change}`.
- Produces (HTTP):
  - `GET /supervision/supervisors` → `{ items: { userId, name, email }[] }` — `.can("supervision.assign")`.
  - `GET /supervision/assignments?page&periodId&teacherId&supervisorUserId&unassigned=true` → `{ items: AssignableModuleRun[] (sem role/profileId nos supervisors: só userId, name, eligible), total, page, pageSize: 50 }` — `.can("supervision.assign")`.
  - `PUT /supervision/assignments` body `{ supervisorUserId: string(1..200), add: uuid[] max 200, remove: uuid[] max 200 }`, com `refine` recusando id em `add` e `remove` (400) → `200 { added, removed }`; 422 dos dois erros novos — `.can("supervision.assign")`.

- [ ] **Step 1: Testes que falham:**
  - para cada uma das três rotas: `analyst` (sem `supervision.assign`) → 403; `academic_supervisor` → 200 (usecase espiado).
  - `PUT rejects an id both added and removed` → 400.
  - `PUT maps supervisor_not_eligible to 422` (usecase rejeita com o erro de domínio → 422 com `reason`).
  - `module-runs passes the session as the supervisor` — espiar `container.useCases.supervision.runs.run` e conferir `{ supervisorUserId: "u1" }`.
- [ ] **Step 2:** `pnpm --filter @ooc/api exec vitest run src/tests/supervision-assignment-routes.test.ts src/tests/supervision-routes.test.ts` → FAIL.
- [ ] **Step 3:** Implementar rotas, container, catálogo de permissão (comentário `// Assigning module runs to supervisors (OOC-169).`) e de auditoria.
- [ ] **Step 4:** Rodar `pnpm --filter @ooc/api test` inteiro (inclui `permission-catalog.test.ts`, `audit-catalog.test.ts`, autorização) → PASS; `pnpm --filter @ooc/api exec tsc --noEmit` limpo.
- [ ] **Step 5:** Commit `feat(api): supervision assignment routes (OOC-169)`.

---

### Task 5: Tela *Asignación* e textos

**Files:**
- Create: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/assignments/page.tsx` (server: lê, filtra por query string, pagina)
- Create: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/assignments/assignment-board.tsx` (client: caixas de marcar, seletor de supervisora, *Asignar a…* / *Quitar de…*, `router.refresh()` depois de gravar)
- Create: `apps/app/src/lib/backoffice/supervision-assignments.ts` (leitura server-side, `null` = falha) e `supervision-assignments-client.ts` (`changeSupervisionAssignments(supervisorUserId, add, remove)`)
- Modify: `apps/app/src/lib/backoffice/supervision-shared.ts` (tipos `AssignableRun`, `SupervisorOption`), `apps/app/src/lib/backoffice/permissions.ts` (`canAssignSupervision(staff)` = `has(staff, 'supervision.assign')`), `supervision/page.tsx` (aba/link *Asignación* quando `canAssignSupervision`; permitir abrir a seção só com `assign`), `supervision-form.tsx`/`new/page.tsx` (estado vazio "Sin aulas asignadas — pide a la coordinación que te asigne" quando `module-runs` vem vazio), `supervision-form.ts` (`supervisionErrorOf` conhece os dois reasons novos)
- Modify: `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json` — `supervision.assign.*`, rótulo da permissão `supervision.assign` (ao lado de `record_own`), rótulo da ação `supervision_assignment_changed`, `help.supervision_assign_*`
- Test: `apps/app/src/lib/backoffice/permission-matrix.test.ts` (já existe, deve passar com o rótulo novo); `apps/app/src/lib/backoffice/supervision-form.test.ts` (reasons novos)

**Interfaces:**
- Consumes: as três rotas do Task 4 via `/api/v1/...`.

Comportamento que a tela fixa (layout no spec, seção PR 1):
- Linha: código · curso · módulo (ou *Curso completo*) · horário (`slotsLabel`) · docente (ou *Sin docente*) · selo *Sin alumnos* quando `studentCount === 0` · supervisoras (nome; *(tú)* para a sessão; selo *Sin permiso* quando `eligible === false`).
- Filtros na query string: período, docente, supervisora, *Sin supervisora*.
- Ações sobre as marcadas; o seletor de supervisora lista `GET /supervision/supervisors`. Erro mostra a mensagem do reason.
- `screen-help`: (?) no título (o que é a atribuição e que alimenta a agenda), no selo *Sin alumnos* e no *Sin permiso*.

- [ ] **Step 1:** Adicionar ao `supervision-form.test.ts` os casos `supervisionErrorOf('supervision.supervisor_not_eligible')` e `('supervision.module_run_not_assignable')` → chaves próprias; rodar `pnpm --filter @ooc/app exec vitest run src/lib/backoffice/supervision-form.test.ts` → FAIL.
- [ ] **Step 2:** Implementar libs, página, board, permissões e os três locales (invocar o skill `screen-help` antes de escrever os (?)).
- [ ] **Step 3:** `pnpm --filter @ooc/app exec vitest run` e `pnpm --filter @ooc/app exec tsc --noEmit` e `pnpm --filter @ooc/app lint` → PASS (inclui `no-literal-string` e a matriz de permissões).
- [ ] **Step 4:** Ver a tela funcionando com o skill `preview` (cargo `academic_supervisor`, flag ligada localmente): atribuir duas sub-turmas a si mesma, conferir que *Nueva supervisión* lista só elas; tirar uma e conferir que some.
- [ ] **Step 5:** Commit `feat(app): supervision assignment screen (OOC-169)`.

---

### Task 6: Documentação viva e entrega

**Files:**
- Modify: `CLAUDE.md` (§1, item "Formulário de supervisão de aula": o "até a OOC-169 vê toda sub-turma" vira a atribuição; §8, perfis do Módulo de Supervisión: `supervision.assign` no ar)
- Modify: `apps/api/CLAUDE.md` ("Supervisão de aula": tabela de rotas com as três novas, escopo pela atribuição, bitácora `supervision.assignment.changed`; tirar a OOC-169 do "Fora")
- Modify: `packages/db/CLAUDE.md` (entrada `0087`), `docs/ROADMAP.md` (Estado: OOC-169), `apps/app/README.md` (Estado por tela: *Asignación*)

- [ ] **Step 1:** Atualizar os cinco arquivos (português; cada decisão numa camada só).
- [ ] **Step 2:** Portão local: `pnpm lint && pnpm typecheck:domain && pnpm typecheck:api && pnpm typecheck:app && pnpm typecheck:db && pnpm test:api && pnpm --filter @ooc/app test` (e as suítes de banco do Task 1/3 no netns) → tudo verde.
- [ ] **Step 3:** Commit `docs: supervision assignments (OOC-169)`.
- [ ] **Step 4:** Push e PR (`pull_request_create`), título `feat: supervision assignments (OOC-169)`, corpo em inglês com o link do spec; NR Hub OOC-169 → *In Review*.
