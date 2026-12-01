# Incidências de supervisão (OOC-173) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Supervisoras e coordenação registram as faltas de um docente fora da aula observada (tipo de uma lista, ¿Qué pasó?), cada incidência congela os pontos e o marcador GRAVE do tipo no dia, e a lista mostra contagem por docente, por tipo e a soma de pontos — a entrada da pirâmide (OOC-214).

**Architecture:** Duas tabelas novas (`supervision_incident_types`, editável e aposentável, e `supervision_incidents`, corrigida no lugar com `deleted_at`). Domínio próprio em `packages/domain/src/supervision/Incident.ts` + usecases, porta `ISupervisionIncidentRepository`, com o mesmo escopo da supervisão (`record_own` as próprias, `view_all` lê todas, `edit_all` corrige todas). Tipos editados em *Configuración* com `supervision.configure`. Nenhuma permissão nova.

**Tech Stack:** Postgres + Drizzle, Fastify `RouteBuilder`, Vitest (unit + integração), Next.js App Router + next-intl.

**Spec:** `docs/superpowers/specs/2026-12-01-supervision-base-design.md`, seção "PR 3 — Incidências (OOC-173)" e "Comum aos três PRs". Constrói sobre a OOC-172 (PR #290).

## Global Constraints

- Worktree `/home/miguel/projects/ooc-supervision-base`, branch `feat/ooc-173-supervision-incidents`, empilhado sobre `feat/ooc-172-supervision-agenda`; o PR aponta para esse branch.
- Código, commits e PR em inglês; docs em português. Zero string de UI em `.ts`/`.tsx`; três locales com as mesmas chaves.
- **Tipos, pontos e GRAVE são dado**, nunca constante no código; os nomes dos tipos são texto da coordenação, em espanhol (dado, não locale).
- **GRAVE é marcador, não número**: os três tipos GRAVE semeados têm `points = 0` e `grave = true`.
- Cada incidência **congela** `points` e `grave` do tipo no registro (resposta do cliente: mudança vale daquele momento em diante).
- `audit_log` só com ids e nomes de campo — nunca a descrição.
- Exclusão é `deleted_at`. Datas de calendário em Lima; a incidência não pode ser de um dia depois de hoje.
- Docente sempre do quadro (ativo, não demo), escolhido de `GET /supervision/teachers` (já existe desde a OOC-172) — nunca digitado.
- Testes de banco no Postgres local em podman (`dbtest.sh` no scratchpad, ou recriar como na memória `local-postgres-podman-netns`).
- Tudo atrás da flag `backoffice.supervision`.

## Review Focus

1. **Tipo editado (pontos ou GRAVE) depois de haver incidências** → as antigas mantêm os números do dia em que foram registradas, e o resumo soma os congelados. Teste no Task 2 (integração).
2. **Corrigir uma incidência para outro tipo** recongela pelos valores atuais do novo tipo; corrigir só a descrição de uma incidência cujo tipo mudou depois **não** mexe nos congelados. Teste no Task 1.
3. **Retirar o último tipo vivo** → 409 `supervision.incident_type_last`; a lista de registro nunca fica vazia. Teste no Task 1.
4. **Nome de tipo repetido com outra caixa, acento ou espaço** (`"Otro"` × `" otro "`, `"Irresponsabilidad"` × `"irresponsabilidád"`) → 409 `supervision.incident_type_name_taken`, inclusive contra um tipo renomeado. Testes no Task 1 (domínio) e no Task 2 (índice).
5. **Supervisora abrindo ou corrigindo a incidência de outra pessoa por id** → 404; e corrigir uma incidência cujo docente saiu do quadro, sem trocar o docente, funciona. Testes no Task 1.

---

### Task 1: Domínio das incidências

**Files:**
- Create: `packages/domain/src/supervision/Incident.ts`, `packages/domain/src/supervision/ports/ISupervisionIncidentRepository.ts`, `packages/domain/src/supervision/SupervisionIncidentUseCases.ts`
- Modify: `packages/domain/src/supervision/errors.ts`, `packages/domain/src/index.ts`
- Test: `apps/api/src/tests/supervision-incident-domain.test.ts`

**Interfaces:**
- Produces (`Incident.ts`):
  ```ts
  export const MAX_INCIDENT_DESCRIPTION_LENGTH = 5000;
  export const MAX_INCIDENT_TYPE_NAME_LENGTH = 200;
  export interface IncidentType { id: string; name: string; points: number; grave: boolean; position: number }
  export interface IncidentTypeFields { name: string; points: number; grave: boolean; position: number }
  export interface IncidentFields { incidentDate: string; teacherId: string; typeId: string; description: string }
  export interface IncidentRecord extends IncidentFields {
    id: string; recordedByUserId: string; recordedByName: string | null; teacherName: string;
    typeName: string; /** Frozen from the type when recorded (or when the type was changed). */ points: number; grave: boolean;
    createdAt: Date; updatedAt: Date;
  }
  export interface IncidentSummary {
    total: number; points: number; grave: number;
    byTeacher: { teacherId: string; teacherName: string; count: number; points: number; grave: number }[];
    byType: { typeId: string; typeName: string; count: number; points: number }[];
  }
  export interface IncidentFilter { recordedByUserId: string | null; teacherId?: string; typeId?: string; month?: string; page: number; pageSize: number }
  /** Trims; refuses empty/too long name (path `name`), points not an integer 0–100, position not an integer 0–1000. */
  export function normalizeIncidentTypeFields(fields: IncidentTypeFields): IncidentTypeFields;
  /** Trims the description (1–5,000, path `description`); refuses a day after `today` (Lima). */
  export function normalizeIncidentFields(fields: IncidentFields, today: string): IncidentFields;
  export function changedIncidentFields(before: IncidentFields, after: IncidentFields): (keyof IncidentFields)[];
  ```
- Produces (porta `ISupervisionIncidentRepository`): `types(): Promise<IncidentType[]>` (vivos, por `position` e nome); `typeById(id): Promise<IncidentType | null>` (vivo); `typeNameTaken(nameKey: string, exceptId?: string): Promise<boolean>`; `createType({actorId, fields, nameKey}): Promise<{id}>`; `updateType({actorId, id, fields, nameKey, changed}): Promise<void>`; `retireType({actorId, id}): Promise<void>`; `liveTypeCount(): Promise<number>`; `activeTeacher(id): Promise<boolean>`; `create({actorId, fields, points, grave}): Promise<{id}>`; `findById(id): Promise<IncidentRecord | null>`; `update({actorId, id, fields, points, grave, changed}): Promise<void>`; `retire({actorId, id}): Promise<void>`; `list(filter): Promise<{ items: IncidentRecord[]; total: number; summary: IncidentSummary }>`. Toda escrita leva a entrada de bitácora na mesma transação.
- Produces (erros, 422 salvo indicado): `SupervisionIncidentNotFoundError` (404 `supervision.incident_not_found`), `SupervisionIncidentTypeNotFoundError` (422 `supervision.incident_type_not_found`, path `typeId`), `SupervisionIncidentTypeNameTakenError` (409 `supervision.incident_type_name_taken`, path `name`), `SupervisionIncidentTypeLastError` (409 `supervision.incident_type_last`), `SupervisionIncidentTeacherNotEligibleError` (`supervision.incident_teacher_not_eligible`, path `teacherId`), `SupervisionIncidentFieldInvalidError` (`supervision.incident_field_invalid`, com `path`), `SupervisionIncidentDateInFutureError` (`supervision.incident_date_in_future`, path `incidentDate`).
- Produces (usecases; os de escrita de incidência recebem `now: Clock`): `ListIncidentTypesUseCase`, `CreateIncidentTypeUseCase({actorId, fields})`, `UpdateIncidentTypeUseCase({actorId, id, fields})` (sem mudança não grava), `RetireIncidentTypeUseCase({actorId, id})`, `RecordIncidentUseCase({actorId, fields})` (tipo vivo e docente ativo; congela `points`/`grave` do tipo), `GetIncidentUseCase({id, actorId, canViewAll})`, `CorrectIncidentUseCase({id, actorId, canEditAll, fields})` (tipo trocado → tipo vivo e recongela; tipo igual → mantém os congelados; docente trocado → precisa estar ativo; sem mudança não grava), `RetireIncidentUseCase({id, actorId, canEditAll})`, `ListIncidentsUseCase(filter)`. O nome se compara por `languageKey` (`packages/domain/src/catalog/courseLanguage.ts`).

- [ ] **Step 1: Testes que falham** (fakes em memória, padrão de `supervision-domain.test.ts`):
  - `normalizeIncidentFields` trima a descrição; vazia ou com 5.001 caracteres → `SupervisionIncidentFieldInvalidError` com `path: "description"`; `incidentDate` amanhã → `SupervisionIncidentDateInFutureError`.
  - `normalizeIncidentTypeFields`: nome vazio, pontos `-1`, `2.5` ou `101` → erro com o `path` certo.
  - `record freezes the type's points and grave` → tipo `{points: 3, grave: false}` grava `points 3, grave false`; tipo GRAVE grava `points 0, grave true`.
  - `record refuses a retired type and an inactive teacher`.
  - `correct to another type refreezes from the new type` e `correct keeping the type keeps the frozen numbers` (o fake muda os pontos do tipo depois do registro; corrigir só a descrição grava os pontos antigos) — Review Focus 2.
  - `correct keeps an inactive teacher when the teacher does not change` e recusa trocar para docente inativo — Review Focus 5.
  - `get and correct someone else's incident without the widening permission is 404` — Review Focus 5.
  - `create and rename refuse a name taken by another live type, ignoring case, accents and spaces` (o próprio tipo pode manter o nome) — Review Focus 4.
  - `retiring the last live type is refused` — Review Focus 3.
- [ ] **Step 2:** `cd apps/api && npx vitest run src/tests/supervision-incident-domain.test.ts` → FAIL.
- [ ] **Step 3:** Implementar e exportar no `index.ts`.
- [ ] **Step 4:** Mesmo comando → PASS; `pnpm typecheck:domain` limpo.
- [ ] **Step 5:** Commit `feat(domain): supervision incidents with frozen points (OOC-173)`.

---

### Task 2: Tabelas e repositório

**Files:**
- Modify: `packages/db/src/schema.ts`; Create: `packages/db/migrations/0089_supervision_incidents.sql` (+ snapshot/journal via `pnpm db:generate`); Modify: `packages/db/tests/soft-delete.test.ts` (as duas tabelas em `SOFT_DELETABLE`)
- Create: `apps/api/src/infra/persistence/supervision/DrizzleSupervisionIncidentRepository.ts`
- Test: `apps/api/src/infra/persistence/supervision/SupervisionIncident.integration.test.ts`

**Interfaces:**
- Consumes: a porta do Task 1.
- Schema:
  - `supervision_incident_types`: `id`, `name` (text), `name_key` (text, o `languageKey` gravado pela API), `points` (integer, CHECK `between 0 and 100`), `grave` (boolean), `position` (integer, CHECK `between 0 and 1000`), `...softDeletable()`; índice único parcial `supervision_incident_types_name_live_uidx` em `name_key` `where deleted_at is null`.
  - `supervision_incidents`: `id`, `recorded_by_user_id` (text, FK `"user"` à mão), `teacher_id` (FK `teachers`), `incident_date` (date string), `type_id` (FK `supervision_incident_types`), `points` (integer ≥ 0), `grave` (boolean), `description` (text, CHECK `length between 1 and 5000`), `...softDeletable()`; índices `(teacher_id, incident_date)`, `(recorded_by_user_id, incident_date)`, `(incident_date)`.
  - Semente na `0089`, nesta ordem (`position` 1–8), `name_key` = nome em minúsculas sem acento:
    | name | points | grave |
    | --- | --- | --- |
    | No responde comunicados, mensajes o llamadas | 3 | false |
    | La supervisión tuvo que hacer su tarea (subir grabación, anuncio o notas) | 3 | false |
    | Retraso reiterado en notas o Classroom | 3 | false |
    | Irresponsabilidad (no avisa ausencias, no cumple acuerdos) | 5 | false |
    | Falta de respeto a asesoría o supervisión | 0 | true |
    | Problema con alumnos en clase | 0 | true |
    | Falta ética grave (captar alumnos de la institución) | 0 | true |
    | Otro | 2 | false |
- Bitácora: `supervision.incident.recorded` `{incidentId, teacherId}`; `supervision.incident.updated` `{incidentId, fields}`; `supervision.incident.retired` `{incidentId}`; `supervision.incident_type.created` `{typeId}`; `.updated` `{typeId, fields}`; `.retired` `{typeId}`. Alvo = o id da linha.
- `list`: escopo por `recorded_by_user_id` quando não nulo; filtros `teacherId`, `typeId`, `month` (`YYYY-MM` sobre `incident_date`, mesmo `monthRange` da supervisão — extrair para um helper compartilhado no mesmo diretório); ordem `incident_date desc, created_at desc, id desc`; o `summary` é sobre **todo o filtro**, não a página: `total`, `sum(points)`, `count(*) filter (where grave)`, e os agrupamentos por docente e por tipo (ordenados por contagem desc, depois nome). O nome do tipo vem da linha do tipo, mesmo aposentado.

- [ ] **Step 1: Testes que falham** (integração, transação desfeita): `seeds the eight types in order` (nomes, pontos, GRAVE da tabela acima); `a second live type with the same name key is refused by the index`; `records, reads and audits an incident without the description in the log`; `old incidents keep their frozen points after the type changes, and the summary sums them` (Review Focus 1: registrar com tipo de 3, mudar o tipo para 5, registrar outra → `summary.points === 8`); `summary groups by teacher and type over the whole filter, not the page` (pageSize 1, 2 incidências → `items.length 1`, `summary.total 2`); `filters by month, teacher and type`; `retire hides it from list and findById`; `retireType keeps old incidents showing the type's name`; `activeTeacher is false for an inactive or demo teacher`. Mais: `pnpm --filter @ooc/db test` com as duas tabelas em `SOFT_DELETABLE`.
- [ ] **Step 2:** Migrar banco descartável; rodar as suítes → FAIL.
- [ ] **Step 3:** Schema, migration (FK para `"user"` escrita à mão, como na `0087`), semente, repositório.
- [ ] **Step 4:** Rodar de novo → PASS; `pnpm typecheck:api`.
- [ ] **Step 5:** Commit `feat(api): supervision incident tables and repository (OOC-173)`.

---

### Task 3: Rotas e bitácora

**Files:**
- Create: `apps/api/src/http/supervision/SupervisionIncidentRoutes.ts`
- Modify: `apps/api/src/container.ts` (`container.useCases.supervision.incidents.{types, createType, updateType, retireType, record, get, correct, retire, list}`), `apps/api/src/app.ts`, `packages/domain/src/identity/auditCatalog.ts` (as seis ações, `entity: "platform"`, `subject: "none"`)
- Test: `apps/api/src/tests/supervision-incident-routes.test.ts`

**Interfaces (HTTP):**
- `GET /supervision/incident-types` (`record_own`) → `{ items: IncidentType[] }`.
- `POST /supervision/incident-types` (`configure`) body `{name, points, grave, position}` → 201 `{id}`; `PUT /supervision/incident-types/:id` → 204; `DELETE …/:id` → 204; 404/409/422 dos erros do Task 1.
- `POST /supervision/incidents` (`record_own`) body `{incidentDate (DaySchema da OOC-172), teacherId uuid, typeId uuid, description string ≤ 10.000}` → 201 `{id}`.
- `GET /supervision/incidents/mine` (`record_own`) e `GET /supervision/incidents` (`view_all`, + `recordedByUserId`) com `page`, `month` (`YYYY-MM`), `teacherId`, `typeId` → `{ items, total, page, pageSize: 50, summary }`; item = `IncidentRecord` serializado (`createdAt` ISO) mais `canEdit` só no detalhe.
- `GET /supervision/incidents/:id` (`record_own`, `canViewAll` da sessão) → detalhe com `canEdit` (própria ou `edit_all`); `PUT …/:id` (`record_own`, `canEditAll` da sessão) → 204; `DELETE …/:id` → 204.

- [ ] **Step 1: Testes que falham:** 401 sem sessão em todas; `analyst`/`teacher`/`sales`/`billing`/`academic_assistant` → 403 em todas; Supervisora (só `record_own`) → acessa as de `record_own`, 403 em `GET /supervision/incidents` e nas três de tipo de escrita; `POST /incidents` passa `actorId` da sessão; `PUT`/`DELETE` passam `canEditAll` da sessão; `GET /:id` passa `canViewAll`; erro 409 de nome mapeado; `?month=2026-13` → 400; `incidentDate: "2026-02-30"` → 400.
- [ ] **Step 2:** `npx vitest run src/tests/supervision-incident-routes.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm test:api` inteiro (com `permission-catalog.test.ts` e `audit-catalog.test.ts`) → verde; `pnpm typecheck:api`.
- [ ] **Step 5:** Commit `feat(api): supervision incident routes (OOC-173)`.

---

### Task 4: Telas

**Files:**
- Create: `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/incidents/page.tsx` (lista + filtros + resumo), `incidents/new/page.tsx`, `incidents/[incidentId]/page.tsx`, `incidents/incident-form.tsx` (client, criar/corrigir/ler + *Eliminar*), `settings/incident-types-editor.tsx` (client)
- Modify: `supervision-tabs.tsx` (aba *Incidencias* entre *Historial* e *Asignación*, para `record_own` ou `view_all`), `settings/page.tsx` (bloco *Tipos de incidencia* abaixo dos blocos), `page.tsx` (*Hoy*: botão **Registrar incidencia** no topo e um link *Incidencia* por aula da agenda, com `?teacher=`), `new/page.tsx` (botão **Registrar incidencia** no topo do formulário de supervisão)
- Modify: `packages/domain/src/supervision/agenda.ts` + `apps/api/.../DrizzleSupervisionRepository.ts` + `SupervisionAgendaRoutes.ts` + `apps/app/src/lib/backoffice/supervision-shared.ts`: `AgendaRun.teacherId: string` (o link por aula precisa do docente; o repositório já faz join em `teachers`) — ajustar os testes da agenda que montam `AgendaRun`
- Create/Modify: `apps/app/src/lib/backoffice/supervision-incidents.ts` (leituras server-side, `null` = falha), `supervision-incidents-client.ts` (escritas), `supervision-incidents-form.ts` (puro: `emptyIncidentDraft(today, teacherId?)`, `incidentDraftOf(detail)`, `incidentBodyOf(draft)`, `incidentErrorOf(reason)`, `missingIncidentFields(draft)`)
- Modify: três locales — `supervision.incidents.*`, `supervision.incident_types.*`, `help.supervision_incident_*`, as seis ações de bitácora
- Test: `apps/app/src/lib/backoffice/supervision-incidents-form.test.ts`

Comportamento fixado:
- **Incidencias:** *Mis incidencias* / *Todas* (com `view_all`); filtros na query string — mês, docente, tipo e, em *Todas* para quem atribui, quem registrou; resumo no topo: total, pontos, GRAVE, e as linhas por docente (nome, quantas, pontos, GRAVE) e por tipo; tabela com data, docente, tipo (selo *GRAVE* quando `grave`), pontos, quem registrou (em *Todas*) e o começo do *¿Qué pasó?*; a linha abre o detalhe para quem tem `record_own`. Botão **Registrar incidencia**.
- **Formulário:** data (padrão hoje, nunca depois de hoje), docente (de `/supervision/teachers`; um `?teacher=` que não está na lista é ignorado), tipo (de `/supervision/incident-types`, com os pontos ou *GRAVE* ao lado do nome), *¿Qué pasó?* obrigatório. Aviso fixo ao lado do botão de registrar: entrada tardia não é incidência, vai em *Hora de ingreso* da supervisão. No detalhe: editável por quem registrou ou `edit_all`, mostra os pontos e o GRAVE congelados e *Eliminar* com confirmação.
- **Configuración → Tipos de incidencia** (`canConfigureSupervision`): cada tipo com nome, pontos, *GRAVE*, ordem, *Guardar* e *Retirar*; um formulário *Agregar tipo*. Erros 409/422 com a mensagem própria.
- (?) em: pontos congelados (no formulário e no detalhe), GRAVE, o resumo, o aviso de entrada tardia, e em Tipos de incidencia (mudar vale daqui em diante; retirar não apaga as antigas).

- [ ] **Step 1: Testes que falham** (`supervision-incidents-form.test.ts`): `emptyIncidentDraft('2026-12-01', 't1')` → `{incidentDate: '2026-12-01', teacherId: 't1', typeId: null, description: ''}`; `missingIncidentFields` aponta `teacherId`, `typeId` e `description` (só espaços conta como vazio); `incidentBodyOf` trima a descrição; `incidentErrorOf` mapeia os sete reasons do Task 1 e cai em `'failed'` no resto; `incidentDraftOf(detail)` volta os quatro campos.
- [ ] **Step 2:** `cd apps/app && npx vitest run src/lib/backoffice/supervision-incidents-form.test.ts` → FAIL.
- [ ] **Step 3:** Implementar telas, libs, o `teacherId` na agenda e os locales (regras do skill `screen-help`).
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit && npx eslint "src/app/[locale]/backoffice/(panel)" src/lib/backoffice` → verde; chaves `help` iguais nos três idiomas; `cd ../api && npx vitest run src/tests/supervision-agenda.test.ts` ainda verde.
- [ ] **Step 5:** Preview (`academic_supervisor`): registrar uma incidência pelo link de uma aula da agenda (docente preenchido), outra GRAVE; conferir o resumo; mudar os pontos de um tipo em Configuración e conferir que a antiga manteve os seus; corrigir trocando o tipo e ver recongelar; excluir; tentar retirar até sobrar um tipo.
- [ ] **Step 6:** Commit `feat(app): supervision incidents and incident types (OOC-173)`.

---

### Task 5: Documentação e entrega

**Files:** `CLAUDE.md` (§1: o item da supervisão ganha as incidências; §8: `configure` também edita os tipos), `apps/api/CLAUDE.md` ("Supervisão de aula": rotas, congelamento, resumo, `0089`, bitácora; tirar o "Fora"), `packages/db/CLAUDE.md` (`0089`), `docs/ROADMAP.md` (linha OOC-173), `apps/app/README.md` (Incidencias, Tipos de incidencia).

- [ ] **Step 1:** Atualizar os cinco arquivos.
- [ ] **Step 2:** Portão completo (lint, typecheck dos quatro, `pnpm test:api`, app, `packages/db` e integração da API num banco recém-migrado) → verde.
- [ ] **Step 3:** Commit `docs: supervision incidents (OOC-173)`.
- [ ] **Step 4:** Revisão final do branch (revisor novo), correções, push, PR com base `feat/ooc-172-supervision-agenda` (via `gh`), link no T3, OOC-173 → *In Review*.
