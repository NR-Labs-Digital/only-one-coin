# Tela "Supervisiones": agenda por bloco, histórico e exclusão (OOC-172) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A supervisora abre *Hoy* e vê, para o dia escolhido, os Classrooms das aulas atribuídas a ela e a agenda por bloco de horário; *Concluir* abre o formulário da OOC-168 já preenchido, a aula fica marcada só naquele dia, e o histórico filtra por mês, docente e supervisora, com exclusão lógica.

**Architecture:** A regra bloco × horário é uma função pura no domínio (`packages/domain/src/supervision/agenda.ts`), testada à parte; o repositório só entrega as sub-turmas atribuídas e as supervisões do dia. Os blocos vivem numa coluna nova de `platform_settings`, lida e gravada pelo repositório de supervisão (não entram no tipo `PlatformSettings` nem em Configuração geral), com permissão própria `supervision.configure`. O app ganha as abas *Hoy* · *Historial* · *Asignación* · *Configuración*.

**Tech Stack:** Postgres + Drizzle (migration + snapshot), Fastify `RouteBuilder`, Vitest (unit + `*.integration.test.ts`), Next.js App Router + next-intl.

**Spec:** `docs/superpowers/specs/2026-12-01-supervision-base-design.md`, seção "PR 2 — Tela Supervisiones (OOC-172)" e "Comum aos três PRs". Constrói sobre a OOC-169 (PR #289, `docs/superpowers/plans/2026-12-01-ooc-169-supervision-assignments.md`).

## Global Constraints

- Worktree `/home/miguel/projects/ooc-supervision-base`, branch `feat/ooc-172-supervision-agenda`, empilhado sobre `feat/ooc-169-supervision-base`; o PR aponta para esse branch até a #289 entrar.
- Código, commits, PR e comentários em inglês; docs internas em português.
- Zero string de UI em `.ts`/`.tsx`; três locales com as mesmas chaves (`apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json`).
- Número de regra nunca no código: os blocos vêm da coluna `platform_settings.supervision_blocks`, padrão `{07:00,09:30,11:00,16:30,17:45,19:00,20:10,21:20,22:30}`.
- `audit_log` só com ids e nomes de campo.
- Exclusão de supervisão é `deleted_at`, nunca DELETE.
- Permissão nova `supervision.configure` (access `edit`, padrão `master`/`admin`/`academic_supervisor`), rótulo nos três locales, fora de `MFA_SENSITIVE_PERMISSIONS`. Toda rota nova com `.can(...)` e no teste de autorização; cada ação nova no `auditCatalog.ts`.
- Datas de calendário em Lima, `YYYY-MM-DD`; "hoje" é `limaDayAndHour(now).day` (`packages/domain/src/renewal/courseEndingRenewal.ts`).
- Testes de banco no Postgres local em podman (memória `local-postgres-podman-netns`; script `dbtest.sh` no scratchpad desta sessão), nunca no Neon.
- Tudo atrás da flag `backoffice.supervision`.

## Review Focus

1. **`?date=` inválido na URL** (`2026-02-30`, `ontem`, vazio) → a API responde 400; a tela cai em hoje, sem tela de erro. Testes no Task 3 (rota) e no Task 4 (`parseDayParam`).
2. **Aula que começa antes do primeiro bloco ou depois do último** (06:00, 23:30) → entra no bloco mais próximo (07:00, 22:30), nunca some da agenda. Teste no Task 1.
3. **Mesma sub-turma atribuída a duas supervisoras, em *Todas las aulas*** → aparece uma vez por supervisora, cada uma com o próprio *Supervisada*. Teste no Task 1.
4. **Blocos gravados repetidos, fora de ordem, inválidos ou vazios** → repetidos e ordem são normalizados; inválido ou lista vazia é 422 `supervision.blocks_invalid`. Teste no Task 2.
5. **Excluir a supervisão de outra pessoa sem `edit_all`** → 404; e, depois de excluir a própria, a mesma aula no mesmo dia pode ser registrada de novo. Testes no Task 2 (usecase) e no Task 3 (integração).

---

### Task 1: Regra da agenda (domínio puro)

**Files:**
- Create: `packages/domain/src/supervision/agenda.ts`
- Modify: `packages/domain/src/index.ts`
- Test: `apps/api/src/tests/supervision-agenda.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
  /** `YYYY-MM-DD` → its weekday (calendar arithmetic, no time zone). */
  export function weekdayOf(day: string): Weekday;
  /** Blocks (`HH:MM`, any order) a slot occupies: the nearest to its start (tie → earlier), then the following ones that start before its end. */
  export function blocksOfSlot(blocks: string[], slot: WeeklySlot): string[];
  /** An assigned run as the agenda reads it; one per (run, supervisor). */
  export interface AgendaRun {
    classGroupModuleId: string; classGroupCode: string; courseName: string;
    teacherName: string; module: number | null; fullCourse: boolean; slots: WeeklySlot[];
    classGroupStatus: ClassGroupStatus;
    /** Lima calendar days; null when unset. */
    startsOn: string | null; endsOn: string | null; moduleEndsOn: string | null;
    studentCount: number; classroomLinks: ClassroomLink[]; meetUrl: string | null;
    supervisorUserId: string; supervisorName: string;
  }
  export interface AgendaEntry extends AgendaRun { /** The live supervision of this supervisor, run and day, if any. */ supervisionId: string | null }
  export interface Agenda { day: string; classrooms: AgendaEntry[]; blocks: { time: string; entries: AgendaEntry[] }[] }
  export function hasClassOn(run: AgendaRun, day: string, today: string): boolean;
  export function buildAgenda(input: {
    blocks: string[]; day: string; today: string; runs: AgendaRun[];
    /** `${supervisorUserId}:${classGroupModuleId}` → supervision id, for that day. */
    done: Map<string, string>;
  }): Agenda;
  ```
- Regras fixadas (do spec): `hasClassOn` = algum slot no `weekdayOf(day)` **e** `studentCount > 0` **e** (`in_progress`, ou `finished` com `day < today`) **e** `startsOn ≤ day ≤ endsOn` quando definidos **e** `day ≤ moduleEndsOn` quando definido. `classrooms` = runs `in_progress` com `studentCount > 0`, independentemente do dia, ordenados por código. Cada bloco de `blocks` (ordenado) aparece mesmo vazio; dentro dele, entradas por horário de início e código.

- [ ] **Step 1: Testes que falham** (`supervision-agenda.test.ts`):
  - `weekdayOf("2026-12-01")` → `"tue"`; `weekdayOf("2026-12-06")` → `"sun"`.
  - `blocksOfSlot` com os blocos padrão: 19:00–21:00 → `["19:00","20:10"]`; 19:00–20:00 → `["19:00"]`; 09:30–11:30 → `["09:30","11:00"]`; 18:00–19:00 → `["17:45"]`; 06:00–07:00 → `["07:00"]`; 23:30–23:59 → `["22:30"]`; 08:15–09:00 (empate 07:00/09:30) → `["07:00"]`; blocos passados fora de ordem dão o mesmo resultado.
  - `hasClassOn`: falso sem aluno; falso fora do dia da semana; falso depois de `moduleEndsOn`; falso antes de `startsOn`; `finished` falso hoje e verdadeiro ontem; `draft`/`enrolling` sempre falso.
  - `buildAgenda`: uma aula 19:00–21:00 aparece nos blocos 19:00 e 20:10 com o mesmo `supervisionId` quando há supervisão no `done`; todos os 9 blocos aparecem; a mesma sub-turma de duas supervisoras gera duas entradas no bloco, cada uma com o seu `supervisionId` (Review Focus 3); `classrooms` traz a sub-turma `in_progress` mesmo num dia sem aula e deixa fora a sem aluno.
- [ ] **Step 2:** `cd apps/api && npx vitest run src/tests/supervision-agenda.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `agenda.ts` (minutos desde 00:00 para comparar horas; `weekdayOf` por `Date.UTC(y, m-1, d).getUTCDay()`) e exportar no `index.ts`.
- [ ] **Step 4:** Mesmo comando → PASS; `pnpm typecheck:domain` limpo.
- [ ] **Step 5:** Commit `feat(domain): supervision agenda by time block (OOC-172)`.

---

### Task 2: Dados, repositório e usecases

**Files:**
- Modify: `packages/db/src/schema.ts` (coluna em `platformSettings`), Create: `packages/db/migrations/0088_supervision_blocks.sql` (+ snapshot/journal via `pnpm db:generate`)
- Modify: `packages/domain/src/supervision/ports/ISupervisionRepository.ts`, `SupervisionUseCases.ts`, `errors.ts`, `packages/domain/src/index.ts`
- Modify: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionRepository.ts`
- Test: `apps/api/src/tests/supervision-domain.test.ts` (fakes), `apps/api/src/infra/persistence/supervision/Supervision.integration.test.ts`

**Interfaces:**
- Consumes: `AgendaRun`, `buildAgenda` (Task 1).
- Produces (porta, acréscimos):
  ```ts
  agendaRuns(supervisorUserId: string | null): Promise<AgendaRun[]>; // live assignments; null = everyone's
  supervisionsOn(day: string, supervisorUserId: string | null): Promise<{ id: string; supervisorUserId: string; classGroupModuleId: string }[]>;
  blocks(): Promise<string[]>;
  setBlocks(input: { actorId: string; blocks: string[] }): Promise<void>; // + audit `supervision.settings_updated` {fields:["blocks"]}
  retire(input: { id: string; actorId: string }): Promise<void>;        // deleted_at + audit `supervision.retired` {supervisionId}
  teachers(): Promise<{ id: string; name: string }[]>;                  // active, not demo, by name
  list(input: { supervisorUserId: string | null; month?: string; teacherId?: string; page: number; pageSize: number }) // month = "YYYY-MM" on session_date
  ```
- Produces (usecases, construtor `(repo, now?: Clock)` como os de hoje): `GetSupervisionAgendaUseCase.run({ day?: string; supervisorUserId: string | null }): Promise<Agenda & { blocksConfigured: string[] }>` (dia padrão = hoje em Lima); `GetSupervisionBlocksUseCase.run(): Promise<string[]>`; `UpdateSupervisionBlocksUseCase.run({ actorId, blocks }): Promise<string[]>` (normaliza: trim, ordena, tira repetidos; recusa vazio, mais de 24 ou fora de `^([01]\d|2[0-3]):[0-5]\d$` com `SupervisionBlocksInvalidError` 422 `supervision.blocks_invalid`); `RetireSupervisionUseCase.run({ id, actorId, canEditAll }): Promise<void>` (mesmo `scopedRecord` do detalhe: a de outra pessoa sem `edit_all` é 404); `ListSupervisionTeachersUseCase.run()`.
- Migration `0088`: `ALTER TABLE platform_settings ADD COLUMN supervision_blocks text[] NOT NULL DEFAULT '{07:00,09:30,11:00,16:30,17:45,19:00,20:10,21:20,22:30}'` com CHECK `platform_settings_supervision_blocks_check`: `cardinality(supervision_blocks) between 1 and 24 and array_to_string(supervision_blocks, ',') ~ '^([01][0-9]|2[0-3]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9])*$'`. **Não** entra no tipo `PlatformSettings` (ruling do plano: é parâmetro do módulo, editado por `supervision.configure`, não por Configuração geral).
- `agendaRuns` lê: atribuição viva (`supervision_assignments`), sub-turma viva com docente, turma `in_progress`/`finished` não aposentada/ocultada/demo; `startsOn`/`endsOn` da turma convertidos para o dia em Lima (`limaDayAndHour(...).day`); `moduleEndsOn`; `studentCount` = vagas `confirmed` não aposentadas da sub-turma (mesma subconsulta da OOC-169); `classroomLinks` por `classroomLinksOf(run, courses.modules)`; `meetUrl`; nome da supervisora do `"user"`.

- [ ] **Step 1: Testes que falham:**
  - domínio (`supervision-domain.test.ts`, fakes estendidos): `updates blocks sorted and without repeats` (`[" 19:00","07:00","19:00"]` → grava `["07:00","19:00"]`); `refuses an empty or malformed block list` (`[]`, `["7:00"]`, `["24:00"]` → `SupervisionBlocksInvalidError`); `retire refuses someone else's without edit_all` (404, fake não chamado) e aceita com `canEditAll`; `agenda defaults to today in Lima` (relógio `2026-12-02T03:00Z` → `day: "2026-12-01"`).
  - integração (`Supervision.integration.test.ts`): `agendaRuns returns an assigned run with Lima days, student count and links` (turma de 01/12 a 31/12, `module_ends_on` 2026-12-20, Classroom do módulo 2, 1 vaga confirmada → `startsOn "2026-12-01"`, `studentCount 1`, `classroomLinks [{module:2,…}]`); `supervisionsOn lists the day's live supervisions`; `retire hides the supervision and lets the same run and day be recorded again` (Review Focus 5); `list filters by month and teacher`; `blocks default and setBlocks audits`; `teachers leaves out inactive and demo`.
  - db: migrar banco descartável → `pnpm --filter @ooc/db test` continua verde.
- [ ] **Step 2:** Rodar os dois (`npx vitest run src/tests/supervision-domain.test.ts`; integração no netns) → FAIL.
- [ ] **Step 3:** Coluna + migration; porta, erro, usecases; repositório.
- [ ] **Step 4:** Rodar de novo → PASS; `pnpm typecheck:domain && pnpm typecheck:api` limpos.
- [ ] **Step 5:** Commit `feat(api): supervision agenda, blocks and retiring a supervision (OOC-172)`.

---

### Task 3: Rotas

**Files:**
- Modify: `apps/api/src/http/supervision/SupervisionRoutes.ts` (filtros nas listas; `DELETE`), Create: `apps/api/src/http/supervision/SupervisionAgendaRoutes.ts`
- Modify: `apps/api/src/container.ts`, `apps/api/src/app.ts`, `packages/domain/src/identity/permissionCatalog.ts` (`supervision.configure`), `packages/domain/src/identity/auditCatalog.ts` (`supervision.retired`, `supervision.settings_updated`, ambos `entity: "platform"`, `subject: "none"`)
- Test: `apps/api/src/tests/supervision-agenda-routes.test.ts` (novo), `apps/api/src/tests/supervision-routes.test.ts`

**Interfaces:**
- Consumes: usecases do Task 2 em `container.useCases.supervision.{agenda, blocks, updateBlocks, retire, teachers}`.
- Produces (HTTP):
  - `GET /supervision/agenda?date=YYYY-MM-DD` — `.can("supervision.record_own")`, a agenda da sessão. `date` validado como dia real (zod `regex` + `refine` que reconstrói a data; inválido → 400).
  - `GET /supervision/agenda/all?date=` — `.can("supervision.view_all")`, todas as atribuições.
  - Resposta: `{ day, today, classrooms: Entry[], blocks: { time, entries: Entry[] }[] }`, `Entry` = campos de `AgendaEntry` (sem `role`/`profileId`).
  - `GET /supervision/settings` e `PUT /supervision/settings` `{ blocks: string[] (max 48) }` — `.can("supervision.configure")`; 422 `supervision.blocks_invalid`.
  - `GET /supervision/teachers` — `.can("supervision.record_own")`, `{ items: { id, name }[] }`.
  - `DELETE /supervisions/:id` — `.can("supervision.record_own")`, `canEditAll` da sessão como no `PUT`; 204/404.
  - `GET /supervisions/mine` e `GET /supervisions` ganham `month` (`YYYY-MM`) e `teacherId`; `/supervisions` também `supervisorUserId`.

- [ ] **Step 1: Testes que falham:** sem sessão → 401 em todas as novas; `analyst`/`teacher`/`sales`/`billing`/`academic_assistant` → 403 em todas; Supervisora (só `record_own`) → 200 em `/agenda`, `/teachers`, `DELETE` e 403 em `/agenda/all` e `/settings`; `/agenda?date=2026-02-30` → 400 (Review Focus 1); `/agenda` passa `{ supervisorUserId: "u1", day }` e `/agenda/all` passa `null`; `PUT /settings` mapeia o erro a 422; `DELETE` passa `canEditAll` da sessão; `/supervisions?month=2026-11&teacherId=…&supervisorUserId=…` chega ao usecase.
- [ ] **Step 2:** `npx vitest run src/tests/supervision-agenda-routes.test.ts src/tests/supervision-routes.test.ts` → FAIL.
- [ ] **Step 3:** Implementar; `supervision.configure` no catálogo com comentário `// Supervision settings: time blocks, later incident types (OOC-172/173).`
- [ ] **Step 4:** `pnpm test:api` inteiro → verde (o `seed-load.test.ts` tem timeout conhecido nesta máquina; confirmar rodando sozinho se falhar); `pnpm typecheck:api`.
- [ ] **Step 5:** Commit `feat(api): supervision agenda, settings and retire routes (OOC-172)`.

---

### Task 4: Telas *Hoy*, *Historial* e *Configuración*

**Files:**
- Modify: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/page.tsx` → vira **Hoy** (agenda); Create: `.../supervision/history/page.tsx` (a lista de hoje, com filtros), `.../supervision/settings/page.tsx` + `blocks-editor.tsx` (client), `.../supervision/agenda-view.tsx` (server, recebe a agenda pronta)
- Modify: `.../supervision/supervision-tabs.tsx` (Hoy · Historial · Asignación · Configuración), `.../supervision/new/page.tsx` (pré-preenche por `?run=&date=`), `.../supervision/[supervisionId]/page.tsx` (botão *Eliminar* com confirmação, volta ao Historial), `.../supervision/supervision-form.tsx` se o `initial` precisar
- Create/Modify: `apps/app/src/lib/backoffice/supervision.ts` (`getSupervisionAgenda(scope, day)`, `getSupervisionBlocks()`, `listSupervisionTeachers()`, filtros em `listSupervisions`), `supervision-client.ts` (`retireSupervision(id)`, `updateSupervisionBlocks(blocks)`), `supervision-shared.ts` (tipos `SupervisionAgenda`, `AgendaEntry`), `supervision-form.ts` (`parseDayParam(raw, today): string` — dia válido ou `today`; `shiftDay(day, n)`; `prefilledDraft(today, run?, date?)` — data futura vira hoje), `permissions.ts` (`canConfigureSupervision`)
- Modify: os três locales — `supervision.today.*`, `supervision.history.*`, `supervision.settings.*`, erros `blocks_invalid`, permissão `supervision.configure`, ações de bitácora `supervision_retired` / `supervision_settings_updated`, `help.supervision_*` novos
- Test: `apps/app/src/lib/backoffice/supervision-form.test.ts`

Comportamento fixado (layout do spec, seção PR 2):
- **Hoy:** seletor de dia (◀ dia ▶, `?date=`), *Mis aulas | Todas las aulas* só com `view_all` (`?scope=all`); bloco **Revisión de Classrooms** (código, módulo, docente, um link por Classroom rotulado pelo módulo, Meet ou *Sin Meet*); **Supervisión en vivo**: cada bloco do dia com suas aulas; sem aula, *— sin aulas —*. Aula não supervisionada: *Concluir* → `/backoffice/supervision/new?run=<id>&date=<dia>`, desligado num dia futuro; supervisionada: selo *Supervisada* e link *Ver*. Em *Todas*, o nome da supervisora em cada linha e *Concluir* só nas da sessão. Quem só tem `view_all` vê *Todas* direto; quem só atribui continua indo para *Asignación*.
- **Historial:** a tabela de hoje com filtros na query string — mês (`<input type="month">`), docente (de `/supervision/teachers`) e, com `view_all` e a lista de supervisoras disponível, supervisora.
- **Configuración** (`canConfigureSupervision`): lista de horas editável (adicionar, tirar, `<input type="time">`), *Guardar*; erro 422 com a mensagem.
- (?) em: *Revisión de Classrooms*, a regra do bloco, *Supervisada* ("marcada só neste dia"), *Todas las aulas*, os blocos em Configuración e *Eliminar* (libera registrar de novo; não se desfaz pela tela).

- [ ] **Step 1: Testes que falham** (`supervision-form.test.ts`): `parseDayParam('2026-02-30', '2026-12-01')` → `'2026-12-01'`; `parseDayParam('2026-11-28', …)` → `'2026-11-28'`; `parseDayParam(undefined, …)` → hoje; `shiftDay('2026-12-01', -1)` → `'2026-11-30'`, `shiftDay('2026-12-31', 1)` → `'2027-01-01'`; `prefilledDraft('2026-12-01', 'r1', '2026-11-30')` → `classGroupModuleId 'r1'`, `sessionDate '2026-11-30'`; com data futura → `sessionDate` hoje; mapa de erro `supervision.blocks_invalid` → `'blocks_invalid'`.
- [ ] **Step 2:** `cd apps/app && npx vitest run src/lib/backoffice/supervision-form.test.ts` → FAIL.
- [ ] **Step 3:** Implementar telas, libs e locales (skill `screen-help` já carregado nesta sessão: seguir as regras dele).
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit && npx eslint "src/app/[locale]/backoffice/(panel)" src/lib/backoffice` → verde; conferir chaves `help` nos três idiomas (comando do skill).
- [ ] **Step 5:** Preview (`academic_supervisor`): atribuir duas aulas a si, abrir *Hoy* no dia de uma delas, conferir os blocos, *Concluir* → formulário com aula e data, registrar, voltar e ver *Supervisada*; trocar de dia (passado e futuro); Historial filtrado pelo mês; excluir e conferir que *Concluir* volta; editar blocos em Configuración.
- [ ] **Step 6:** Commit `feat(app): supervision agenda, history filters and time blocks (OOC-172)`.

---

### Task 5: Documentação e entrega

**Files:**
- Modify: `CLAUDE.md` (§1, item do formulário de supervisão: agenda, histórico, exclusão, blocos; §8 perfis: `supervision.configure` no ar), `apps/api/CLAUDE.md` ("Supervisão de aula": rotas novas, a regra do bloco, `0088`, bitácora; tirar a OOC-172 do "Fora"), `packages/db/CLAUDE.md` (`0088`), `docs/ROADMAP.md` (linha OOC-172), `apps/app/README.md` (Hoy, Historial, Configuración)

- [ ] **Step 1:** Atualizar os cinco arquivos.
- [ ] **Step 2:** Portão: `pnpm lint && pnpm typecheck:domain && pnpm typecheck:api && pnpm typecheck:app && pnpm typecheck:db`, `pnpm test:api`, `pnpm --filter @ooc/app test`, e no banco recém-migrado `packages/db` + integração da API → verdes.
- [ ] **Step 3:** Commit `docs: supervision agenda (OOC-172)`.
- [ ] **Step 4:** Revisão final do branch (revisor novo), correções, push, PR com base `feat/ooc-169-supervision-base` (via `gh`, a partir do worktree), link no T3, OOC-172 → *In Review* no NR Hub.
