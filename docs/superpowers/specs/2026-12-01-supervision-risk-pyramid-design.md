# Pirâmide de risco mensal (OOC-214) — design

Data: 01/12/2026 · Ticket: [OOC-214](https://nr-hub.fly.dev/w/software-house/issues/OOC-214) · Fase: Módulo de Supervisión

Constrói sobre o formulário de supervisão (OOC-168, `2026-12-01-supervision-form-design.md`) e as incidências (OOC-173, `2026-12-01-supervision-base-design.md`), ambos no ar atrás da flag `backoffice.supervision`, desligada em produção.

## Por quê

Hoje a coordenação de supervisão calcula a pirâmide no Apps Script da planilha BASE ("Supervision Automatica", aba PIRÁMIDE): todo mês roda *Calcular pirámide del mes*, revisa o nível automático de cada docente, sobrepõe o que discorda com motivo e compara com o mês anterior. Com as supervisões e as incidências já no painel, o cálculo vem junto — mesma regra (resposta do cliente de 01/12/2026), sem planilha.

A referência é o código anexado pelo cliente (`1_CODIGO_Supervision_Automatica_ACTUAL.txt`, funções `calcularMes`, `guardarPiramide_`, `REGLAS_DEF`). Onde este documento diz "o script", é ele.

## Objetivos

- Calcular, para cada docente com supervisão ou incidência no mês, os pontos, a tendência e o nível automático, com a regra do script.
- A coordenação sobrepõe o nível de um docente no mês, com motivo; recalcular nunca apaga o ajuste.
- A coordenação **fecha o mês à mão** (decisão do Miguel, 01/12/2026). Fechado, o resultado de cada docente fica gravado com uma cópia dos parâmetros usados, e nada o muda depois.
- Os parâmetros ficam em configuração, editados pela coordenação de supervisão; mudar um vale para o mês aberto e os seguintes, porque os fechados já estão gravados.
- A tela mostra o nível do mês anterior ao lado do atual.

## Não objetivos

- **Painel de métricas** (OOC-175): a distribuição da pirâmide e os docentes em risco entram lá. O "Pronto quando" da OOC-214 cita o painel; aqui só fica a contagem por nível no topo da própria tela da pirâmide.
- **"Siguen / Nuevos / Salieron"** e o informe em Slides do script: são do relatório (OOC-174/175). A pirâmide grava o nível final de cada mês, que é o que esses relatórios leem.
- **Criterios del mes / tema institucional** (`pctInstitucional`, aba CRITERIOS DEL MES): é métrica, OOC-175.
- **Reabrir um mês fechado.** Se um mês fechado precisar de correção, volta ao cliente como pedido novo.
- **Migrar a pirâmide histórica** da planilha: é a OOC-179.
- **Enquete, cancelamentos e notas dos alunos**: a pirâmide não os usa (nota do ticket).

## Anti-objetivos

- O docente ver o nível, os pontos ou a tendência — em qualquer rota de `/teaching/*` ou no reporte (OOC-174/178).
- Parâmetro, limite ou critério "Trato respetuoso" fixo no código.
- Um parâmetro mudado reescrevendo um mês fechado.
- Ponto flutuante decidindo um limite: 4,85, 0,6 e 1,67 comparam em inteiro (abaixo).

## Abordagens consideradas

**Onde vivem os parâmetros.**

- **A) Colunas em `platform_settings`, com cópia no fechamento — escolhida (Miguel, 01/12/2026).** Mesmo padrão dos blocos da agenda (`supervision_blocks`) e da nota mínima. Ao fechar, o mês grava um jsonb com os valores usados — é a "versão dos parâmetros" do ticket. Custo aceito: o histórico de mudanças fica só no `audit_log`, que guarda nomes de campos, não valores; os meses fechados carregam os valores que importam.
- **B) Tabela versionada append-only** (como `plan_prices`): histórico completo, mas uma tabela e um fluxo a mais para números que o cliente diz mudar "raramente".

**Como fecha o mês.**

- **Fechamento à mão — escolhido (Miguel, 01/12/2026).** Mês aberto é calculado ao vivo e aceita supervisão registrada com atraso; *Cerrar mes* grava. Custo: alguém precisa fechar.
- **Fechamento automático** (rotina no dia N do mês seguinte): descartado — corta registro atrasado e cria um parâmetro de prazo.

**Onde roda o cálculo.** Uma função pura no domínio (`packages/domain/src/supervision/riskPyramid.ts`). SQL não serve: a tendência depende da ordem das supervisões no mês, e os limites exatos precisam de teste unitário.

## Regra do cálculo

Entrada por mês `YYYY-MM`: as supervisões vivas (`deleted_at is null`) cuja `session_date` cai no mês, com as notas; as incidências vivas cuja `incident_date` cai no mês, com `points` e `grave` congelados. O mês é o da aula, não o do registro. Entram na pirâmide os docentes com **pelo menos uma supervisão ou uma incidência** no mês (como o script). Docente demo (`teachers.is_demo`) fica fora, como de toda lista da equipe.

Para cada docente, as supervisões em ordem de `session_date`, depois `created_at` (o script ordena pelo carimbo do formulário).

**Pontos de uma supervisão** (`p`):
- cada nota ≤ `threshold` soma `threshold + 1 − nota`;
- chegada `late_moderate` soma `late_moderate_points`; `late_major` soma `late_major_points`; as outras somam 0;
- `requires_follow_up` soma `follow_up_points`.

**Total** = soma dos `p` + soma dos `points` das incidências.

**Grave** = alguma incidência `grave` no mês, **ou** alguma supervisão com nota ≤ `respect_grave_score` no critério `respect_criterion_key` (padrão `E3`, "Trato respetuoso" da versão 2027). Uma versão de formulário sem essa chave simplesmente não dispara a regra.

**Média** = média de todas as notas individuais de todas as supervisões do mês (0 sem supervisão).

**Tendência** (só com `n ≥ trend_min_supervisions` supervisões; senão `insufficient`):
- `h = floor(n/2)`; `a` = média dos `p` das primeiras `h`, `b` = média dos `p` das `n − h` restantes;
- `improved` se `a > 0` e `b ≤ improved_factor × a`;
- senão `worsened` se `b ≥ 1` e `b ≥ worsened_factor × a`;
- senão `stable`.

**Nível automático:**
1. `grau` = 3 (🔴 alto) se grave ou total ≥ `high_points`; 2 (🟠 médio) se total ≥ `medium_points`; 1 (🟡 baixo) se total ≥ `low_points`; 0 (🟢 sem risco).
2. Se `lower_if_improved` e tendência `improved` e `grau > 0` e não grave: `grau − 1` (nota do cálculo: *bajó un nivel porque mejoró*).
3. ⭐ Destacado se total = 0, `n ≥ standout_min_supervisions`, média ≥ `standout_min_average` **e não grave**.

**Desvio do script (proposta, a confirmar com o cliente):** no script, uma incidência GRAVE vale 0 pontos e o Destacado é testado depois do nível, então uma docente com GRAVE e média ≥ 4,85 sai ⭐. Aqui, grave nunca é Destacado. É a única diferença de regra.

**Nota do cálculo** (por linha): `grave` (*Caso grave*) ou `lowered` (*Bajó un nivel porque mejoró*), como a coluna do script.

**Principais fallas:** os 3 itens com mais ocorrências no mês, com a contagem: cada critério com nota ≤ `threshold` e *Ingreso tardío* (chegada `late_moderate` ou `late_major` — `late_minor` não conta, como no script). Empate: ordem do formulário, *Ingreso tardío* por último. Formato: `{kind: "criterion", key, label, count}` (o rótulo vem da versão do formulário, dado do cliente) ou `{kind: "late", count}` (o rótulo sai do locale, nunca gravado em texto).

**Comparação inteira.** Médias e fatores comparam em inteiros, nunca em float:
- média ≥ 4,85 ⇔ `100 × somaNotas ≥ 485 × qtdNotas`;
- `b ≤ 0,6 × a` ⇔ `100 × somaB × h ≤ 60 × somaA × (n − h)`; o mesmo para 1,67 (`167`) e para `b ≥ 1` (`somaB ≥ n − h`).
Os fatores e a média do Destacado ficam guardados em centésimos (`60`, `167`, `485`).

**Nível final** = o ajuste vigente, se houver; senão o automático.

**Ordem dos níveis** (para ordenar e contar): 🔴 alto > 🟠 médio > 🟡 baixo > 🟢 sem risco > ⭐ Destacado.

**Mês anterior** (coluna da tela): se o mês anterior está fechado, o nível final gravado; senão, o nível final calculado ao vivo, marcado *provisional*. Docente sem linha no mês anterior: "—".

## Parâmetros (`platform_settings`, migration nova)

| Coluna | Tipo | Padrão | Faixa (CHECK) |
| --- | --- | --- | --- |
| `risk_score_threshold` | int | 3 | 1–4 |
| `risk_late_moderate_points` | int | 1 | 0–100 |
| `risk_late_major_points` | int | 2 | 0–100 |
| `risk_follow_up_points` | int | 2 | 0–100 |
| `risk_low_points` | int | 5 | 1–1000 |
| `risk_medium_points` | int | 10 | 1–1000 |
| `risk_high_points` | int | 20 | 1–1000 |
| `risk_respect_criterion_key` | text | `E3` | 1–20 caracteres |
| `risk_respect_grave_score` | int | 2 | 1–5 |
| `risk_trend_min_supervisions` | int | 4 | 2–100 |
| `risk_trend_improved_factor` | int (centésimos) | 60 | 1–100 |
| `risk_trend_worsened_factor` | int (centésimos) | 167 | 100–1000 |
| `risk_lower_if_improved` | bool | true | — |
| `risk_standout_min_supervisions` | int | 2 | 1–100 |
| `risk_standout_min_average` | int (centésimos) | 485 | 100–500 |

CHECK extra: `low < medium < high`. A API recusa o mesmo (422 `supervision.risk_rules_invalid`, com o campo). A tela mostra fatores e média como decimais (0,60 · 1,67 · 4,85) e manda centésimos.

A lista de tipos GRAVE já é editável (tipos de incidência, OOC-173) e cada incidência congela o marcador — nada novo aqui.

## Dados

Todas append-only, na lista de privilégios do §6 da raiz e no teste `packages/db/tests/privileges.test.ts` (sem UPDATE nem DELETE para `ooc_app`, trigger para o dono — padrão da `0011`).

**`supervision_risk_adjustments`** — o ajuste manual do mês aberto. `id`, `month` (`char(7)` `YYYY-MM`, CHECK de formato), `teacher_id` (FK `teachers`), `level` (enum `standout|none|low|medium|high`, **nulo = tirar o ajuste** e voltar ao automático), `reason` (1–1000, obrigatório também ao tirar), `created_by_user_id` (FK `"user"`), `created_at`. Vale a linha mais nova por `(month, teacher_id)`. Índice em `(month, teacher_id, created_at desc)`.

**`supervision_risk_months`** — o fechamento. `id`, `month` (único), `rules` (jsonb: os 15 parâmetros usados), `closed_by_user_id`, `closed_at`.

**`supervision_risk_results`** — uma linha por docente do mês fechado. `month_id` (FK), `teacher_id` (FK), `teacher_name` (congelado), `supervision_count`, `score_sum` e `score_count` (para a média exata), `supervision_points`, `incident_points`, `total_points`, `grave`, `trend` (`insufficient|improved|stable|worsened`), `calc_note` (`grave|lowered|null`), `auto_level`, `adjusted_level` (nulo), `adjustment_reason` (nulo), `final_level`, `top_failures` (jsonb `[{label, count}]`). Único `(month_id, teacher_id)`.

## Fechar o mês

- Só um mês **anterior ao mês atual em Lima** e ainda não fechado. Meses não precisam fechar em ordem.
- Um mês sem nenhuma linha (sem supervisão nem incidência) também fecha, com zero resultados — fica registrado que foi fechado.
- Numa transação: lê o mês ao vivo, grava `supervision_risk_months` e os resultados, com o ajuste vigente de cada docente. Duas chamadas ao mesmo tempo: o índice único em `month` recusa a segunda (409 `supervision.risk_month_closed`).
- Depois de fechado, a tela e a API leem só os resultados gravados. Ajustar é recusado (409 `supervision.risk_month_closed`).
- Ajuste e fechamento tomam o mesmo `pg_advisory_xact_lock` do mês, então um ajuste não escapa de um fechamento simultâneo.
- **Ajustar vale em qualquer mês aberto, inclusive o atual** (como o script, que ajusta qualquer mês calculado). O histórico de ajustes mostra quando cada um foi feito.
- **Supervisão ou incidência de um mês fechado continua aceita** (registro, correção e exclusão das OOC-168/172/173 não mudam): aparece no histórico, mas não muda a pirâmide gravada. A tela da pirâmide avisa quando o mês fechado tem registros posteriores ao fechamento ("N registros posteriores al cierre no están en la pirámide"): supervisões e incidências cuja data (`session_date`/`incident_date`) cai hoje no mês e cujo `created_at`, `updated_at` ou `deleted_at` é posterior ao `closed_at`. Registro tirado do mês por correção de data depois do fechamento não entra na conta — é aviso, não auditoria.

## Permissões (`permissionCatalog.ts`)

| Permissão | Acesso | Padrão | O quê |
| --- | --- | --- | --- |
| `supervision.metrics` (nova) | view | `master`, `admin`, `academic_supervisor`, `analyst` | Ler a pirâmide e os parâmetros |
| `supervision.edit_all` (existe) | edit | `master`, `admin`, `academic_supervisor` | Ajustar o nível e fechar o mês |
| `supervision.configure` (existe) | edit | `master`, `admin`, `academic_supervisor` | Editar os parâmetros |

Nenhuma entra em `MFA_SENSITIVE_PERMISSIONS`. Rótulos nos três idiomas (`permission-matrix.test.ts`).

## Rotas (`apps/api/src/http/supervision/SupervisionRiskRoutes.ts`)

| Rota | Permissão | O quê |
| --- | --- | --- |
| `GET /supervision/risk?month=YYYY-MM` | `supervision.metrics` | O mês (padrão: o mês anterior ao atual em Lima): `closed` (nulo ou `{closedAt, closedByName}`), `lateRecords` (só fechado), `levelCounts`, `rows` (docente, supervisões, média, pontos de supervisão e de incidência, total, grave, tendência, nota do cálculo, principais fallas, nível automático, ajuste e motivo, nível final, nível do mês anterior e se é provisório). Ordem: nível final do mais alto ao mais baixo, depois total, depois nome (o script). |
| `POST /supervision/risk/:month/teachers/:teacherId/adjustment` | `supervision.edit_all` | `{ level \| null, reason }`. 404 se o docente não tem linha no mês; 409 se fechado; 422 sem motivo. |
| `GET /supervision/risk/:month/teachers/:teacherId/adjustments` | `supervision.metrics` | O histórico de ajustes (quem, quando, nível, motivo). |
| `POST /supervision/risk/:month/close` | `supervision.edit_all` | Fecha. 422 se o mês não é anterior ao atual; 409 se já fechado. |
| `GET /supervision/risk/rules` · `PUT /supervision/risk/rules` | `supervision.metrics` · `supervision.configure` | Os 15 parâmetros. |

Cada rota no `permission-catalog.test.ts` e no teste de autorização (cargo errado falha, docente falha). Nenhuma rota de `/teaching/*` muda.

**Bitácora** (`auditCatalog.ts`, só nomes): `supervision.risk_adjusted` `{month, teacherId}`; `supervision.risk_month_closed` `{month, teachers}` (quantos); `supervision.risk_rules_updated` `{fields: [...]}`.

## Telas

A seção `/backoffice/supervision` ganha a aba **Pirámide** (`/backoffice/supervision/pyramid`), visível com `supervision.metrics`.

```
Pirámide · [◀ noviembre 2026 ▶]                       [Cerrar mes]
Mes abierto: se calcula con los registros de hoy.
 ⭐ 3   🟢 41   🟡 12   🟠 6   🔴 4

Docente        Sup. Prom. Pts sup. Pts inc. Total Tendencia  Auto   Ajuste       Final  Mes anterior
Ana Pérez        6  3,90     14        5     19  ⬇ Empeoró 🟠     🔴 (motivo)  🔴     🟡
Luis Rojas       2  4,90      0        0      0  —         ⭐                    ⭐     🟢 provisional
 …linha abre: principales fallas, nota del cálculo, incidencias do mês (tipo, data, pontos), histórico de ajustes, [Ajustar nivel]
```

- *Ajustar nivel* (com `edit_all`, mês aberto): diálogo com o nível (os cinco ou *Quitar ajuste*) e o motivo.
- *Cerrar mes* (com `edit_all`, mês anterior ao atual, aberto): confirmação que diz quantos docentes serão gravados e que não se desfaz.
- Mês fechado: selo *Cerrado el … por …*, sem botões, e o aviso de registros posteriores ao fechamento quando houver.
- **Configuración** ganha o bloco *Reglas de la pirámide* (com `configure`), os 15 campos com o (?) de cada um explicando a regra (skill `screen-help`), e o critério "Trato respetuoso" escolhido numa lista dos critérios da versão vigente do formulário (grava a chave).
- Rótulos de nível, tendência e nota do cálculo vêm dos locales (nunca o enum na tela); os nomes de critério vêm da versão do formulário (dado do cliente, em espanhol).
- Trilíngue, layout pelas regras de `apps/app/CLAUDE.md` (lista vira cartões no celular).
- A aba fica atrás da flag `backoffice.supervision`, como o resto da seção.
- O nível do mês anterior *provisional* é calculado com os parâmetros de hoje.

## Testes

- **Domínio** (`riskPyramid.test.ts`): cada regra isolada — pontos por nota (3→1, 2→2, 1→3, 4 e 5→0), atrasos, seguimento, incidência, grave por incidência e por `E3 ≤ 2` (e `E3 = 3` não), chave ausente na versão; limites exatos 4/5, 9/10, 19/20; média 4,85 exata (passa) e 4,84 (não); Destacado com 1 supervisão (não), com total 1 (não), com grave (não — o desvio); tendência com 3 supervisões (`insufficient`), com 4 e 5 (metades `floor`), `a = 0`, fronteiras exatas de 0,6 e 1,67 e `b = 1`; `lower_if_improved` ligado/desligado, não desce de 🟢 nem com grave; ordenação.
- **Repositório contra o Postgres** (`*.integration.test.ts`): o mês lê só `session_date`/`incident_date` do mês e só linhas vivas; fechamento grava tudo numa transação; segundo fechamento recusado; ajuste mais novo vence.
- **Privilégios**: as três tabelas recusam UPDATE/DELETE/TRUNCATE.
- **Rotas**: autorização por permissão, 409/422 acima, docente recusado.
- **App**: formulário de regras (decimais ↔ centésimos, `low < medium < high`).

## Fica para quem construir

- Nomes de componentes, divisão em PRs (sugestão: domínio + dados + API num PR, telas no outro).
- Paginação da tabela (o volume é ~90 docentes/mês; provavelmente desnecessária).
- O texto exato das ajudas (?) e das confirmações, nos três idiomas.

## A confirmar com o cliente

- Grave nunca é Destacado (desvio do script).
- Supervisão registrada depois do fechamento fica fora da pirâmide daquele mês (só um aviso).
- Quem lê a pirâmide: `analyst` incluído (Gerência, plano da OOC-162).

## Documentação no mesmo PR

`CLAUDE.md` raiz §1 (item da pirâmide no Módulo de Supervisión) e §6 (tabelas append-only novas); `apps/api/CLAUDE.md` ("Supervisão de aula", a pirâmide); `docs/ROADMAP.md` (linha da OOC-214 e as linhas atrasadas da OOC-168/169/172/173); `apps/app/README.md` (Estado por tela).
