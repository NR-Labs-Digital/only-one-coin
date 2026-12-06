# CLAUDE.md — `apps/app`

Carregado junto com o `CLAUDE.md` da raiz quando uma sessão trabalha aqui dentro. Regra que vale para mais de um app/pacote vive na raiz — este arquivo só tem o que é específico do Next.js (portal + backoffice).

---

## Layout das telas

**A tela responde à coluna que recebeu, nunca à janela.** O painel nunca ocupa a
janela inteira — a sidebar tira 13,5rem aberta e 3rem recolhida —, então
`sm:`/`lg:`/`xl:` decidem a partir de um número que a tela não vê: a mesma janela
de 1280px dá ~1000px de coluna com a sidebar aberta e ~1170px com ela recolhida.
É isso que faz uma tela parecer certa no monitor de quem desenhou e quebrada no
monitor do lado.

- Grade de cards ou campos: **`AutoGrid`** (`components/layout/auto-grid.tsx`).
  Você declara a largura mínima de uma coluna (`min`) e o browser decide quantas
  cabem — a cada resize e a cada toggle da sidebar. **Antes de escrever
  `grid-cols-*` com breakpoint, use `AutoGrid`.**
- Linha de controles (busca + filtros): `flex-wrap`, não `flex-col sm:flex-row`.
  Quebra quando falta espaço de verdade, não quando a janela cruza um número.
- Split assimétrico (2fr/1fr), que `auto-fit` não expressa: container query
  (`@4xl/page:`). O `@container/page` já está declarado no `<main>` dos dois
  shells (portal e backoffice).
- Breakpoint de viewport (`lg:`) só onde a tela **é** a janela — ex.: as telas
  de entrada, que não têm shell em volta.
- **Toda tela de entrada usa `AuthBannerLayout`** (`components/auth/`, OOC-127):
  login, recuperar/definir senha e convite, das três portas. Banda de marca no
  topo (marca com o balão de boas-vindas, idioma, volta ao site só no aluno) e
  o formulário centralizado embaixo — o modelo que o cliente pediu. A cor é da
  porta (`door`): azul no aluno e no docente (que leva o selo), navy no
  backoffice. Tela de entrada nova entra nela, nunca num painel lateral próprio.
- **O checkout público (`/enrollment`) cresce com a janela, na régua da landing
  (OOC-125, 26/10/2026).** Até 1180px nada muda; acima disso a raiz do documento
  vale 1/1180 da janela, com teto em 24px (1,5×) — a mesma conta do `--dp` de
  `apps/landing/CLAUDE.md`. A regra mora em `globals.css`
  (`html:has([data-checkout-ruler])`), porque rem só lê o `<html>`. Por isso
  **todo tamanho do checkout é rem**: nada de `text-[15px]` nem ícone em px
  (`CheckoutIcon`/`WhatsAppMark` recebem `size` em px de 16 e desenham em rem).
  O que ficar em px não cresce e encolhe ao lado do texto.
- **Clique tem resposta na hora (OOC-223, 05/12/2026).** Toda tela é montada no
  servidor a cada visita, e cada chamada à API ainda custa ~150 ms (OOC-119).
  Por isso o conteúdo do shell tem `loading.tsx` com o `PageSkeleton`
  (`components/page-skeleton.tsx`) — em `backoffice/(panel)/(gated)`,
  `docente/(panel)` e `portal`: o menu fica, e só a área do conteúdo espera.
  Seção nova dentro dessas três herda; shell novo ganha o seu `loading.tsx`.
  **Voltar a uma tela vista há menos de 30 s vem do navegador** (cache do
  router, `experimental.staleTimes.dynamic` em `next.config.ts`), sem ida ao
  servidor. Toda escrita termina em `router.refresh()` (ou `revalidatePath`),
  que derruba esse cache — tela nova que grava algo e não faz isso mostra o
  dado velho por até 30 s. O que outra pessoa mudou aparece em até 30 s, ou no
  recarregar.
- Scroll horizontal mora no wrapper da tabela, nunca na página. O `<main>` do
  shell leva `min-w-0`: sem isso uma célula que não encolhe empurra o documento
  inteiro e arrasta o header sticky junto.

Detalhe e histórico da decisão: `docs/ARCHITECTURE.md` §7.

## Ajuda na tela — o (?) (25/11/2026)

**A tela explica o próprio sistema.** Campo, coluna, filtro, estado, número calculado ou ação com consequência que não é óbvio para quem chega leva o (?) — `HelpHint`/`HelpField` (`src/components/backoffice/help-hint.tsx`, OOC-133/134), com o texto em `bo.help.*_what`/`_how` nos três idiomas, tirado das regras do `CLAUDE.md`, sem regra inventada nem número de `platform_settings` digitado. Vale para backoffice, portal do docente e portal do aluno, em toda tela criada ou alterada. O passo a passo é a skill `screen-help` (`.claude/skills/screen-help/SKILL.md`).

## Celular — decisão 06/09/2026

**O app é operado no celular de ponta a ponta.** O aluno vive no portal pelo
telefone; a coordenação aprova pagamento e abre matrícula de onde estiver. Uma
tela que apenas não estoura na horizontal ainda não é uma tela de celular.

- **Tabela densa não rola de lado num telefone: vira lista.** Abaixo de **48rem
  de coluna** cada `<tr>` vira um item, o `<thead>` some e cada célula mostra o
  nome da própria coluna. Passe os títulos: `<TableShell columns={[...]}>` no
  painel, `stackLabels()` (`lib/table-stack.ts`) + as classes `table-scroll` /
  `table-stack` fora dele. **Coluna que só existe sob condição entra na lista
  sob a mesma condição** — o rótulo casa com a célula por posição.
- **O menu do portal fica embaixo**, na barra de abas
  (`components/portal/portal-tabbar.tsx`). Quem fica fixo é marcado item a item
  (`tabBar: true` em `navItems`), nunca recortado por posição — hoje início,
  cursos e trâmites. O resto vai para a folha de "mais", junto do perfil e da
  saída. **Pagamentos fica na folha**: mensalidade e comprovante são visita com
  hora marcada, e uma coluna permanente para o dinheiro faz o portal parecer uma
  cobrança.
- **Idioma: globo no topo dos painéis e escolha no perfil (OOC-191, 27/11/2026
  — pedido do cliente, revoga o "idioma nunca no chrome").** O cabeçalho do
  backoffice e do portal do docente tem, no canto direito, o globo com o
  código do idioma (`components/language-globe.tsx`, `saveToAccount`), que
  troca a rota e grava na conta como a Cuenta. O portal do aluno continua só
  com o cartão "Preferências" de `/portal/profile`; `/backoffice/account` e
  `/docente/account` mantêm a lista. A escolha grava na conta e o login abre
  nela (`lib/preferred-locale.ts`, regra na raiz §4). As telas de login têm o
  globo na banda de marca. **O cookie `NEXT_LOCALE` dura um ano**
  (`localeCookie.maxAge`, `i18n/routing.ts`): o next-intl 4 o grava como
  cookie de sessão, e ao reabrir o navegador o painel caía no idioma do
  navegador (inglês) em vez do escolhido.
- **Toda borda fixa soma a safe area** — `pb-safe-b`, `pt-safe-t`. O layout raiz
  declara `viewportFit: 'cover'`, então a página pinta sob o notch e sob a barra
  de gestos. **Nunca bloquear zoom** (`maximumScale`/`userScalable`).
- **Alvo de toque: `min-h-tap`** (44px), nunca um número solto.
- **Campo de formulário tem 16px abaixo de 768px** — já é regra global em
  `globals.css`, não repita por componente. Menos que isso e o Safari do iPhone
  dá zoom ao focar, e não volta.
- **Modal vira folha de baixo** e folha lateral ocupa a largura toda — já vem
  pronto nos primitivos (`components/ui/dialog.tsx`, `sheet.tsx`).
- **Ação principal com largura inteira** no celular; "voltar" embaixo dela, não
  ao lado (`StepNav`, `components/enrollment/ui.tsx`).

Detalhe e histórico: `docs/ARCHITECTURE.md` §7.1.

## Feature flags — o que está no ar em produção (decisão 06/09/2026; interruptor no painel 08/09/2026; leitura pública 09/09/2026; recuperação da tela 17/09/2026; donos veem o desligado 23/10/2026)

**As três superfícies de `apps/app` são geridas por feature flag: portal do
aluno, backoffice e painel do docente.** Uma flag ligada significa que a seção
aparece em produção; desligada significa que ela **não existe em produção** —
some da navegação e a URL responde 404 — e continua inteira **para nós**: local,
deploy de preview da Vercel e, em produção, por dois destravamentos — o
**cookie interno** (`/api/preview?token=…`, 12 h) e a **conta dos donos** no
backoffice e no portal do docente (abaixo) —, sempre com tarja dizendo que
aquilo não está ativo para mais ninguém.

- **Conta dos donos vê o que está desligado no backoffice e no docente
  (23/10/2026, OOC-61).** Até aqui só o cookie destravava, então desligar uma
  seção em Funcionalidades a tirava também de quem acabou de desligá-la — e
  desligar `backoffice` trancava os donos fora do painel. Agora sessão de staff
  com `isOwnerEmail` (os mesmos domínios que abrem Funcionalidades,
  `@admin.com` incluído) resolve **toda flag de superfície `backoffice` e
  `teacher`** como ligada, por cima de painel, env e pai — a mesma precedência
  que o cookie sempre teve. Mecanismo em `lib/feature-flags/resolve.ts`
  (puro, testado em `resolve.test.ts`, `pnpm --filter @ooc/app test`):
  - **A superfície é da tela, não da flag.** `getFeatureFlags(surface)` /
    `getFeatureView(surface)` recebem a superfície da tela que pergunta;
    `requireFeature(key)` usa a da própria chave. Só superfície de staff lê a
    sessão de staff — **página do portal nunca faz `/me`**; para o dono, flag
    `portal.*` continua respondendo só ao cookie, porque lá a sessão é de aluno.
    A única pergunta do portal à sessão do aluno é se a conta é demo (abaixo).
  - **Ler a sessão é opcional e não quebra página.** Sem cookie de sessão
    (convite, reset de senha, login do docente) nem chega a chamar a API;
    leitura que falha resolve como "não dono", nunca erro. O `/me` é um só por
    request (`readMe` em `lib/backoffice/session.ts`, compartilhado com
    `getStaffSession`).
  - **Sempre marcado.** O shell do backoffice e o do docente mostram a tarja
    (variante sem "Sair" — é a conta, não o navegador) enquanto houver algo
    naquela superfície desligado para os demais, e o item de menu dessa seção
    leva um ponto âmbar com "Apagada para os demais" (o cookie marca o menu do
    mesmo jeito).
  - **Funcionalidades reporta o que os outros veem** (`view.everybody`), nunca
    o que o leitor vê — quem abre a tela é dono, e com o estado dele toda linha
    diria "no ar".
  - Continua não sendo controle de acesso: o dono vê a seção, e o papel na
    rota da API decide o que ele faz nela.

- **Conta demo vê o portal inteiro (OOC-221, 05/12/2026).** A conta de um acesso
  demo vivo (`isDemo` em `/me` e em `/portal/me`) resolve como ligada **toda
  flag das superfícies `teacher` e `portal`** — o destravamento `demo` de
  `resolve.ts`, nunca o backoffice. Diferente do dono, **sem marca nenhuma**:
  nem tarja, nem ponto de "apagada para os demais" (`isHiddenFromEverybody`
  responde falso), porque quem está olhando é o cliente. No portal do aluno a
  pergunta usa o mesmo `/portal/me` que toda página já faz (`readStudentSession`,
  memoizado, sem redirect e sem chamada quando não há cookie).

- **Flag não é controle de acesso.** Quem pode o quê continua sendo o papel
  declarado na rota em `apps/api` (`CLAUDE.md` §8). A flag diz se a
  funcionalidade está no ar; o papel diz para quem ela responde.
- **O catálogo vive em código; o interruptor vive no painel (08/09/2026).** A
  flag continua nascendo num commit, no registro único
  (`apps/app/src/lib/feature-flags/registry.ts`) ao lado da seção que governa —
  inventar uma pela tela seria inventar uma seção que não existe. Mas **ligar e
  desligar é a tela `FUNCIONALIDADES`** (`/backoffice/platform/features`, na
  área NR Labs desde a OOC-153; o endereço antigo `/backoffice/features`
  redireciona), que grava em
  `feature_flag_overrides` pela API (`SetFeatureFlagOverrideUseCase`, toda troca
  no `audit_log`). Isto reverte o adiamento registrado antes: a pilha que ele
  cobrava — migration, usecase, rota — foi construída, porque o custo do
  adiamento era pior (só quem abre `registry.ts` sabia o que estava no ar, e
  desligar uma seção em produção era um deploy).
- **Só os donos abrem a tela — e é o e-mail que decide, não o cargo.** Conta em
  `@nrlabsdigital.com` ou `@admin.com` (`isOwnerEmail`, os mesmos domínios do
  `master` — o segundo entrou em 17/09/2026, `CLAUDE.md` §8): o que a
  plataforma admite existir é decisão de quem opera a plataforma, não de quem
  administra a escola. Na API é uma declaração de rota própria, `.owners()`, ao
  lado de `.roles(...)` e `.public()` — deny-by-default continua valendo — e o
  usecase repete a checagem antes de escrever.
- **O estado do painel é lido uma vez a cada 10 s por instância (OOC-223).**
  `getFlagOverrides` guarda a leitura de `GET /feature-flags/state` em memória
  (é igual para todo mundo, nada pessoal) e uma leitura que falha não fica
  guardada. Um interruptor mudado em Funcionalidades chega às outras telas em
  até 10 s; a própria Funcionalidades resolve com as linhas que acabou de ler.
- **Ordem de resolução:** `OOC_FLAG_<CHAVE>` (env, *scoped* por ambiente na
  Vercel) → interruptor do painel → fora de produção tudo ligado → padrão do
  registro → pai. A env **ganha do painel** de propósito: é o caminho de volta
  quando o painel é o que quebrou.
- **A leitura do estado é pública (revertido 09/09/2026).** `GET
  /feature-flags/state` nasceu `.internal()`, atrás de um segredo
  `INTERNAL_API_TOKEN` novo e obrigatório em produção — e ninguém garantiu que
  esse segredo existisse no Fly.io antes do deploy: a API não subia sem ele, o
  processo caía em produção, e como o formulário de login do backoffice não
  tinha `try/finally` em volta do `fetch` (bug preexistente, não desta
  decisão), a queda virou "login carregando pra sempre" em vez de um erro
  claro — auth inteiro fora do ar sem ninguém perceber no deploy. Decisão do
  dono: o que precisa de porta é **quem muda** uma flag (`.owners()` em `PUT
  /feature-flags/:key`, e-mail `@nrlabsdigital.com`, inalterado) — **quem só
  lê** o estado atual não, porque o resolver às vezes não tem sessão nenhuma
  pra checar (o shell do portal renderiza pra um aluno; a página de convite,
  pra ninguém). `INTERNAL_API_TOKEN` foi removido do código dos dois lados
  (`apps/api`, `apps/app`), não só desligado — segredo de produção obrigatório
  que ninguém revisou uma vez já foi o suficiente.
- **A tela de flags não tem flag própria**: seria a única da qual não se volta
  pela tela que ela esconde. Até 17/09/2026 essa frase era só intenção: o
  `layout.tsx` do painel checava `requireFeature('backoffice')` antes de
  qualquer rota filha, `/backoffice/features` incluída — então desligar
  `backoffice` (ou `portal`, que carrega a mesma armadilha do lado do aluno)
  derrubava o painel inteiro **e** a tela que devolveria o flag, em produção,
  para todo mundo. Foi o que aconteceu nesta data: alguém desligou o flag raiz
  de uma superfície pelo card novo de Funcionalidades (`2ce11b6`, que põe esse
  interruptor no topo do card, ao lado dos filhos) e não havia como religar
  pela UI — só variável de ambiente na Vercel ou escrita direta na API. Fix em
  duas partes: **(a)** `/backoffice/features` saiu do grupo de rota que checa
  `requireFeature('backoffice')` (`(panel)/(gated)/layout.tsx` carrega o
  portão agora; `(panel)/features` fica fora dele, protegida só pelo próprio
  `canManageFeatureFlags` por e-mail, que já existia) — a frase acima passou a
  ser verdade no código, não só no comentário; **(b)** o switch que desliga o
  flag raiz de uma superfície pede confirmação antes de gravar (o resto dos
  flags continua sem essa fricção — só esse switch derruba um card inteiro).
  **Desde a OOC-153 (27/11/2026)** a tela mora em `(panel)/platform/features`,
  e o grupo `(panel)/platform` — a área NR Labs, com Funcionalidades, Backups e (desde
  28/11/2026) Documentos e Cuentas demo — continua fora de `(gated)` pelo mesmo motivo; o `layout.tsx` dele desenha
  as abas e o estado trancado por `canManageFeatureFlags`.
- **Fora de produção toda flag está ligada**, sempre. E `APP_ENV` falha fechada:
  processo sem rótulo rodando build de produção conta como produção.
- **Flag nova nasce desligada em produção** (`production: false`) e é ligada no
  mesmo PR que torna a seção real. Quando a seção deixa de ser novidade, a flag
  sai do registro — flag eterna vira ruído que ninguém confia.
- **O Libro de Reclamaciones público não tem flag (26/11/2026).** É obrigação
  legal, linkado do rodapé de toda página da landing: um interruptor que o
  desliga fecharia um canal legal (404). A flag `complaints` e o redirect para
  o Google Forms antigo existiram só até a caixa da equipe ficar pronta; saíram
  quando ela entrou no ar. A caixa (`backoffice.complaints`, OOC-58) continua
  com flag e o 404 de sempre.
- **Desligada não vira cadeado.** Cadeado é o vocabulário de "anunciado, não
  construído" (o "Pagar" de Pagos e os trâmites *Próximamente* do portal), que é uma afirmação
  pública e diferente.

A ponta do backend (rotas `.owners()`, `feature_flag_overrides`) está em `apps/api/CLAUDE.md`. Detalhe — a pilha completa, o destravamento interno, a tabela de flags de hoje, o desenho da tela e a limitação conhecida (links profundos entre seções do backoffice): `docs/ARCHITECTURE.md` §8.

## Pontos de entrada separados (portal ≠ backoffice)

Um **único backend de auth** (um só provedor de auth, um só registro de usuários) — a separação de acesso é a checagem de **`role`** em `apps/api`, nunca a tela. Mas **três telas de login distintas**, pelo mesmo app Next.js (não são dois deploys):

- **Portal do aluno** — `/` ou `/portal`, linkado da landing, indexável, sem MFA. **Sem auto-cadastro**: a aprovação do pagamento cria a conta e o aluno recebe por e-mail um link para definir a senha, não se registra. **Sessão real (05/10/2026):** toda página de `/portal` chama `getStudentSession` (`lib/portal/session.ts` → `GET /api/v1/portal/me`) e qualquer não-OK, inclusive sessão de staff, volta a `/login`. Telas `/login` (proxy same-origin para `/api/v1/portal/sign-in`), `/forgot-password` e `/access/[token]`; logout real por `lib/auth/sign-out.ts`, compartilhado com o backoffice. **Dados reais (OOC-32, 07/10/2026):** as telas leem `getPortalView` (`GET /api/v1/portal/overview`, memoizado por requisição); o que ainda não tem backend chega vazio, nunca como persona de exemplo — não existe mais mock no portal. Para o aluno, `pending` e `under_review` são um estado só (`lib/portal/overview.ts`): "pendente" ao lado de dinheiro já enviado vira "pague de novo", e a diferença é veredito do semáforo, que é do revisor.
- **Backoffice** — path interno `/backoffice`, **nunca linkado na landing nem indexável**, MFA no fluxo (OOC-29): depois da senha, a tela pede o código enviado ao e-mail (ou um código de recuperação); conta de `master`/`admin`/`billing` sem o fator cai no passo de ativação (`/backoffice?mfa=setup`, para onde `getStaffSession` manda quem a API recusa com `auth.mfa_enrollment_required`). Ativar, regenerar códigos e desligar (só onde é opcional) ficam em *Mi cuenta*. A tela só guia — quem exige é a API. Esse caminho todo é defesa em profundidade, não a defesa. **Quem já tem sessão válida não vê o login, aqui e em `/docente`:** a porta pergunta ao `/me` (`isStaffSignedIn`, nunca só olha o cookie) e manda para a home dela; API fora do ar mostra o formulário, nunca erro, e `?mfa=` fica de fora porque é o meio de um login. Qual porta é a certa continua sendo decidido pelo cargo no shell de cada uma. O `/login` do aluno ainda não faz isso.
- **Portal do docente** — `/docente`, em produção no domínio `teacher.onlyonecoin.edu.pe` (abaixo, "Três domínios, um deploy"), **porta própria** (antes o docente entrava pelo backoffice com o menu estreitado): login próprio, shell próprio, nunca linkado na landing nem indexável. Mesmo Better Auth, mesmo `/me` e o mesmo formulário de login (`components/backoffice/staff-login-form.tsx`, com os passos de MFA), que termina em `/docente/home` — a separação é o cargo lido no servidor, em `lib/backoffice/session.ts`: `teacher` em `/backoffice` vai para `/docente/home` (`getBackofficeSession()`, a única linha do backoffice que nomeia o cargo `teacher`), qualquer outro cargo em `/docente` volta para `/backoffice/home` (`getTeacherSession()`). **Quem decide a porta é só o cargo, nunca o vínculo com a ficha:** conta `teacher` sem ficha (`teacherId: null`, aberta antes da OOC-79) fica no portal com escopo vazio — mandá-la ao backoffice criaria um loop de redirect, porque o backoffice devolve todo docente pra cá. **Dado real desde a OOC-82:** as telas leem `lib/docente/teaching.ts` (`/api/v1/teaching/*`), que não manda id de docente nenhum — o escopo é o usecase da API, que compara a ficha da sessão com a turma; a tela não filtra nada. A turma abre no próprio endereço (`/docente/class-groups/[id]`), e o de outro docente é 404. A ficha de notas (`teacher.grades`) grava na API desde a OOC-38 e está ligada: a nota confirmada vai primeiro para uma fila no aparelho (`lib/docente/grade-outbox.ts`, `localStorage`) e dali para `POST /teaching/class-groups/:id/grades`, de novo a cada volta da conexão e a cada 20 s enquanto não houver resposta — o reenvio é seguro porque a API toma a mesma nota como já feita; o rascunho do lote também fica no aparelho. As observações do PR #136 saíram da ficha (sem API). A aba de avisos à turma (`teacher.notices`, do PR #136) foi **removida** em 05/12/2026 (OOC-222): gravava só na tela, e mensagem para a turma está fora do escopo até ser cotada. Os acessos da turma (`teacher.class_links`) são leitura real desde a OOC-98 e estão ligados: o Classroom de cada módulo que a turma dá (OOC-144) e, desde a OOC-100, o material do módulo que a turma dá vêm de `/teaching/*` — a tela não escolhe o link, só o confere contra o host do Google antes de virar `href`. O portal inteiro responde à flag `teacher`.
- **Redirect por `role` sempre server-side.** O cliente nunca escolhe "sou aluno/sou admin"; o `role` vem do banco, lido por `apps/api`.

### Três domínios, um deploy (decisão 29/09/2026; o do docente em 23/11/2026)

`student.onlyonecoin.edu.pe`, `backoffice.onlyonecoin.edu.pe` e
`teacher.onlyonecoin.edu.pe` são três domínios custom apontados pro **mesmo
projeto Vercel** (`apps/app`) — não tem deploy separado por superfície.
`student.*` não precisa de tratamento: a raiz do app já é o portal.
`backoffice.*` cai sob `/backoffice` e `teacher.*` sob `/docente`, por
**rewrite baseado em host** no `src/middleware.ts`, antes do `next-intl`
resolver o locale (senão `/en` vira `/backoffice/en` em vez de
`/en/backoffice`). É rewrite, não redirect: a URL que o navegador mostra
continua no domínio dedicado. A regra é pura e testada em
`lib/host-routing.ts`.

**O portal do docente tem um endereço só (23/11/2026).** `/docente` em
`student.*` ou `backoffice.*` redireciona (307) para `teacher.*`; antes disso o
portal só abria em `student.*/docente`, e `backoffice.*/docente` era 404 (o
rewrite o virava `/backoffice/docente`). Cookie de sessão é por host, então:
- `teacher.*` serve também as duas telas de conta do staff que moram em
  `/backoffice` (`invite/[token]` e `reset-password/[token]`). O link de
  convite e de reset de uma conta `teacher` abre ali — a API escolhe a origem
  pelo cargo (`TEACHER_PUBLIC_URL`, `apps/api/CLAUDE.md`, Gestão de cargos), e
  a tela de Equipe copia pelo mesmo critério (`staffAccountOrigin`,
  `lib/hosts.ts`) —, e a senha definida ali abre a sessão no host em que o
  portal a lê. Depois de definir a senha a tela segue para a porta do host
  (`staffDoorOnHost`): `/docente/home` em `teacher.*`, `/backoffice/home` no
  resto; com MFA ligado, `/docente?mfa=challenge`.
- O resto de `/backoffice` em `teacher.*` vai para `backoffice.*`.
- Docente que entra pela porta errada (`backoffice.*`) é mandado ao
  `teacher.*` e faz login de novo lá — é a porta errada, não um caminho.

Domínio dedicado não substitui a defesa real (RBAC em `apps/api`) nem some do
Certificate Transparency log só por não estar linkado — é só mais uma camada,
igual o path discreto já era.

### Código compartilhado entre superfícies (23/10/2026)

**Uma superfície nunca importa da pasta de rota de outra.** O que `/portal`, `/backoffice` e `/docente` usam em comum mora em `src/components/` ou `src/lib/` — nunca `import … from '../../../backoffice/(panel)/(gated)/…'` de dentro de `docente/`. A pasta de rota é da tela dela: renomear um segmento, um route group ou mover um arquivo ali não pode quebrar outra porta, e quem lê `backoffice/` não pode precisar saber que o docente depende daquilo. Server action também é por superfície (`backoffice/actions.ts`, `docente/actions.ts`). Peça que passa a servir uma segunda porta **muda de pasta no mesmo PR** — como a tela de conta (`components/backoffice/account/`) quando o portal do docente nasceu.

A dívida que o PR #136 deixou foi zerada na OOC-82: o formulário de login e seus ícones (`components/backoffice/staff-login-form.tsx`, `auth-icons.tsx`) e a ficha do docente (`components/backoffice/teachers/`, com `availability-fields`; `lib/backoffice/save-teacher.ts`; `components/backoffice/field-message.tsx`) saíram das pastas de rota do backoffice. O que é só do docente mora em `lib/docente/` (`teaching.ts`, `agenda.ts`).

## RBAC na UI

A matriz tela-a-tela vive em `apps/app/src/lib/backoffice/permissions.ts` — é gate de UI (esconder/mostrar), **não** o mecanismo de aceite. **Desde a OOC-183 todo gate recebe a sessão (`StaffAccess`) e lê uma permissão de `staff.permissions` (o que `/me` devolve), nunca o nome do cargo** — o cargo é editável em Equipo, e um gate por nome mentiria para o cargo criado. Gate novo lê a mesma chave que a rota declara; o mecanismo real é deny-by-default em `apps/api` (`apps/api/CLAUDE.md`). Quadro de papéis, o que cada um pode e o modelo de criação/promoção de staff: `CLAUDE.md` §8 (raiz) e `apps/api/CLAUDE.md` (gestão de cargos).

---

Regras de negócio, stack, i18n e o quadro de papéis/RBAC estão no `CLAUDE.md` da raiz — não duplicadas aqui. Estado real das telas (o que é mock, o que já lê da API): [`README.md`](README.md) deste app, seção "Estado por tela" — atualize a linha no mesmo PR que muda a tela.
