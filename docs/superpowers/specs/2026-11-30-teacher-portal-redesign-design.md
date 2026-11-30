# Portal do docente — redesign

Data: 30/11/2026 · Pedido e decisões: Miguel (a confirmar com o dono onde marcado) · Branch de partida: `feat/teacher-portal-revamp`

## Por que

O portal do docente funciona, mas as telas são cruas: tabelas de uma linha, um modal de calendário que lista texto em vez de levar à aula, e nada pensado para o momento em que o docente mais o usa — o dia de aula.

Sucesso: o docente abre o portal e, em um clique, está no Meet da próxima aula; e sabe o que tem para fazer (notas pendentes) sem procurar.

## Objetivos

1. Redesenhar todas as telas do portal do docente, **menos o login**, numa linguagem visual única.

## Não-objetivos

- O login do portal do docente (tela, fluxo, MFA) fica como está.
- Nenhuma regra de negócio nova sobre notas, registro, progressão ou acta.
- Conta compartilhada com escolha de perfil — **descartada** (abaixo): é uma conta do portal por docente, como hoje (OOC-79/OOC-196).
- Integração com a API do Google Classroom (§2 do `CLAUDE.md`).

## Anti-objetivos (seria fracasso mesmo funcionando)

- Um docente ver, por erro de escopo, aulas ou alunos que não são dele. O escopo continua sendo da API, por requisição.
- O redesign esconder ou dificultar o lançamento de notas, que é a tarefa que tem prazo (registro de notas, OOC-180).

## Restrições

- Tudo o que o `CLAUDE.md` raiz e `apps/app/CLAUDE.md` impõem: trilíngue sem string solta, `AutoGrid`/container query, celular de ponta a ponta (lista em vez de tabela abaixo de 48rem, modal vira folha de baixo, `min-h-tap`), (?) nas telas (`screen-help`), código compartilhado fora das pastas de rota.
- Escopo do docente é do usecase (`teachingScope.ts`), nunca filtro da tela; "id de escopo nulo não é um id" (§8).
- Visão fechada já feita nesta branch: o docente vê só turmas `in_progress`/`finished`, sem vagas, sem progressão de módulo (30/11/2026).
- Migrations aditivas, append-only onde já é (§6, §7).

## Abordagens consideradas

**Conta compartilhada com perfis — descartada (Miguel, 30/11/2026).** Chegou a ser desenhada como um PR 2: a conta do Classroom entraria no portal e o docente escolheria o perfil depois do login. O pedido partiu de um engano — **cada docente tem a própria conta do portal**, no e-mail pessoal (OOC-79/OOC-196); a conta institucional compartilhada é só a do Google Classroom. Nada disso foi construído, e o modelo de contas não muda.

**Entrega:** um PR, o redesign sobre a API de hoje.

## Redesign (só front, sobre a API de hoje)

### Linguagem visual
- **Cabeçalho escuro** (navy da marca, `#1b2a55`-ish, tokens existentes) no topo de cada tela, com um rótulo amarelo pequeno (`brand-yellow`) e a ação principal em azul (`brand-blue`). É o mesmo bloco na Inicio, na aula, no modal e nas ferramentas.
- Conteúdo em **cartões** (`Card`, borda `line`, raio grande) e **abas** onde a tela tem mais de um assunto.
- Mockups de referência em `.superpowers/brainstorm/…/content/` (não versionados): `mis-aulas.html` (B), `modal.html` (A), `aula.html`.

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

## O que fica para quem constrói
- Estrutura de componentes do novo visual (onde vive o "cabeçalho escuro" compartilhado — `components/docente/` ou `components/teaching/`), nomes, e o quanto reaproveitar de `components/backoffice/ui`.
- Textos finais nos três idiomas e os (?) de cada tela nova.
- Detalhes de layout no celular dentro das regras do `apps/app/CLAUDE.md`.
- Os pontos marcados "decisão do builder" acima.
