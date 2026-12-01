# Base do Módulo de Supervisión (OOC-169, OOC-172, OOC-173) — design

Data: 01/12/2026 · Tickets: [OOC-169](https://nr-hub.fly.dev/w/software-house/issues/OOC-169) · [OOC-172](https://nr-hub.fly.dev/w/software-house/issues/OOC-172) · [OOC-173](https://nr-hub.fly.dev/w/software-house/issues/OOC-173) · Fase: Módulo de Supervisión

Constrói sobre o formulário de supervisão (OOC-168, `docs/superpowers/specs/2026-12-01-supervision-form-design.md`, no ar atrás da flag `backoffice.supervision`, desligada em produção).

## Por quê

Hoje cada supervisora trabalha numa planilha própria (aba HORARIOS OF) e num Apps Script que monta a agenda do dia (aba HOY). A coordenação distribui as aulas à mão, e as faltas fora da aula vão para a aba INCIDENCIAS da planilha BASE. O formulário da OOC-168 já está no painel, mas a supervisora ainda escolhe a aula numa lista de todas as sub-turmas, sem saber quais são dela nem em que bloco caem.

Esta base leva para o painel:

- **a distribuição** (quem supervisiona qual aula) — OOC-169;
- **o dia de trabalho** (revisar os Classrooms, escolher uma aula por bloco, registrar, ver o histórico) — OOC-172;
- **as incidências**, com os pontos que a pirâmide (OOC-214) vai somar — OOC-173.

## Objetivos

- A coordenação atribui sub-turmas a supervisoras, inclusive a si mesma, e troca a atribuição.
- A supervisora abre a tela e vê, para o dia escolhido, os Classrooms a revisar e as aulas atribuídas a ela por bloco de horário; *Concluir* abre o formulário da OOC-168 já preenchido.
- A aula supervisionada fica marcada só naquele dia; no dia seguinte volta a aparecer.
- O histórico filtra por mês e docente (e por supervisora, para a coordenação).
- Supervisoras e coordenação registram incidências; cada uma guarda os pontos e o marcador GRAVE do dia em que foi registrada.
- Blocos de horário, tipos de incidência e pontos são dado editado pela coordenação de supervisão, nunca constante no código.

## Não objetivos

- **Registro da revisão de Classrooms** (marcar "revisado" por Classroom e dia): a lista basta, como a OOC-172 propõe. O que a supervisora achar vira incidência ou nota no critério D da próxima supervisão. Volta se o cliente pedir.
- **Meta e atraso por supervisora** (CONTROL SUPERVISORAS, "Por llenar"): fora, como dizia o ticket original. A confirmar com o cliente.
- **Calendário de feriados:** num feriado a agenda aparece normalmente e a supervisora simplesmente não registra (proposta da OOC-172).
- **Sugestão do número da sessão:** continua digitado. A sub-turma não guarda quando o aluno entrou nela, então não há uma conta confiável.
- **Pirâmide, métricas, reportes** (OOC-214, OOC-175, OOC-174) e **migração do histórico** (OOC-179).
- **Agenda e regras do script que dependem de idioma** ("bloco só com aulas de outros idiomas não é exigido", "aula larga" por idioma): o painel não faz nada por idioma (§1).

## Anti-objetivos

- A supervisora vendo, registrando ou corrigindo o que não é dela por um id vindo da tela. Todo escopo é checado na API.
- O docente digitado ou escolhido fora do quadro.
- Bloco, tipo de incidência ou ponto fixos no código.
- Mudar um tipo de incidência reescrevendo os pontos de incidências antigas.
- O docente vendo qualquer coisa disto. O portal do docente fica intocado.

## Decisões tomadas na conversa (Miguel, 01/12/2026)

- **Só aulas atribuídas.** A supervisora registra supervisão apenas em sub-turma atribuída a ela; vale também para a coordenação (*Mis aulas*). O *Nueva supervisión* solto, com todas as sub-turmas, sai. O `POST /supervisions` passa a recusar sub-turma não atribuída à sessão.
- **Abordagem A para a atribuição:** tabela própria `supervision_assignments`, N supervisoras por sub-turma.
- **Revisão de Classrooms sem registro; meta e atraso fora** (acima).
- **Três PRs, nesta ordem:** OOC-169 → OOC-172 → OOC-173. Em sequência, não em paralelo, para as migrations não disputarem número.

## Abordagens consideradas

**Onde fica a atribuição.**

1. **Tabela `supervision_assignments`** (supervisora, sub-turma, quem atribuiu, quando, `deleted_at`). N supervisoras por sub-turma; trocar deixa rastro. **Escolhida.**
2. **Coluna `supervisor_user_id` na sub-turma.** Mais simples, mas uma supervisora por aula: a coordenação supervisionando em *Mis aulas* a mesma aula de uma supervisora já quebraria.

**Onde a agenda é calculada.** Na API, por uma função pura do domínio, e não na tela: o escopo ("só as atribuídas") é do servidor, e a regra bloco × horário precisa de teste. Sem alternativa real.

**Onde ficam os blocos.** Uma coluna em `platform_settings`, como os outros números de regra (§5 da raiz). Uma tabela própria só valeria se o bloco ganhasse atributos (nome, turno); hoje é só uma hora.

## Desenho

### Permissões (`packages/domain/src/identity/permissionCatalog.ts`)

Duas novas na área `supervision`, cada uma entrando no catálogo no PR da rota que a usa, com rótulo nos três locales:

| Permissão | Acesso | Padrão | Entra em |
| --- | --- | --- | --- |
| `supervision.assign` | edit | `master`, `admin`, `academic_supervisor` | OOC-169 |
| `supervision.configure` | edit | `master`, `admin`, `academic_supervisor` | OOC-172 |

`supervision.configure` edita os blocos e os tipos de incidência: os valores são da Coordinación (resposta do cliente na OOC-173), não do `admin` em Configuração geral (`settings.edit`). A OOC-214 vai pôr os parâmetros da pirâmide na mesma permissão.

Nenhuma das duas entra em `MFA_SENSITIVE_PERMISSIONS`: não mexem em dinheiro, equipe nem regra acadêmica.

### PR 1 — Atribuição (OOC-169)

**Dados (migration `0087`).** `supervision_assignments`:

- `id`, `supervisor_user_id` (FK para `"user"` escrita à mão, como na `0086`), `class_group_module_id` (FK `class_group_modules`, restrict), `assigned_by_user_id` (FK `"user"`), `created_at`, `deleted_at`.
- Índice único parcial `(supervisor_user_id, class_group_module_id) where deleted_at is null`: uma atribuição viva por par. Atribuir de novo um par já vivo é idempotente (não grava nada).
- Índice `(class_group_module_id) where deleted_at is null`.
- Tirar a atribuição é `deleted_at`, nunca DELETE (soft delete normal; a tabela entra na lista de `deleted_at` da raiz §6 e em `packages/db/tests/soft-delete.test.ts` se a convenção pedir).

**Quem pode ser atribuída.** Conta de staff não bloqueada e não eliminada cujo cargo tem `supervision.record_own` (pelo perfil efetivo da conta, o mesmo cálculo do hook de autorização). Conta que deixar de ter a permissão continua com a atribuição gravada, mas não registra nada (a rota já recusa) — a tela de atribuição marca essa linha.

**Que sub-turma pode ser atribuída.** Sub-turma viva de turma não fechada (`closed`), não aposentada, não ocultada (`erased_at`) e não demo. `draft`, `enrolling`, `in_progress` e `finished` entram: a coordenação distribui antes de a aula começar. Sub-turma sem docente pode ser atribuída (o docente chega depois), mas não aparece na agenda nem é supervisionável até ter docente — o docente é congelado no registro.

**Saída da agenda sem escrita.** Sub-turma retirada, turma fechada, aposentada ou ocultada saem da agenda e da lista de atribuições pela leitura; a linha da atribuição fica.

**Regras de supervisão que mudam (OOC-168).**

- `supervisableRuns()` passa a receber a supervisora e devolver só as sub-turmas supervisionáveis **atribuídas a ela** (atribuição viva).
- `RecordSupervisionUseCase` recusa sub-turma supervisionável não atribuída à sessão com o mesmo 422 `supervision.module_run_not_supervisable` (não revela se a sub-turma existe).
- Corrigir uma supervisão **não** olha a atribuição: a supervisão já registrada continua dela, mesmo se a atribuição foi tirada depois.

**Rotas** (`http/supervision/SupervisionAssignmentRoutes.ts`):

| Rota | Permissão | O quê |
| --- | --- | --- |
| `GET /supervision/assignments` | `supervision.assign` | Sub-turmas atribuíveis com as supervisoras de cada uma; filtros: período, docente, supervisora, "sem supervisora". Paginada de 50. |
| `GET /supervision/supervisors` | `supervision.assign` | Contas que podem ser atribuídas (nome, e-mail, cargo). |
| `PUT /supervision/assignments` | `supervision.assign` | `{supervisorUserId, add: [runId], remove: [runId]}`, numa transação. Recusa supervisora sem `record_own` (422 `supervision.supervisor_not_eligible`) e sub-turma não atribuível (422 `supervision.module_run_not_assignable`). |

O `GET /supervision/module-runs` existente (de `record_own`) passa a devolver só as atribuídas à sessão — é o *Mis aulas* para todo mundo.

**Bitácora:** `supervision.assignment.changed` com `{supervisorUserId, added: [runId], removed: [runId]}`, uma entrada por `PUT` com mudança, no catálogo de auditoria no mesmo PR.

**Tela** — nova aba **Asignación** em `/backoffice/supervision/assignments`, para quem tem `supervision.assign`:

```
Asignación                                  [Periodo ▾] [Docente ▾] [Supervisora ▾] [☐ Sin supervisora]
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ☐  A-00042 · Inglés Básico · Módulo 2 · Lun/Mié 19:00–20:00 · Prof. Ana Ruiz          │
│    Supervisoras: María López, Coordinación (tú)                                        │
│ ☐  A-00051 · Inglés Kids · Módulo 1 · Sáb 09:30–11:00 · Prof. Luis Paz                 │
│    Sin supervisora                                                                     │
└──────────────────────────────────────────────────────────────────────────────────────┘
[ Asignar a… ▾ ]  [ Quitar de… ▾ ]   (sobre las aulas marcadas)
```

Marca sub-turmas e atribui ou tira de uma supervisora escolhida numa lista (o *tú* aparece para a coordenação se atribuir). *Todas las aulas* (esta aba) e *Mis aulas* (a agenda, PR 2) ficam separadas, como o cliente confirmou.

### PR 2 — Tela "Supervisiones" (OOC-172)

**Dados (migration `0088`).** `platform_settings.supervision_blocks`: `text[]` de `HH:MM`, padrão `{07:00,09:30,11:00,16:30,17:45,19:00,20:10,21:20,22:30}`. CHECK: não vazia, cada item casa `^([01]\d|2[0-3]):[0-5]\d$`. A API ordena e tira repetidos antes de gravar.

**Regra bloco × horário** (`packages/domain/src/supervision/agenda.ts`, pura, testada):

- Entrada: os blocos, a data (dia em Lima) e as sub-turmas atribuídas com `slots`, status da turma, `starts_on`/`ends_on` da turma e `module_ends_on`.
- A sub-turma tem aula no dia se, ao mesmo tempo:
  - algum slot cai no dia da semana da data;
  - **tem aluno dentro**: ao menos uma matrícula com vaga `confirmed`, não congelada e não aposentada apontando para a sub-turma. *Decisão do construtor:* as sub-turmas de uma turma rodam em paralelo e todo aluno novo entra na primeira, então as outras costumam existir vazias; e o curso completo (`0059`) é uma sub-turma por módulo com o mesmo docente e horário — sem esse filtro a supervisora veria N linhas para uma aula só, e poderia "supervisionar" uma sub-turma onde não há aula. O mesmo filtro vale para a lista *Revisión de Classrooms*. A aba Asignación mostra a sub-turma vazia com o selo *Sin alumnos* e deixa atribuir (a coordenação distribui antes);
  - a turma está `in_progress` — ou `finished`, quando a data já passou (*decisão do construtor:* preencher atrasado a última aula do módulo, que o `POST` já aceita; a turma não guarda quando mudou de status, então a agenda usa o status de hoje);
  - a data está entre `starts_on` e `ends_on` da turma (quando definidos) e não passa de `module_ends_on` (quando definido).
- **Primeiro bloco** do slot = o bloco de hora mais próxima do `startTime` (empate vai para o mais cedo). **Blocos seguintes** = os blocos depois dele com hora `< endTime`. Ex.: 19:00–21:00 ocupa 19:00 e 20:10; 19:00–20:00 só 19:00; 09:30–11:30 ocupa 09:30 e 11:00.
- A mesma sub-turma pode aparecer em vários blocos; supervisioná-la marca todos.
- **Feita no dia** = existe supervisão viva da sessão para a sub-turma com `session_date` igual à data.

**Rotas:**

| Rota | Permissão | O quê |
| --- | --- | --- |
| `GET /supervision/agenda?date=` | `supervision.record_own` | A agenda da sessão no dia (padrão: hoje em Lima). Duas listas: `classrooms` (sub-turmas atribuídas `in_progress`, com os links do Classroom de cada módulo e o Meet, sem depender do dia) e `blocks` (cada bloco com suas sub-turmas e `done`). |
| `GET /supervision/agenda?date=&scope=all` | `supervision.view_all` | A mesma agenda sobre todas as atribuições vivas, com o nome da supervisora em cada sub-turma; `done` por supervisora. |
| `GET /supervisions` / `GET /supervisions/mine` | (as de hoje) | Ganham filtros `month=YYYY-MM` (pela `session_date`), `teacherId` e, em `/supervisions`, `supervisorUserId`. |
| `DELETE /supervisions/:id` | `supervision.record_own` | Exclusão lógica (`deleted_at`). Só a própria, ou qualquer uma com `supervision.edit_all` (mesmo 404 do detalhe). Libera o par supervisora × sub-turma × dia para registrar de novo. |
| `GET /supervision/settings` · `PUT /supervision/settings` | `supervision.view_all` · `supervision.configure` | Os blocos. |

`date` aceita qualquer dia: o passado serve para preencher atrasado; num dia futuro a tela mostra a agenda, mas *Concluir* fica desligado (a data da aula não pode ser futura, regra da OOC-168).

**Bitácora:** `supervision.retired` `{supervisionId}`; `supervision.settings_updated` `{fields: ["blocks"]}`.

**Telas** — a seção `/backoffice/supervision` passa a ter abas: **Hoy** (padrão) · **Historial** · **Incidencias** (PR 3) · **Asignación** (PR 1, `assign`) · **Configuración** (`configure`).

**Hoy:**

```
Hoy  ◀ martes 1 dic 2026 ▶                          [ Mis aulas | Todas las aulas ]  ← só com view_all

Revisión de Classrooms (6)
  A-00042 · Módulo 2 · Prof. Ana Ruiz      Classroom M2 ↗   Meet ↗
  A-00051 · Módulo 1 · Prof. Luis Paz      Classroom M1 ↗   Sin Meet
  …

Supervisión en vivo
  07:00   — sin aulas —
  09:30   A-00051 · Módulo 1 · Prof. Luis Paz · 09:30–11:00         [ Concluir ]
  …
  19:00   A-00042 · Módulo 2 · Prof. Ana Ruiz · 19:00–20:00          ✓ Supervisada · ver
```

*Concluir* abre `/backoffice/supervision/new?run=<id>&date=<dia>`, o formulário da OOC-168 com sub-turma e data pré-preenchidas; a escolha livre de sub-turma no formulário mostra só as atribuídas. Em *Todas las aulas* cada linha leva o nome da supervisora, e *Concluir* só aparece nas da própria sessão.

**Historial:** a lista de hoje (`page.tsx`) com filtros mês, docente e (com `view_all`) supervisora; cada linha abre o detalhe, que já corrige; o detalhe ganha *Eliminar* com confirmação.

**Configuración:** a lista de blocos, editável (adicionar, tirar, hora), e — no PR 3 — os tipos de incidência.

### PR 3 — Incidências (OOC-173)

**Dados (migration `0089`).**

`supervision_incident_types` — editável no lugar, com `deleted_at`:

- `id`, `name` (texto da coordenação, em espanhol: dado, não locale), `points` (inteiro ≥ 0), `grave` (booleano), `position` (ordem na lista), `created_at`, `updated_at`, `deleted_at`.
- Nome vivo único comparado sem maiúscula/acento/espaço (mesma ideia do `languageKey`).
- A migration semeia os oito tipos do ticket: os de 3, 5 e 2 pontos com `grave = false`; os três GRAVE com `points = 0` e `grave = true` (a regra da OOC-214: GRAVE é marcador, não número).

`supervision_incidents` — corrigida no lugar, com `deleted_at`:

- `id`, `recorded_by_user_id` (FK `"user"`), `teacher_id` (FK `teachers`), `incident_date` (dia em Lima, não futuro — o mês da incidência), `type_id` (FK), **`points` e `grave` congelados** do tipo no momento do registro, `description` (1–5.000, obrigatório), `created_at`, `updated_at`, `deleted_at`.
- Índices `(teacher_id, incident_date)`, `(recorded_by_user_id, incident_date)`, `(incident_date)`.

**Regras:**

- **Docente:** ativo, do quadro, não demo, escolhido numa lista. *Proposta:* qualquer docente ativo, não só os das sub-turmas atribuídas — a incidência é fora da aula (ex.: "no responde comunicados") e a supervisora pode saber de docentes que não supervisiona hoje.
- **Corrigir** troca data, docente, tipo e descrição. Trocar o tipo **recongela** pontos e GRAVE do tipo como ele está agora; manter o tipo não mexe nos números congelados.
- **Escopo:** como a supervisão — com `record_own`, registra, lê, corrige e exclui só as próprias (404 para as de outra pessoa); `view_all` lê todas; `edit_all` corrige e exclui todas.
- **Tipo:** editar nome, pontos e GRAVE vale daquele momento em diante (as incidências guardam o seu). Retirar tipo o tira da lista de registro; incidências antigas continuam mostrando o nome. Um tipo vivo, pelo menos.

**Rotas:**

| Rota | Permissão |
| --- | --- |
| `GET /supervision/incident-types` | `supervision.record_own` |
| `POST /supervision/incident-types` · `PUT …/:id` · `DELETE …/:id` | `supervision.configure` |
| `POST /supervision/incidents` | `supervision.record_own` |
| `GET /supervision/incidents/mine` · `GET /supervision/incidents` | `supervision.record_own` · `supervision.view_all` |
| `GET /supervision/incidents/:id` · `PUT …/:id` · `DELETE …/:id` | `supervision.record_own` (escopo no usecase) |
| `GET /supervision/teachers` | `supervision.record_own` (docentes ativos: id e nome, nada mais) |

Listas: mais nova primeiro (`incident_date`, depois `created_at`), 50 por página, filtros docente, mês e tipo. A resposta da lista traz também o **resumo do filtro**: contagem por docente, por tipo e soma de pontos, e quantas GRAVE.

**Bitácora:** `supervision.incident.recorded` `{incidentId, teacherId}`, `.updated` `{incidentId, fields}`, `.retired` `{incidentId}`; `supervision.incident_type.created` / `.updated` `{typeId, fields}` / `.retired`. Nunca a descrição.

**Telas:**

- Aba **Incidencias:** lista com filtros e o resumo no topo (contagem por docente/tipo, pontos, GRAVE); botão **Registrar incidencia**.
- O ticket pede a incidência "acessível em *Incidencia* no formulário": na aba Hoy e no topo do formulário de supervisão, um botão **Registrar incidencia** leva ao formulário de incidência (com o docente pré-preenchido quando vem de uma sub-turma). Entrada tardia **não** é incidência: já está no campo *Hora de ingreso* da supervisão, e a tela diz isso ao lado do botão.
- **Configuración** ganha *Tipos de incidencia*: nome, pontos, GRAVE, ordem, retirar.

### Comum aos três PRs

- **Flag:** tudo atrás de `backoffice.supervision`, que continua desligada em produção.
- **i18n:** toda tela, erro e rótulo nos três locales (es-PE, pt-BR, en). Nomes de tipo e de critério são dado do cliente, em espanhol.
- **Ajuda na tela** (`screen-help`): o (?) nos campos que não são óbvios — bloco mais próximo, "marcada só hoje", pontos congelados, GRAVE.
- **Cada rota nova** no `permission-catalog.test.ts` e no teste de autorização (cargo errado falha); cada ação de bitácora no `auditCatalog.ts`.
- **Repositórios** com teste de integração contra o Postgres migrado (`*.integration.test.ts`).
- **Docs no mesmo PR:** §1 da raiz (o item do formulário de supervisão vira o do módulo), `apps/api/CLAUDE.md` "Supervisão de aula", `packages/db/CLAUDE.md` se a convenção pedir, `docs/ROADMAP.md` (Estado) e `apps/app/README.md` (Estado por tela). Cada ticket no NR Hub vai para *In Review* com o PR.

## O que fica para quem constrói

- Nomes de componentes e arquivos da tela, a paginação da aba Asignación e o seletor de data da aba Hoy.
- Se `GET /supervision/agenda?scope=all` agrupa por supervisora ou só rotula cada linha.
- O formato exato do resumo de incidências na resposta (um objeto à parte na lista é suficiente).

## A confirmar com o cliente (não bloqueia)

- Revisão de Classrooms sem registro, e meta/atraso fora (OOC-172).
- Incidência sobre qualquer docente ativo, não só os atribuídos.
- Num feriado a agenda aparece normalmente.
