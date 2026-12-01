# Formulário de supervisão (OOC-168) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A supervisora registra no backoffice a supervisão de uma aula (sub-turma), com os 15 critérios da versão 2027, e ela e a coordenação veem e corrigem os registros.

**Architecture:**
- **Dados:** três tabelas novas na migration `0086`:
  - `supervision_forms`: versão do formulário, append-only, semeada com a 2027;
  - `supervisions`: editável, com exclusão lógica;
  - `supervision_scores`: uma linha por critério.
- **Domínio:** `packages/domain/src/supervision/`, com tipos, validação, porta de repositório e usecases.
- **API:** rotas em `apps/api/src/http/supervision/`, sob três permissões novas da área `supervision`.
- **Tela:** seção nova `/backoffice/supervision`, atrás da flag `backoffice.supervision`.

**Tech Stack:** Drizzle + Postgres, Fastify + zod (`RouteBuilder`), Next.js App Router + next-intl + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-supervision-form-design.md`. Leia antes de qualquer tarefa.

**Molde no código:** a caixa do Libro de Reclamaciones (OOC-58) passa pelas mesmas camadas. Use-a como referência de forma:

| Camada | Arquivo de referência |
| --- | --- |
| Migration | `packages/db/migrations/0079_complaint_events.sql` |
| Erros do domínio | `packages/domain/src/complaint/errors.ts` |
| Usecases | `packages/domain/src/complaint/ComplaintInboxUseCases.ts` |
| Rotas | `apps/api/src/http/complaint/ComplaintInboxRoutes.ts` |
| Repositório e teste contra o banco | `apps/api/src/infra/persistence/complaint/` |
| Teste de rotas e autorização | `apps/api/src/tests/complaint-inbox.test.ts` |
| Tela | `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/complaints/` |
| Leitura e escrita no app | `apps/app/src/lib/backoffice/complaints*.ts` |
| Entrada no menu | `apps/app/src/app/[locale]/backoffice/(panel)/layout.tsx` (linhas ~88–155) |

## Global Constraints

- Branch `feat/ooc-168-supervision-form`, no worktree `/home/miguel/projects/only-one-coin-ooc-168`. Nunca no checkout principal.
- Commits, comentários e nomes em inglês. Toda mensagem termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Toda string visível sai dos locales** `apps/app/src/messages/backoffice/{es-PE,pt-BR,en}.json`, com as mesmas chaves nos três. Nenhum enum ou código aparece na tela.
- **Exceção:** os nomes dos critérios e dos grupos são dado da versão do formulário, em espanhol, lidos da API.
- **Escala**, em `supervision.scale.*`: 5 Destacado · 4 Logrado · 3 En proceso · 2 Inicio · 1 No cumple.
- **Hora de ingreso**, com os textos do formulário 2027: `early` = *Ingresó 5 min antes*, `on_time` = *Hora exacta*, `late_minor` = *Retraso leve (2–5 min)*, `late_moderate` = *Retraso moderado (10–15 min)*, `late_major` = *Retraso mayor (+15 min)*.
- **Dispositivo:** `audio` *Audio*, `camera` *Cámara*, `connection` *Conexión*, `device` *Dispositivo*, `none` *Ninguno*. É múltipla escolha, e `none` só vem sozinho.
- **Limites dos números:** `session_number` ≥ 1 · `students_connected` ≥ 0 · `classroom_count` ≥ 1 · nota de 1 a 5, inteira.
- **Textos de feedback:** opcionais, até 5.000 caracteres cada, com trim. Vazio depois do trim vira `null`.
- **`session_date`:** dia de calendário em Lima (`YYYY-MM-DD`), nunca depois de hoje em Lima.
- **Sub-turma que pode ser supervisionada:**
  - turma `in_progress` ou `finished`, `deleted_at is null`, `erased_at is null` e `is_demo = false`;
  - sub-turma com `deleted_at is null` e `teacher_id is not null`.
- **Uma supervisão viva por supervisora + sub-turma + `session_date`** (índice único parcial). A segunda é 409 `supervision.already_recorded`.
- **`audit_log`:** só ids e nomes de campos, nunca nota nem texto.
- **Mudanças em `apps/api/src/app.ts`:** só registrar rotas. O container ganha `useCases.supervision`.

## Review Focus

1. **Supervisora que abre o id de outra pela URL ou pela API** deve receber 404, nunca os dados. Teste na Task 3: `GET` e `PUT /supervisions/:id` de outra supervisora → 404.
2. **Sub-turma que perde o docente, ou turma fechada, entre abrir o formulário e enviar**: o `POST` recusa com 422 `supervision.module_run_not_supervisable`, não grava pela metade. Teste na Task 3, no teste contra o banco: turma `closed` → 422.
3. **Notas faltando ou com critério que não existe na versão** (corpo montado à mão) dão 422 `supervision.scores_mismatch`, e nada é gravado. Teste na Task 2 (validação) e na Task 3 (rota).
4. **Corrigir uma supervisão antiga depois que a turma foi a `closed`** deve funcionar: corrigir não olha o estado da turma. Teste na Task 3, no teste contra o banco.
5. **Docente trocado na sub-turma depois da supervisão**: a supervisão continua mostrando o docente do dia (o `teacher_id` congelado). Teste na Task 3, no teste contra o banco.

---

### Task 1: Tabelas, migration `0086` e semente da versão 2027

**Files:**
- Modify: `packages/db/src/schema.ts` (perto de `classGroupModules`)
- Create: `packages/db/migrations/0086_supervisions.sql`, gerada por `pnpm --filter @ooc/db db:generate` e completada à mão; mais `meta/0086_snapshot.json` e `meta/_journal.json`, gerados
- Modify: `packages/db/tests/privileges.test.ts`
- Modify: `packages/db/CLAUDE.md` (entrada da `0086`) e `CLAUDE.md` raiz, §6 "Delete físico" (`supervision_forms` na lista de append-only)

**Interfaces:**
- Produces (Drizzle, exportados de `@ooc/db`): `supervisionForms`, `supervisions` e `supervisionScores`, com estas colunas:
  - `supervisionForms`: `id`, `version` (text, unique), `criteria` (jsonb, `$type<SupervisionFormGroupJson[]>`), `createdAt`.
  - `supervisions`:
    - ids: `id`, `formId` → `supervision_forms`, `supervisorUserId` (text, FK à mão para `"user"`), `classGroupModuleId` → `class_group_modules`, `teacherId` → `teachers`;
    - congelados: `module` (int, null), `fullCourse` (bool), `slots` (jsonb);
    - aula: `sessionDate` (date, mode string), `sessionNumber`, `studentsConnected`, `classroomCount`;
    - `deviceIssues` (text[]), `arrival` (text), `requiresFollowUp` (bool);
    - `positiveNotes` e `improvementNotes` (text, null);
    - `createdAt`, `updatedAt` e `softDeletable()`.
  - `supervisionScores`: `supervisionId` → `supervisions`, `criterionKey` (text), `score` (smallint), com PK composta `(supervisionId, criterionKey)`.
  - Todas as FKs com `onDelete: "restrict"`.

- [ ] **Step 1: Escrever os testes de privilégio que falham** em `packages/db/tests/privileges.test.ts`, seguindo o bloco de `complaint_events`:
  - `UPDATE supervision_forms` e `DELETE FROM supervision_forms` como `ooc_app` são recusados (permission denied);
  - `TRUNCATE supervision_forms` como dono é recusado pelo trigger.
- [ ] **Step 2: Rodar e ver falhar.** Postgres local pela netns do podman (memória `local-postgres-podman-netns`), com `pnpm --filter @ooc/db test`. Esperado: FAIL, a relação não existe.
- [ ] **Step 3: Escrever as tabelas em `schema.ts` e gerar a migration** com `pnpm --filter @ooc/db db:generate`. Renomear para `0086_supervisions.sql` se o nome gerado for outro. CHECKs no `schema.ts`:
  - `supervisions_session_number_check` (`>= 1`), `supervisions_students_connected_check` (`>= 0`), `supervisions_classroom_count_check` (`>= 1`);
  - `supervisions_arrival_check` (`in ('early','on_time','late_minor','late_moderate','late_major')`);
  - `supervisions_device_issues_check`: `cardinality(device_issues) >= 1 and device_issues <@ array['audio','camera','connection','device','none'] and (not 'none' = any(device_issues) or cardinality(device_issues) = 1)`;
  - `supervisions_notes_check` (cada texto nulo ou `length` entre 1 e 5000);
  - `supervisions_module_check` (`module is null or module > 0`);
  - `supervision_scores_score_check` (`score between 1 and 5`).

  Índices:
  - `supervisions_supervisor_run_day_uidx`: único em `(supervisor_user_id, class_group_module_id, session_date) where deleted_at is null`;
  - `supervisions_supervisor_day_idx` em `(supervisor_user_id, session_date)`;
  - `supervisions_teacher_day_idx` em `(teacher_id, session_date)`;
  - `supervisions_session_date_idx` em `(session_date)`.
- [ ] **Step 4: Completar o SQL à mão**, depois do gerado e com comentários como na `0079`:
  - FK `supervisions_supervisor_user_id_user_fk` → `"user"("id") ON DELETE restrict`;
  - `REVOKE UPDATE, DELETE ON supervision_forms FROM ooc_app;` mais o trigger `supervision_forms_append_only` com `forbid_history_rewrite()`;
  - o `INSERT` da versão `2027`, com o JSON abaixo exatamente.

  As chaves `A1`…`E4` ficam estáveis entre versões:
  ```json
  [{"key":"A","label":"Dominio del contenido","criteria":[{"key":"A1","label":"Domina el tema"},{"key":"A2","label":"Contenido adecuado al nivel"},{"key":"A3","label":"Uso de ejemplos y recursos"}]},
   {"key":"B","label":"Desarrollo de la clase","criteria":[{"key":"B1","label":"Voz clara y audible"},{"key":"B2","label":"Dinamismo, lenguaje corporal, interacción"},{"key":"B3","label":"Explicaciones claras"}]},
   {"key":"C","label":"Evaluaciones","criteria":[{"key":"C1","label":"Evaluaciones alineadas a lineamientos"}]},
   {"key":"D","label":"Gestión digital","criteria":[{"key":"D1","label":"Organización del Classroom"},{"key":"D2","label":"Publicación oportuna de anuncios y grabaciones"},{"key":"D3","label":"Compartir materiales en el espacio correspondiente"},{"key":"D4","label":"Publicación oportuna de notas"}]},
   {"key":"E","label":"Comportamiento profesional","criteria":[{"key":"E1","label":"Puntualidad (inicio y cierre)"},{"key":"E2","label":"Cámara encendida"},{"key":"E3","label":"Trato respetuoso"},{"key":"E4","label":"Atención a dudas"}]}]
  ```
- [ ] **Step 5: Rodar `pnpm --filter @ooc/db test` e ver passar**, inclusive "migrations em banco limpo".
- [ ] **Step 6: Documentar** a `0086` em `packages/db/CLAUDE.md` (o que cada tabela guarda e por que só `supervision_forms` é append-only) e acrescentar `supervision_forms (0086)` à lista do §6 da raiz.
- [ ] **Step 7: Commit** `feat(db): supervision form versions, supervisions and their scores (OOC-168)`.

### Task 2: Domínio — validação, usecases, permissões e bitácora

**Files:**
- Create em `packages/domain/src/supervision/`:
  - `Supervision.ts`: tipos, constantes e validação;
  - `errors.ts`;
  - `ports/ISupervisionRepository.ts`;
  - `SupervisionUseCases.ts`;
  - `Supervision.test.ts` e `SupervisionUseCases.test.ts`.
- Modify:
  - `packages/domain/src/index.ts`: exportar o módulo;
  - `packages/domain/src/identity/permissionCatalog.ts`: a área `supervision` em `PERMISSION_AREAS`, depois de `teachers`, e as três permissões;
  - `packages/domain/src/identity/auditCatalog.ts`: `supervision.recorded` e `supervision.updated`.

**Interfaces:**
- Produces (todas exportadas de `@ooc/domain`):
  ```ts
  export const SUPERVISION_ARRIVALS = ["early","on_time","late_minor","late_moderate","late_major"] as const;
  export type SupervisionArrival = (typeof SUPERVISION_ARRIVALS)[number];
  export const SUPERVISION_DEVICE_ISSUES = ["audio","camera","connection","device","none"] as const;
  export type SupervisionDeviceIssue = (typeof SUPERVISION_DEVICE_ISSUES)[number];
  export const MAX_SUPERVISION_NOTES_LENGTH = 5000;

  export interface SupervisionFormGroup { key: string; label: string; criteria: { key: string; label: string }[] }
  export interface SupervisionForm { id: string; version: string; groups: SupervisionFormGroup[] }

  /** What the person fills in — the same body for recording and correcting. */
  export interface SupervisionFields {
    sessionDate: string; sessionNumber: number; studentsConnected: number; classroomCount: number;
    deviceIssues: SupervisionDeviceIssue[]; arrival: SupervisionArrival; requiresFollowUp: boolean;
    positiveNotes: string | null; improvementNotes: string | null;
    scores: Record<string, number>;
  }

  export interface SupervisableModuleRun {
    classGroupModuleId: string; classGroupId: string; classGroupCode: string;
    courseName: string; periodName: string; teacherId: string; teacherName: string;
    module: number | null; fullCourse: boolean; slots: WeeklySlot[];
  }

  export interface SupervisionRecord extends SupervisionFields {
    id: string; formId: string; formVersion: string;
    supervisorUserId: string; supervisorName: string | null;
    classGroupModuleId: string; classGroupId: string; classGroupCode: string; courseName: string;
    teacherId: string; teacherName: string; module: number | null; fullCourse: boolean; slots: WeeklySlot[];
    createdAt: Date; updatedAt: Date;
  }

  /** Trims notes (blank → null) and throws the errors below; `today` is Lima's calendar day. */
  export function normalizeSupervisionFields(fields: SupervisionFields, form: SupervisionForm, today: string): SupervisionFields;
  /** Names of the fields that differ (`scores` as one name), for the audit log. */
  export function changedSupervisionFields(before: SupervisionFields, after: SupervisionFields): string[];
  /** Lima's calendar day of an instant, `YYYY-MM-DD`. Reuse an existing helper if one exists. */
  export function limaCalendarDay(now: Date): string;

  export interface ISupervisionRepository {
    currentForm(): Promise<SupervisionForm | null>;
    formById(id: string): Promise<SupervisionForm | null>;
    supervisableRuns(): Promise<SupervisableModuleRun[]>;
    supervisableRun(classGroupModuleId: string): Promise<SupervisableModuleRun | null>;
    /** One transaction: row + scores + audit `supervision.recorded`. Unique hit → SupervisionAlreadyRecordedError. */
    create(input: { form: SupervisionForm; run: SupervisableModuleRun; supervisorUserId: string; fields: SupervisionFields }): Promise<{ id: string }>;
    findById(id: string): Promise<SupervisionRecord | null>;   // live rows only
    /** One transaction: update + replace scores + audit `supervision.updated` {supervisionId, fields}. */
    update(input: { id: string; actorId: string; fields: SupervisionFields; changed: string[] }): Promise<void>;
    list(input: { supervisorUserId: string | null; page: number; pageSize: number }): Promise<{ items: SupervisionRecord[]; total: number }>;
  }
  ```
- **Erros** (`errors.ts`, mesmo formato de `complaint/errors.ts`):
  - `SupervisionNotFoundError` (404, `supervision.not_found`);
  - `SupervisionFormMissingError` (404, `supervision.form_missing`);
  - `SupervisionModuleRunNotSupervisableError` (422, `supervision.module_run_not_supervisable`);
  - `SupervisionSessionDateInFutureError` (422, `supervision.session_date_in_future`);
  - `SupervisionScoresMismatchError` (422, `supervision.scores_mismatch`);
  - `SupervisionFieldInvalidError` (422, `supervision.field_invalid`, com `path`);
  - `SupervisionAlreadyRecordedError` (409, `supervision.already_recorded`).
- **Usecases** (`BaseUseCase`). O `actorId` vem sempre da sessão:
  - `GetCurrentSupervisionFormUseCase`: `void → SupervisionForm`. Sem versão é `SupervisionFormMissingError`.
  - `ListSupervisableModuleRunsUseCase`: `void → SupervisableModuleRun[]`.
  - `RecordSupervisionUseCase`: `{ actorId, classGroupModuleId, fields } → { id }`. Lê a versão vigente e a sub-turma (`null` é `ModuleRunNotSupervisable`), normaliza e cria.
  - `ListSupervisionsUseCase`: `{ supervisorUserId: string | null; page; pageSize } → { items, total }`.
  - `GetSupervisionUseCase`: `{ id; actorId; canViewAll } → SupervisionRecord`. É `NotFound` quando não existe, ou quando `!canViewAll && record.supervisorUserId !== actorId`.
  - `CorrectSupervisionUseCase`: `{ id; actorId; canEditAll; fields } → void`.
    - O escopo é o mesmo, com `canEditAll`.
    - Normaliza contra a versão da própria supervisão (`formById(record.formId)`), não a vigente.
    - Sem campo mudado, não chama `update` (no-op).
- **Permissões** (no catálogo, acesso e padrões):
  - `supervision.record_own`: `edit`, padrão `["master","admin","academic_supervisor"]`;
  - `supervision.view_all`: `view`, mesmo padrão;
  - `supervision.edit_all`: `edit`, mesmo padrão.

- [ ] **Step 1: Escrever os testes que falham** em `Supervision.test.ts`:
  - `normalizeSupervisionFields`:
    - aceita as 15 notas da versão 2027 (fixture com os grupos da Task 1);
    - sem `E4` é `scores_mismatch`; com `Z9` a mais também;
    - nota `0`, `6` e `3.5` são `field_invalid` com `path` `scores.A1`;
    - `sessionDate` `"2026-12-02"` com `today = "2026-12-01"` é `session_date_in_future`, e o mesmo dia passa;
    - `deviceIssues` `[]` e `["none","audio"]` são `field_invalid`;
    - `classroomCount: 0` é `field_invalid`;
    - `positiveNotes: "   "` vira `null`;
    - nota com 5.001 caracteres é `field_invalid`.
  - `changedSupervisionFields`: uma nota diferente dá `["scores"]`; `arrival` e `requiresFollowUp` dão os dois nomes.
  - `limaCalendarDay(new Date("2026-12-02T03:00:00Z"))` é `"2026-12-01"`.
- [ ] **Step 2: Escrever os testes que falham** em `SupervisionUseCases.test.ts`, com o repositório em memória:
  - Get de outra supervisora com `canViewAll: false` → `SupervisionNotFoundError`; com `true`, devolve.
  - Correct de outra com `canEditAll: false` → `NotFound`.
  - Correct sem mudança não chama `update`.
  - Correct normaliza pela versão da supervisão quando a vigente é outra.
  - Record numa sub-turma que `supervisableRun` devolve `null` → `ModuleRunNotSupervisable`.
- [ ] **Step 3: Rodar `pnpm --filter @ooc/domain test supervision` e ver os dois arquivos falharem.**
- [ ] **Step 4: Implementar** `Supervision.ts`, `errors.ts`, a porta e os usecases com as assinaturas acima. Exportar em `index.ts`.
- [ ] **Step 5: Acrescentar a área, as três permissões e as duas ações** em `auditCatalog.ts`, no formato das entradas vizinhas. Os campos `supervisionId`, `classGroupModuleId` e `teacherId` apontam o registro.
- [ ] **Step 6: Rodar `pnpm --filter @ooc/domain test` e `pnpm --filter @ooc/domain typecheck` e ver tudo passar.**
- [ ] **Step 7: Commit** `feat(domain): supervision form validation, scope and use cases (OOC-168)`.

### Task 3: API — repositório, rotas e autorização

**Files:**
- Create:
  - `apps/api/src/infra/persistence/supervision/DrizzleSupervisionRepository.ts`;
  - `apps/api/src/infra/persistence/supervision/Supervision.integration.test.ts`;
  - `apps/api/src/http/supervision/SupervisionRoutes.ts`;
  - `apps/api/src/tests/supervision-routes.test.ts`.
- Modify:
  - `apps/api/src/container.ts`: `useCases.supervision = { form, runs, record, list, get, correct }`;
  - `apps/api/src/app.ts`: registrar as 7 rotas, ao lado das de complaints;
  - `apps/api/src/tests/permission-catalog.test.ts`: `"supervision.edit_all"` em `ROUTELESS`;
  - `apps/api/CLAUDE.md`: seção "Supervisão de aula" (mecanismo: tabelas, rotas, escopo, erros, bitácora).

**Interfaces:**
- Consumes: Task 1 (tabelas) e Task 2 (porta, usecases, erros e tipos).
- **Produces (contrato HTTP lido pela Task 4).** Datas em ISO 8601 UTC e `sessionDate` em `YYYY-MM-DD`:
  - `GET /supervision/form` (`.can("supervision.record_own")`) → `{ id, version, groups }`.
  - `GET /supervision/module-runs` (`record_own`) → `{ items: SupervisableModuleRun[] }`, ordenado por docente, depois código.
  - `POST /supervisions` (`record_own`). Corpo `{ classGroupModuleId, ...SupervisionFields }` → 201 `{ id }`. Erros 404, 409 e 422.
  - `GET /supervisions/mine?page=` (`record_own`) → `{ items: SupervisionRow[], total, page, pageSize }`, com `pageSize` 50 e `supervisorUserId` = sessão.
  - `GET /supervisions?page=` (`.can("supervision.view_all")`) → o mesmo formato, de todas.
  - `GET /supervisions/:id` (`record_own`) → `SupervisionDetail`. `canViewAll` vem de `container.identity.staffAccess.permissionsOf(request.currentUser!).has("supervision.view_all")`.
  - `PUT /supervisions/:id` (`record_own`). Corpo `SupervisionFields` → 204. `canEditAll` sai do mesmo jeito, com `supervision.edit_all`.
  - **Tipos de resposta:**
    - `SupervisionRow` = `{ id, sessionDate, sessionNumber, teacherName, courseName, classGroupCode, module, fullCourse, slots, supervisorName, hasWrittenFeedback, createdAt }`.
    - `SupervisionDetail` = `SupervisionRow` + `{ formId, formVersion, groups, classGroupModuleId, supervisorUserId, studentsConnected, classroomCount, deviceIssues, arrival, requiresFollowUp, positiveNotes, improvementNotes, scores, canEdit }`.
    - `hasWrittenFeedback` = algum dos dois textos com mais de 3 caracteres.
    - `canEdit` = é da sessão ou a sessão tem `edit_all`.
  - Ordem das listas: `session_date desc, created_at desc`.

- [ ] **Step 1: Escrever o teste contra o banco que falha** (`Supervision.integration.test.ts`), no molde de `ComplaintInbox.integration.test.ts`, com transação desfeita.
  - **Semeadura:** curso, período, turma `in_progress`, sub-turma com docente e um usuário staff.
  - **Casos:**
    - `supervisableRuns` traz a sub-turma, e não traz depois de `UPDATE class_groups SET status='closed'`, nem com `teacher_id` nulo, nem com `is_demo`;
    - `create` grava a linha, as 15 notas e o `audit_log` `supervision.recorded` sem nota;
    - um segundo `create` mesma supervisora/sub-turma/dia lança `SupervisionAlreadyRecordedError`;
    - `update` depois da turma ir a `closed` grava e registra `supervision.updated` com `fields`;
    - trocar o `teacher_id` da sub-turma depois não muda o `teacherName` de `findById`;
    - `list({supervisorUserId})` não traz a de outro usuário.
- [ ] **Step 2: Rodar `pnpm test:api:db` (Postgres da netns) e ver falhar.**
- [ ] **Step 3: Implementar `DrizzleSupervisionRepository`.**
  - `supervisorName` vem de `"user".name` por join, como as outras leituras de nome de staff.
  - A violação do índice único (23505 com aquele nome de constraint) vira `SupervisionAlreadyRecordedError`.
  - Ligar no container.
- [ ] **Step 4: Rodar `pnpm test:api:db` e ver passar.**
- [ ] **Step 5: Escrever o teste de rotas que falha** (`supervision-routes.test.ts`), no molde de `complaint-inbox.test.ts`, com o repositório em memória no container:
  - cada rota com um cargo sem a permissão (`billing`) → 403;
  - `support` em `GET /supervisions` → 403;
  - conta de cargo `custom` só com `record_own`: `POST` → 201;
    - `GET /supervisions/mine` traz só as dela;
    - `GET` e `PUT /supervisions/:id` de outra → 404;
    - `GET /supervisions` → 403;
  - `academic_supervisor` lê e corrige a de outra;
  - corpo sem `E4` → 422 com `reason` `supervision.scores_mismatch`;
  - `sessionDate` de amanhã → 422 `supervision.session_date_in_future`.
- [ ] **Step 6: Escrever `SupervisionRoutes.ts`** (`.docs`, `.can`, `.params`/`.body`/`.query` em zod, `.response` 200/201/204/403/404/409/422). Registrar em `app.ts` e pôr `supervision.edit_all` em `ROUTELESS`.
- [ ] **Step 7: Rodar** `pnpm --filter @ooc/api test` (inclui `permission-catalog.test.ts` e `audit-catalog.test.ts`) e `pnpm --filter @ooc/api typecheck`. Esperado: PASS.
- [ ] **Step 8: Escrever a seção "Supervisão de aula" em `apps/api/CLAUDE.md`.**
- [ ] **Step 9: Commit** `feat(api): supervision routes, scope by the recording supervisor (OOC-168)`.

### Task 4: Tela — seção Supervisión no backoffice

**Files:**
- Create:
  - `apps/app/src/lib/backoffice/supervision.ts`: tipos do contrato da Task 3 e leituras no servidor com `apiFetch`. `null` = a leitura falhou.
  - `apps/app/src/lib/backoffice/supervision-client.ts`: `recordSupervision(body)` e `correctSupervision(id, body)`. Devolvem `{ ok: true, id? }` ou `{ ok: false, error: SupervisionErrorKey, path?: string }`, com `SupervisionErrorKey` = `'not_supervisable' | 'date_in_future' | 'scores_mismatch' | 'field_invalid' | 'already_recorded' | 'not_found' | 'failed'`.
  - Em `apps/app/src/app/[locale]/backoffice/(panel)/(gated)/supervision/`:
    - `layout.tsx`: `requireFeature('backoffice.supervision')`;
    - `page.tsx`: a lista, com abas *Mis supervisiones* / *Todas*;
    - `new/page.tsx`: lê a versão e as sub-turmas, renderiza `<SupervisionForm mode="create">`;
    - `[supervisionId]/page.tsx`: detalhe, com `<SupervisionForm mode="edit"|"read">` conforme `canEdit`;
    - `supervision-form.tsx`: client component;
    - `supervision-form.test.tsx`.
- Modify:
  - `apps/app/src/lib/backoffice/permissions.ts`: `canRecordSupervision` (`record_own`) e `canViewAllSupervisions` (`view_all`);
  - `apps/app/src/lib/feature-flags/registry.ts`: `'backoffice.supervision'` (`surface: 'backoffice'`, `parent: 'backoffice'`, `production: false`), com comentário no estilo vizinho;
  - `apps/app/src/app/[locale]/backoffice/(panel)/layout.tsx`: item `supervision` no menu, com a flag e `canRecordSupervision || canViewAllSupervisions`;
  - `apps/app/src/components/backoffice/bo-sidebar.tsx`: ícone `ClipboardCheck` para `supervision`;
  - os três `apps/app/src/messages/backoffice/*.json`:
    - `nav.supervision`;
    - o bloco `supervision.*` com textos, escala, opções, erros e ajuda;
    - os rótulos de permissão `supervision.record_own|view_all|edit_all` e da área `supervision`, no mesmo bloco das permissões de `complaints`.

**Interfaces:**
- Consumes: o contrato HTTP da Task 3. Escreve pelo proxy `/api/v1`, como `complaints-client.ts`.
- `SupervisionForm` (props): `{ mode: 'create' | 'edit' | 'read'; form: SupervisionFormDef; runs?: SupervisableRun[]; initial?: SupervisionDetail }`.
  - Depois de criar, navega para `/backoffice/supervision/<id>`.
  - Depois de corrigir, `router.refresh()` com aviso de sucesso.

- [ ] **Step 1: Escrever o teste que falha** em `supervision-form.test.tsx` (Testing Library, mesmo setup dos testes de componente existentes):
  - **Envio desabilitado:** o botão *Registrar supervisión* fica desabilitado até preencher a sub-turma, a data, o nº da sessão, as 15 notas, alunos conectados, classrooms, dispositivo, ingresso e seguimento.
  - **Ninguno:** marcar *Ninguno* desmarca *Audio*, e marcar *Audio* desmarca *Ninguno*.
  - **Sub-turma escolhida:** mostra docente, módulo e horário só para leitura.
  - **Modo `read`:** nenhum campo editável.
  - **Erro da API:** a resposta `{ ok: false, error: 'already_recorded' }` mostra `supervision.errors.already_recorded`.
- [ ] **Step 2: Rodar `pnpm --filter @ooc/app test supervision-form` e ver falhar.**
- [ ] **Step 3: Implementar `supervision.ts`, `supervision-client.ts`, `permissions.ts`, a flag e o componente.**
  - **Seções do formulário** (ordem do spec): Aula · Notas · Datos de la clase · Feedback.
  - **Grade de notas:** um radio group 1–5 por critério, agrupado por grupo, com a legenda da escala no topo da seção. No celular, cada critério vira um bloco com os 5 botões em linha (`apps/app/CLAUDE.md`, regras de celular, e `AutoGrid`).
  - **Seletor de sub-turma:** combobox com busca, cada opção "Docente · Curso · Módulo N (ou *Curso completo*) · horário · código". O horário é formatado com o helper de slots que as telas de turma já usam.
  - **Data da aula:** campo de data com `max` = hoje.
- [ ] **Step 4: Implementar as páginas.**
  - **Lista:** colunas data da aula, docente, curso/código, módulo, horário, supervisora (só em *Todas*), selo *Con feedback*/*Sin feedback*. Paginação no padrão das listas do painel.
  - **Estados:** vazio com convite para *Nueva supervisión*, e erro de leitura com `settings.rules_load_error_*` ou equivalente.
  - **Abas:** *Todas* só aparece com `view_all`, e quem só tem `view_all` abre direto nela.
- [ ] **Step 5: Ajuda de tela (skill `screen-help`).** Usar (?) `HelpField` em: sub-turma ("solo aparecen aulas en curso o finalizadas con docente"), fecha de la sesión ("el día de la clase, no el de hoy: cuenta en ese mes"), N.° de sesión, alumnos conectados, ¿Requiere seguimiento?, e na legenda da escala.
- [ ] **Step 6: Rodar** `pnpm --filter @ooc/app test`, `pnpm --filter @ooc/app typecheck` e `pnpm --filter @ooc/app lint`. Esperado: PASS, inclusive `permission-matrix.test.ts`, a paridade de chaves dos locales e `no-literal-string`.
- [ ] **Step 7: Ver a tela funcionando (skill `preview`)** com uma conta `academic_supervisor` e a flag ligada localmente:
  - criar uma supervisão e ver na lista;
  - corrigir uma nota e ver a bitácora com `supervision.updated`;
  - abrir em largura de celular.
- [ ] **Step 8: Commit** `feat(app): supervision section with the class supervision form (OOC-168)`.

### Task 5: Documentação viva e PR

**Files:**
- Modify: `CLAUDE.md` raiz, §1 (item "Formulário de supervisão (OOC-168)": o que é, escopo pela supervisora até a OOC-169, flag desligada, "a confirmar com o dono") e §8 (o parágrafo do Módulo de Supervisión cita as permissões que nasceram).
- Modify: `docs/ROADMAP.md`, com a linha da OOC-168 (🟡 atrás da flag: a OOC-169 e a OOC-172 completam).
- Modify: `apps/app/README.md`, "Estado por tela", com `/backoffice/supervision`.
- Add: o spec e este plano, já no branch.

- [ ] **Step 1: Escrever as três atualizações**, sem duplicar o que já está em `apps/api/CLAUDE.md` e `packages/db/CLAUDE.md` (§10 da raiz).
- [ ] **Step 2: Rodar a suíte inteira** (`pnpm typecheck`, `pnpm lint`, `pnpm test`) e ver tudo verde.
- [ ] **Step 3: Commit** `docs: supervision form (OOC-168)`, fazer push e abrir o PR em inglês com o resumo, o que fica para a OOC-169 e a OOC-172, e as escolhas a confirmar do spec. Ligar o PR à thread (`link_pull_request`) e mover a OOC-168 para *In Review* no NR Hub.
