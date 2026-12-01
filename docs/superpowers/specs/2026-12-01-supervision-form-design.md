# Formulário de supervisão (OOC-168) — design

Data: 01/12/2026 · Ticket: [OOC-168](https://nr-hub.fly.dev/w/software-house/issues/OOC-168) · Fase: Módulo de Supervisión

## Por quê

Hoje cada supervisão de aula é uma resposta no Google Forms ("2027 TEACHER EVALUATION FORM"), lida pelo Apps Script da planilha BASE. O formulário é a entrada de dados de todo o módulo:

- o reporte mensal ao docente (OOC-174);
- o painel de métricas (OOC-175);
- a pirâmide de risco (OOC-214).

Levar o formulário para o painel tira dois problemas da planilha:

- o docente digitado (nome com erro corrigido numa aba CORRECCIONES);
- o horário e o módulo copiados à mão.

## Objetivos

- A supervisora registra a supervisão de uma aula no painel, com os mesmos campos do formulário 2027.
- Docente, módulo e horário vêm da sub-turma escolhida; ninguém os digita.
- As notas por critério ficam num formato que métricas e pirâmide leem com SQL simples.
- Os critérios são dado versionado. Cada supervisão guarda a versão com que foi preenchida.
- A supervisora vê e corrige as próprias supervisões, e a coordenação vê e corrige as de todas.

## Não objetivos (outras tasks)

- **Incidência e a pergunta "¿Qué vas a registrar?":** são a OOC-173. Aqui o formulário é só a supervisão de aula; a pergunta entra quando a incidência existir.
- **Atribuição de sub-turmas a supervisoras:** é a OOC-169. Até lá a supervisora escolhe qualquer sub-turma em andamento (decisão do Miguel, 01/12/2026, opção A).
- **Agenda por bloco do dia, histórico com filtros, "pendente/feito" e exclusão lógica pela tela:** são a OOC-172.
- **Sugestão do número da sessão:** fica para a OOC-172. Aqui o número é digitado.
- **Pontos e nível da pirâmide** (OOC-214), métricas (OOC-175) e reporte (OOC-174).
- **Tela para editar os critérios ou publicar uma versão nova.** Uma versão nova entra por migration até alguém pedir a tela.
- **Migração do histórico do Forms:** é a OOC-179.

## Anti-objetivos

- O docente digitado ou escolhido fora do quadro.
- Critério ou escala fixos no código: o formulário 2027 já mudou em relação ao de 2026.
- A supervisora vendo ou corrigindo a supervisão de outra pessoa por um id vindo da tela (a checagem é na API).
- O docente vendo qualquer coisa desta tela. O portal do docente fica intocado.

## Abordagens consideradas

1. **Notas numa tabela própria, uma linha por critério** (`supervision_scores`). Média por critério, "docentes com nota ≤ 3", pirâmide e migração viram SQL simples. O banco garante nota entre 1 e 5 e uma nota por critério. Custa uma tabela a mais. **Escolhida** (Miguel, 01/12/2026): os próximos tickets são justamente métricas por critério.
2. **Notas num JSON na própria supervisão.** É mais rápido agora, mas toda métrica e a pirâmide teriam que abrir o JSON, e o banco não garante nem a faixa nem o critério.

Para o escopo da supervisora sem a OOC-169 havia três saídas:

- **(A) Qualquer sub-turma em andamento, e cada uma vê só o que registrou.** Escolhida.
- **(B) Fazer junto uma atribuição mínima.** Engolia metade da OOC-169.
- **(C) Só a coordenação registra até a OOC-169.** As supervisoras ficariam sem usar.

## Desenho

### Dados (migration `0086`, `packages/db`)

**`supervision_forms`**: a versão do formulário. É append-only: sem UPDATE nem DELETE para `ooc_app`, mais o trigger que recusa para o dono, como nas tabelas da `0011`.

- `id`, `version` (texto único, ex.: `2027`), `created_at`.
- `criteria` (jsonb), uma lista ordenada de grupos:
  ```json
  [{ "key": "A", "label": "Dominio del contenido",
     "criteria": [{ "key": "A1", "label": "Domina el tema" }, …] }, …]
  ```
- **A versão vigente** é a de `created_at` mais novo.
- A migration semeia a versão `2027` com os 15 critérios:
  - **A Dominio del contenido:** Domina el tema · Contenido adecuado al nivel · Uso de ejemplos y recursos.
  - **B Desarrollo de la clase:** Voz clara y audible · Dinamismo, lenguaje corporal, interacción · Explicaciones claras.
  - **C Evaluaciones:** Evaluaciones alineadas a lineamientos.
  - **D Gestión digital:** Organización del Classroom · Publicación oportuna de anuncios y grabaciones · Compartir materiales en el espacio correspondiente · Publicación oportuna de notas.
  - **E Comportamiento profesional:** Puntualidad (inicio y cierre) · Cámara encendida · Trato respetuoso · Atención a dudas.
- As chaves (`A1`…`E4`) são estáveis entre versões quando o critério é o mesmo, para métricas compararem anos.

**`supervisions`**: uma supervisão de aula. Editável no lugar, com `deleted_at` (exclusão lógica, usada pela OOC-172).

- **Ligações:**
  - `form_id`: a versão com que foi preenchida.
  - `supervisor_user_id`: quem registrou (a sessão), FK para `"user"` escrita à mão como na `0083`.
  - `class_group_module_id`: a sub-turma.
- **Congelados no registro**, porque a sub-turma pode trocar de docente ou de horário depois:
  - `teacher_id`: o docente da sub-turma naquele momento;
  - `module`: o número do módulo, nulo em curso completo ou sem módulo;
  - `slots`: o horário (jsonb, no mesmo formato de `class_group_modules.slots`).
- **`session_date`:** dia de calendário em Lima. É a data da aula, não a do registro, e é ela que define o mês nas métricas.
- **`session_number`** (inteiro ≥ 1), **`students_connected`** (≥ 0) e **`classroom_count`** (≥ 1).
- **`device_issues`:** texto[] não vazio, com `audio`, `camera`, `connection`, `device` ou só `none`. Um CHECK garante que `none` vem sozinho.
- **`arrival`:** enum `early` · `on_time` · `late_minor` · `late_moderate` · `late_major`.
- **`requires_follow_up`:** booleano, obrigatório.
- **`positive_notes`** e **`improvement_notes`:** texto opcional, até 5.000 caracteres cada.
- `created_at`, `updated_at` e `deleted_at`.
- **Uma por supervisora, sub-turma e dia:** índice único parcial `(supervisor_user_id, class_group_module_id, session_date) where deleted_at is null`. A segunda tentativa é 409 `supervision.already_recorded`. Duas pessoas diferentes na mesma aula (a coordenação e uma supervisora) continuam podendo registrar.
- **Índices:** `(supervisor_user_id, session_date)`, `(teacher_id, session_date)` e `(session_date)`.

**`supervision_scores`**: uma nota por critério.

- `supervision_id`, `criterion_key` e `score` (smallint, CHECK de 1 a 5).
- A chave primária é `(supervision_id, criterion_key)`.
- A API confere que as chaves são exatamente as da versão do formulário: todas presentes, nenhuma a mais.
- Corrigir troca as linhas na mesma transação (`DELETE` + `INSERT`). Por isso esta tabela **não** é append-only: a supervisão é editável e não há histórico de versões. O `audit_log` registra quais campos mudaram.

### Regras (domínio, `packages/domain/src/supervision/`)

- **Sub-turmas que podem ser supervisionadas** (a lista da tela e a checagem do `POST`):
  - turma `in_progress` ou `finished`, não aposentada, não ocultada e não demo. `finished` entra porque o envio da última nota finaliza a turma (OOC-102), e a supervisão da última aula pode ser registrada dias depois; `closed` fica fora;
  - sub-turma viva **com docente**.
  - Sub-turma sem docente não aparece, porque a supervisão é do docente.
- **`session_date`:** não pode ser futura (hoje em Lima). Mais restrições ficam para a OOC-172.
- **As 15 notas são obrigatórias**, todas de 1 a 5, sem "no aplica": a OOC-168 lista as notas por critério entre os campos obrigatórios. O "nota vazia é ignorada" do Apps Script atende às respostas do formulário de 2026, com outros critérios, e isso é problema da migração (OOC-179), não deste formulário.
- **Opções, com os textos do formulário 2027:**
  - hora de ingreso: `early` = *Ingresó 5 min antes*, `on_time` = *Hora exacta*, `late_minor` = *Retraso leve (2–5 min)*, `late_moderate` = *Retraso moderado (10–15 min)*, `late_major` = *Retraso mayor (+15 min)*;
  - dispositivo: *Audio*, *Cámara*, *Conexión*, *Dispositivo*, *Ninguno*, em caixas de marcar (mais de um problema na mesma aula), com *Ninguno* sozinho.
- **Corrigir:**
  - Todos os campos se corrigem, menos a sub-turma, a versão e a supervisora.
  - Trocar de sub-turma é apagar e registrar de novo, na OOC-172.
  - Corrigir não exige que a turma ainda esteja em andamento: a correção acontece depois da aula.
- **Escopo de quem tem só `supervision.record_own`:**
  - **Ler:** só a supervisão com `supervisor_user_id` igual ao da sessão. A de outra pessoa é 404, o mesmo de um id que não existe.
  - **Corrigir:** só a própria.
  - Quem tem `supervision.view_all` lê todas, e quem tem `supervision.edit_all` corrige todas.

### Permissões (catálogo, área nova `supervision`)

| Chave | Acesso | Padrão | Para quê |
| --- | --- | --- | --- |
| `supervision.record_own` | edit | `master`, `admin`, `academic_supervisor` | registrar, listar e corrigir as próprias |
| `supervision.view_all` | view | `master`, `admin`, `academic_supervisor` | listar e ver as de todas |
| `supervision.edit_all` | edit | `master`, `admin`, `academic_supervisor` | corrigir qualquer uma |

- `supervision.edit_all` não tem rota própria (o `PUT` declara `record_own` e o usecase amplia o escopo), então entra em `ROUTELESS` no `permission-catalog.test.ts`, como `payments.view_contact`.
- **A Supervisora** é um cargo criado em Equipo, com `supervision.record_own` (CLAUDE.md §8).
- **A coordenação** (`academic_supervisor`) leva as três, porque também supervisiona (*Mis aulas*, OOC-169).
- **A gerência** (`analyst`) não entra aqui: ela só ganha as métricas (OOC-175).
- Os rótulos da área e das três permissões entram nos três idiomas.

### API (`apps/api`)

| Rota | Permissão | O que faz |
| --- | --- | --- |
| `GET /supervision/form` | `record_own` | a versão vigente (critérios) |
| `GET /supervision/module-runs` | `record_own` | sub-turmas que podem ser supervisionadas: docente, curso, módulo, horário, código e período |
| `POST /supervisions` | `record_own` | registra; supervisora = sessão; docente, módulo e horário lidos da sub-turma no servidor, nunca do corpo |
| `GET /supervisions/mine` | `record_own` | as próprias, mais nova primeiro (por `session_date`, depois `created_at`), paginado |
| `GET /supervisions` | `view_all` | todas, mesma ordem, com o nome da supervisora, paginado |
| `GET /supervisions/:id` | `record_own` | uma; escopo pela regra acima (com `view_all` lê qualquer uma) |
| `PUT /supervisions/:id` | `record_own` | corrige; escopo pela regra acima (com `edit_all` corrige qualquer uma) |

- **`GET /supervisions/:id` e `PUT /supervisions/:id`:** a rota declara `record_own`, e o usecase amplia o escopo a quem também tem `view_all`/`edit_all`. Uma conta só com `view_all` lê pela lista, e o detalhe é da mesma rota: se isso der problema, o detalhe passa a aceitar as duas (ver "Deixado para quem constrói").
- **Bitácora:** `supervision.recorded` (`{supervisionId, classGroupModuleId, teacherId}`) e `supervision.updated` (`{supervisionId, fields: [...]}`). Nunca uma nota nem um texto. As duas entram em `auditCatalog.ts` no mesmo PR.
- **Erros:** códigos novos com mensagem nos três idiomas.
  - `supervision.module_run_not_supervisable` (422);
  - `supervision.already_recorded` (409);
  - `supervision.session_date_in_future` (422);
  - `supervision.scores_mismatch` (422, critério faltando ou a mais);
  - `supervision.not_found` (404).
- **Testes de autorização** (o portão de CI): cargo errado em cada rota; a supervisora não lê nem corrige a de outra; e a lista `mine` nunca traz a de outra.

### Tela (`apps/app`, backoffice)

- **Flag:** seção nova **Supervisión** (`/backoffice/supervision`), atrás de `backoffice.supervision`, desligada em produção até o cliente testar.
- **Lista** (`/backoffice/supervision`):
  - Abas **Mis supervisiones** (com `record_own`) e **Todas** (com `view_all`).
  - Colunas: data da aula, docente, módulo, horário, supervisora (só em Todas) e se tem feedback escrito.
  - Botão **Nueva supervisión**.
  - Filtros ficam para a OOC-172.
- **Nova supervisão** (`/backoffice/supervision/new`), num formulário só, em seções:
  1. **Aula:** seletor de sub-turma com busca por docente, curso ou código (cada opção: docente · curso · módulo · horário · código), mais a data da aula e o nº da sessão. Ao escolher, docente, módulo e horário aparecem só para leitura.
  2. **Notas:** uma grade por grupo (A–E) com 1–5 em cada critério. A legenda da escala (5 Destacado · 4 Logrado · 3 En proceso · 2 Inicio · 1 No cumple) vem do locale.
  3. **Datos de la clase:** alumnos conectados, cantidad de classrooms, problemas con el dispositivo (caixas; *Ninguno* desmarca as outras), hora de ingreso, ¿Requiere seguimiento?
  4. **Feedback:** Aspectos positivos e Aspectos a mejorar, duas caixas.
- **Envio:** bloqueado enquanto falta campo obrigatório. A tela marca o que falta, e a API confere de novo.
- **Detalhe/correção** (`/backoffice/supervision/[id]`): o mesmo formulário preenchido, editável por quem pode corrigir e só leitura para os outros.
- **Ajuda:** (?) nos campos que não são óbvios (skill `screen-help`), por exemplo "Fecha de la sesión: el día de la clase, no el de hoy — cuenta en ese mes".
- **Celular:** a grade de notas vira uma lista de critérios com 1–5 em linha (regras de celular de `apps/app/CLAUDE.md`).

### Textos

- Rótulos, legenda da escala, opções de dispositivo e de ingresso, mensagens e ajuda nos três locales (es-PE padrão).
- **Os nomes dos critérios e grupos são dado da versão do formulário, em espanhol**, como os documentos do engine e os tipos de incidência (dado editado pela coordenação): não passam pelos locales.
- O texto da supervisora fica como foi escrito.

### Documentação no mesmo PR

- **`CLAUDE.md` raiz:** item curto do formulário de supervisão em §1; permissões em §8 (o mapa de perfis já cita a área).
- **`apps/api/CLAUDE.md`:** "Supervisão de aula", com o mecanismo.
- **`packages/db/CLAUDE.md`:** entrada da `0086`. A tabela append-only entra na lista de "Delete físico" do §6 da raiz.
- **`docs/ROADMAP.md`:** linha da OOC-168.
- **`apps/app/README.md`:** Estado por tela.

## Deixado para quem constrói

- **Paginação:** tamanho da página e formato do cursor, seguindo a lista de Pagos ou de Alunos.
- **Detalhe para quem só tem `view_all`:** se a rota de detalhe aceita `view_all` sozinha (o `RouteBuilder.can` recebe uma permissão; ver se `alsoRoles` ou duas rotas resolvem melhor).
- **Componentes:** quais primitivas do shadcn a grade usa (radio group por linha é o esperado).
- **Seletor de sub-turma:** como agrupar as opções quando há muitas (por docente é o natural).

## Escolhas que são minhas (a conferir)

- **Correção no lugar**, sem histórico de versões da supervisão; o `audit_log` guarda só os nomes dos campos.
- **Nomes dos critérios só em espanhol**, como dado da versão.
- **As três permissões com os mesmos padrões** (`master`, `admin`, `academic_supervisor`).
- **`classroom_count` ≥ 1**, porque toda aula tem ao menos um Classroom.
- **Sub-turma sem docente não pode ser supervisionada.**
- **Turma `finished` ainda aceita supervisão; `closed`, não.**
- **Uma supervisão por supervisora, sub-turma e dia.**
- **Dispositivo é múltipla escolha.**
