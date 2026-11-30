# Portal do docente — redesign e conta compartilhada com perfis

Data: 30/11/2026 · Pedido e decisões: Miguel (a confirmar com o dono onde marcado) · Branch de partida: `feat/teacher-portal-revamp`

## Por que

O portal do docente funciona, mas as telas são cruas: tabelas de uma linha, um modal de calendário que lista texto em vez de levar à aula, e nada pensado para o momento em que o docente mais o usa — o dia de aula. Além disso, a operação real da escola não bate com o modelo de contas: **a maioria dos docentes entra com um e-mail institucional `@onlyonecoin…` compartilhado** — a mesma conta do Google Classroom que a coordenação empresta a 3–7 docentes (OOC-196). Hoje uma conta do portal é uma ficha (`teachers.user_id`, índice único), então esses docentes não têm como entrar como eles mesmos.

Sucesso: o docente abre o portal e, em um clique, está no Meet da próxima aula; sabe o que tem para fazer (notas pendentes) sem procurar; e vários docentes usam a mesma conta institucional, cada um vendo só as próprias aulas depois de escolher quem é.

## Objetivos

1. Redesenhar todas as telas do portal do docente, **menos o login**, numa linguagem visual única.
2. Permitir que uma conta institucional (a conta do Classroom) entre no portal e escolha o perfil do docente.

## Não-objetivos

- O login do portal do docente (tela, fluxo, MFA) fica como está.
- Nenhuma regra de negócio nova sobre notas, registro, progressão ou acta.
- PIN ou qualquer segredo pessoal por perfil — decidido **não ter** (abaixo).
- Integração com a API do Google Classroom (§2 do `CLAUDE.md`).
- Ligar mais de um e-mail a uma conta, ou uma ficha a várias contas — **fica para depois**, mas o desenho não pode impedir (abaixo).

## Anti-objetivos (seria fracasso mesmo funcionando)

- Um docente ver, por escolher o perfil errado ou por erro de escopo, aulas ou alunos que não são do perfil escolhido. O escopo continua sendo da API, por requisição.
- Um docente fora do quadro continuar aparecendo como perfil.
- O redesign esconder ou dificultar o lançamento de notas, que é a tarefa que tem prazo (registro de notas, OOC-180).
- Uma troca de senha do Classroom (feita toda vez que alguém sai, OOC-196) derrubar o acesso ao portal de todo o grupo.

## Restrições

- Tudo o que o `CLAUDE.md` raiz e `apps/app/CLAUDE.md` impõem: trilíngue sem string solta, `AutoGrid`/container query, celular de ponta a ponta (lista em vez de tabela abaixo de 48rem, modal vira folha de baixo, `min-h-tap`), (?) nas telas (`screen-help`), código compartilhado fora das pastas de rota.
- Escopo do docente é do usecase (`teachingScope.ts`), nunca filtro da tela; "id de escopo nulo não é um id" (§8).
- Visão fechada já feita nesta branch: o docente vê só turmas `in_progress`/`finished`, sem vagas, sem progressão de módulo (30/11/2026).
- Migrations aditivas, append-only onde já é (§6, §7).

## Abordagens consideradas

**Perfil ativo**
1. **Como o apoderado (escolhida).** O app guarda o perfil escolhido num cookie e manda o id a cada leitura e escrita (`?profile=`/campo no corpo, como `PortalProfileQuerySchema`/`pickProfile` do portal do aluno, OOC-147). A API confere o id contra as fichas que a conta alcança. Reaproveita um padrão já testado; duas abas podem ficar em perfis diferentes.
2. Perfil guardado na sessão do servidor (Better Auth). App mais simples, mas é um caminho novo, diferente do do aluno, e trava uma aba por sessão.
3. Uma conta de login por docente com a mesma senha. Descartado: o login é por e-mail, e o e-mail é o que eles compartilham.

**Segredo por perfil**
- A. Só escolher, sem segredo — **escolhida (Miguel, 30/11/2026, a confirmar com o dono)**. Custo aceito: quem sabe a senha da conta pode agir como qualquer perfil dela; a trilha registra "conta X como perfil Y", não quem estava na tela.
- B. PIN por perfil. C. PIN só para ações que contam. Ambos descartados por fricção.

**Entrega**
- **Dois PRs (escolhida).** PR 1: o que já está na branch + redesign, sem mudar o modelo de contas. PR 2: conta compartilhada + perfis. O PR 1 vai ao ar sem esperar a aprovação do dono sobre reverter a OOC-196.
- Um PR só: segura o redesign até a mudança de contas.

## PR 1 — Redesign (só front, sobre a API de hoje)

### Linguagem visual
- **Cabeçalho escuro** (navy da marca, `#1b2a55`-ish, tokens existentes) no topo de cada tela, com um rótulo amarelo pequeno (`brand-yellow`) e a ação principal em azul (`brand-blue`). É o mesmo bloco na Inicio, na aula, no modal e nas ferramentas.
- Conteúdo em **cartões** (`Card`, borda `line`, raio grande) e **abas** onde a tela tem mais de um assunto.
- Mockups de referência em `.superpowers/brainstorm/…/content/` (não versionados): `mis-aulas.html` (B), `perfil.html` (B), `modal.html` (A), `aula.html`.

### Inicio (`/docente/home`) — a tela do dia de aula
1. **Ahora / próxima**: bloco escuro com a aula em curso agora (do início ao fim do horário, em Lima) ou, se não há, a próxima que ainda não começou. Mostra curso · módulo, dia e horário com "en 2 h"/"hoy"/"mañana", código, nº de alunos; botão principal **Entrar al Meet** (sem Meet colado: **Abrir el aula**); botões secundários Classroom e Material do módulo.
2. **Esta semana**: as aulas da semana corrente, dia a dia (linha por aula, com código), cada uma abre o modal do calendário.
3. **Registros de notas pendentes** (`OwnGradeRegisters`, já existe) logo abaixo — é o que tem prazo.
4. **Mis actas de notas** (`OwnGradeRecords`) e **Ver mis accesos de Classroom** continuam, no novo visual.
- **Saem** os dois números (Aulas activas, Alumnos) e a tabela "Mis aulas" da home.
- Sem aula em andamento: o estado "No tienes cursos activos" de hoje, ainda com registros e actas embaixo (como hoje).
- "Agora/próxima" e "semana" saem de `listOwnClassGroups()` + a aritmética de `lib/agenda.ts` (`eventsOn`, `weekDays`), calculadas no servidor com "hoje/agora" em Lima (como a página do calendário já faz), para não divergir na hidratação.

### Mis aulas (`/docente/class-groups`) — a lista completa
- Grade de **cartões** (`AutoGrid`), um por sub-turma: curso, código · módulo, horário, nº de alunos, próxima aula, progresso das notas do registro aberto (barra + "0 / 35 · Sin enviar"), e botões Classroom / Meet / Material. Clique no cartão abre a aula.
- Em andamento primeiro, depois finalizadas (com selo "Finalizada"); agrupado por idioma quando há mais de um, como hoje.
- O progresso das notas por aula: hoje a home já lê `GET /teaching/grade-registers` (registros não oficiais com contagem). **Decisão do builder:** cruzar essa lista com as aulas pelo id da sub-turma; aula sem registro aberto mostra só "Notas oficiales" ou nada. Se faltar campo, preferir estender essa rota a criar outra.

### Modal do calendário (A)
- Cabeçalho escuro: rótulo amarelo com quando ("Hoy · en 2 h", "Sáb 5 dic"), curso grande, "Módulo N · 19:00–21:00".
- Corpo: **Entrar al Meet** em destaque, Classroom e Material lado a lado, uma linha com "código · N alumnos" e **Ver aula ›**.
- **Saem** o período e o selo de status. Nº de alunos: o calendário hoje não tem; **decisão do builder** — vir de `listOwnClassGroups` só se a API já tiver a contagem por sub-turma; senão omitir (não criar rota só para isso).
- O componente é compartilhado com o calendário de docentes do backoffice (`components/agenda/class-agenda.tsx`, `showTeacher`): o backoffice ganha o mesmo modal, com o nome do docente numa linha do corpo.

### Página da aula (`/docente/class-groups/[id]`)
- **Cabeçalho escuro**: "Próxima clase · <quando>", curso · módulo, código (copiar), horário, datas, nº de alunos; à direita Entrar al Meet, Classroom, Material do módulo, Herramientas (com `teacher.class_tools`).
- **Abas**: **Notas (x/y)** primeiro — barra do registro (estado, progresso, prazo, o que a coordenação pediu corrigir, *Registrar en lote*, *Enviar a revisión*) e a lista de alunos; nota em verde ≥ `passingGrade` (lida da API, nunca constante), vermelho abaixo, DA como selo, *+ Nota* tracejado; tudo o que a ficha de notas faz hoje continua (fila no aparelho, *Cambiar*, diálogos de confirmação, CSV quando finalizada). **Material del curso** — o material dos outros módulos (OOC-194). **Avisos** — só com `teacher.notices` (desligada em produção).
- Comportamento das notas **não muda** — é rearranjo visual do `class-group-workspace.tsx`. Os testes existentes de `grade-outbox`/`grade-sheet` não podem quebrar.

### Mi ficha (`/docente/profile`)
- Cabeçalho escuro com nome, idiomas e conta do Classroom (e-mail); abas **Datos** e **Disponibilidad** (a grade da semana). Continua só leitura. Hoje é o `TeacherFile` do backoffice com `classGroupBase` do docente; **decisão do builder** se reestiliza via prop/variante ou se o docente ganha uma tela própria em `components/` — o backoffice não pode mudar de aparência por isso.

### Mi cuenta (`/docente/account`)
- Cartões por assunto: Idioma · Contraseña · Segundo factor · Sesiones (o conteúdo do `AccountScreen` de hoje). O backoffice usa a mesma tela; **decisão do builder** como dar o visual ao docente sem mudar o backoffice (variante).

### Herramientas (`/docente/tools`)
- O cabeçalho escuro com a aula escolhida (curso · módulo · código) e o seletor de aula nele; os quatro cartões como estão.

### Shell
- Sem mudança de navegação: Inicio · Mis aulas · Calendario · Herramientas; menu do perfil com *Mi cuenta* e *Mi ficha*; globo de idioma no topo.

### Docs no PR 1
`apps/app/README.md` (Estado por tela, linhas do docente), `docs/ROADMAP.md` (linha já criada nesta branch), `CLAUDE.md` raiz só no que mudou de regra (já atualizado nesta branch para visão fechada/progressão).

## PR 2 — Conta compartilhada e perfis

### Modelo
- A **conta do Classroom** (`classroom_accounts`) ganha um usuário do portal: coluna nova `classroom_accounts.user_id` (FK para `"user"`, única entre as vivas, nula até o convite ser aceito). Migration aditiva.
- O usuário tem `role = 'teacher'` e **nenhuma ficha** em `teachers.user_id`.
- **Perfis que uma conta alcança** — uma definição só (como `reachableStudentIdsSql`): a ficha com `teachers.user_id = conta` **mais** as fichas **ativas e sem conta própria** (`teachers.user_id is null`) com `teachers.classroom_account_id` = a conta do Classroom cuja `user_id = conta`. Docente que sai do quadro solta a conta (OOC-196) e some da lista sozinho. **Docente com conta pessoal não aparece na compartilhada** (Miguel, 30/11/2026): quem tem a senha do grupo não age por quem tem login próprio.
- Contas pessoais de hoje (OOC-79/OOC-196) continuam funcionando: alcançam um perfil, a própria ficha; não veem seletor.
- **Futuro (não construir, não impedir):** mais de um e-mail por conta do Classroom e uma ficha em mais de uma conta. A definição de alcance acima é o único lugar que precisaria mudar; não codificar "uma conta = um grupo" em outro lugar.

### Escopo na API
- Toda rota `/teaching/*` e `teaching.*` (lista, turma, alunos, notas, registro, actas, resumo, onboarding, `classroom-access`) passa a receber o **perfil** (`?profile=` nas leituras, campo `profileId` nas escritas — padrão `PortalProfileQuerySchema`).
- `ownTeacherId(teachers, userId)` vira `actingTeacherId(userId, requestedProfile)`: devolve o id **só se** estiver entre os perfis alcançados; caso contrário `null` → escopo vazio (§8, "id de escopo nulo"). Conta com um perfil só: o perfil pedido ausente cai no único perfil (compatível com o app de hoje). Conta com vários e perfil ausente/alheio: `null` (vê nada; escrita é 404 como turma alheia).
- `GET /me` para `teacher`: `teacherId` continua (a ficha própria, ou null) e ganha `teacherProfiles: [{ id, firstName, lastName, languages, activeClassGroups }]` (a lista da tela "¿Quién eres?"). Contagem de aulas ativas = sub-turmas `in_progress` do perfil.
- `teacherOnboardingPending` passa a ser **do perfil escolhido** (o portal abre o onboarding quando o perfil escolhido tem a ficha por completar).

### Quem fez o quê
- Toda escrita do docente grava o **ator** (usuário da sessão) como hoje **e** o perfil: `audit_log` ganha `metadata.teacherProfileId` nas ações `teaching.*`/notas/registro feitas pelo portal.
- Onde a tela mostra "quem lançou/enviou" a partir do usuário (notas, `grade_corrections` `teacher_edit`, `grade_register_events`, `grade_register_records`): **o builder deve verificar** cada tabela; se a autoria vem só do `user_id`, adicionar coluna nullable com a ficha que agiu (migration aditiva) e preferi-la na leitura. O docente da acta (OOC-176) já vem "do quadro", não do usuário — confirmar que continua certo.

### Conta institucional que já existe (conversão)
Antes da OOC-196 o "Correo" da ficha costumava ser a conta do Classroom, então em produção pode já existir uma conta `teacher` com o e-mail institucional, ligada a **uma** ficha (`teachers.user_id`). **Decisão (Miguel, 30/11/2026): converter, não recriar.**
- Em *Cuentas de Classroom*, quando o e-mail da conta já tem um usuário `teacher` ligado a uma ficha **desta** conta do Classroom, o botão vira **Convertir en cuenta compartida** (no lugar de *Invitar al portal*). Numa transação: `classroom_accounts.user_id = usuário`, `teachers.user_id = null` naquela ficha (que passa a ser um perfil entre os outros), `audit_log` `classroom_account.portal_converted` com a ficha. Ninguém recebe senha nova; a sessão de quem está dentro continua, e na próxima leitura o portal pede "¿Quién eres?".
- E-mail com usuário de **outro** cargo, ou `teacher` ligado a ficha de **outra** conta do Classroom: recusa com mensagem (não converte nada sozinho).
- **Autoria do que esse usuário escreveu antes da conversão:** era do docente daquela ficha. Tabelas append-only (`grade_register_events`, `grade_register_records`…) não aceitam UPDATE, então **não fazer backfill**: a leitura resolve o autor pela coluna nova de ficha quando ela existir e, para as linhas antigas, pela ficha que era dona do usuário naquele momento (o `audit_log` da conversão guarda ficha e data). O builder escolhe como materializar isso (ex.: tabela append-only de conversões lida na resolução do autor), sem reescrever linha.

### Convite e senha
- Em *Docentes → Cuentas de Classroom*, cada conta ganha **Invitar al portal** (permissão `teachers.classroom_accounts`, a de gerenciar contas): cria o convite de cargo `teacher` **ligado à conta do Classroom** (não a uma ficha), enviado ao e-mail da conta. Aceitar grava `classroom_accounts.user_id`. Reenviar enquanto aberto; conta já ligada mostra "Acceso al portal activo".
- **Senha do portal é separada da senha do Classroom** (decisão do Claude, aceita pelo Miguel): trocar a do Classroom não mexe no portal.
- **Docente sai do grupo: a senha do portal não muda sozinha** (Miguel, 30/11/2026 — risco aceito: quem saiu ainda sabe a senha até a coordenação trocá-la). A conta na tela de *Cuentas de Classroom* ganha **Restablecer acceso al portal**: encerra as sessões da conta compartilhada e manda ao e-mail institucional um link de nova senha (o reset de senha de hoje), com `audit_log`. Quando um docente sai do quadro, a linha da conta mostra um aviso ("Un docente salió de esta cuenta — considera restablecer el acceso al portal"), ao lado do *Cambiar contraseña* do Classroom que já existe; o aviso some ao restabelecer.
- Retirar a conta do Classroom (`deleted_at`) com usuário ligado: bloquear o usuário do portal na mesma transação (padrão "sair do quadro fecha a conta", OOC-78). **Decisão do builder** se "Restaurar acceso" volta a valer ao reativar.
- Equipe (`/backoffice/team`) mostra a conta compartilhada com um rótulo "Cuenta compartida" e os perfis dela; *Eliminar perfil*/trocar cargo continuam recusando conta de docente como hoje.

### Telas do portal
- **¿Quién eres?** (formato B): depois do login, conta com mais de um perfil abre a lista — iniciais, nome, idioma, nº de aulas ativas — e escolher grava o cookie `ooc_teacher_profile` e entra na Inicio. Com um perfil só: pula a tela.
- **Perfil ativo no topo**: iniciais + nome no cabeçalho, abre a lista para trocar (mesmo componente do `ProfileSwitcher` do aluno, movido para `components/` compartilhado se servir aos dois).
- *Mi cuenta* mostra "Cambiar de perfil" quando há mais de um.
- Cookie com perfil que não é mais alcançado (docente saiu do quadro): a API responde escopo vazio; o shell detecta (perfil não está em `teacherProfiles`) e volta para "¿Quién eres?".
- *Ver mis accesos de Classroom* continua mostrando a conta da ficha do perfil (que é a mesma conta compartilhada).

### Regras que mudam no `CLAUDE.md` (no PR 2)
- Reverte a parte da OOC-196 que diz que o login do portal é o e-mail pessoal: o login pode ser o e-mail pessoal **ou** a conta institucional compartilhada com perfis. O e-mail pessoal continua obrigatório na ficha (contrato, PDF de feedback, e quem tiver conta pessoal).
- "A conta do docente pertence a uma ficha" (OOC-79) passa a ter a exceção da conta compartilhada.
- §8: escopo do docente é a ficha do **perfil escolhido**, conferida contra os perfis da conta.
- Tudo **a confirmar com o dono**, incluindo o "sem PIN", a conversão das contas existentes e o restabelecer manual quando alguém sai.

### Testes no PR 2
- Integração (Postgres): conta compartilhada alcança exatamente as fichas ativas e sem conta própria da conta do Classroom; conversão move a ficha para perfil e mantém o autor das linhas antigas; perfil alheio vê nada; docente que sai do quadro some; conta pessoal continua igual; escrita com perfil alheio é 404; autoria gravada com o perfil.
- Rotas: toda rota `/teaching/*` com perfil fora do alcance → escopo vazio/404; outro cargo → 403 (como hoje).
- App: seletor some com um perfil; cookie inválido volta à escolha.

## O que fica para quem constrói
- Estrutura de componentes do novo visual (onde vive o "cabeçalho escuro" compartilhado — `components/docente/` ou `components/teaching/`), nomes, e o quanto reaproveitar de `components/backoffice/ui`.
- Textos finais nos três idiomas e os (?) de cada tela nova.
- Detalhes de layout no celular dentro das regras do `apps/app/CLAUDE.md`.
- Os pontos marcados "decisão do builder" acima.
