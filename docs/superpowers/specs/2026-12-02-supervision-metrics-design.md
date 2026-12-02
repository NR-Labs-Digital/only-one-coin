# Painel de métricas de supervisão (OOC-175) — design

Data: 02/12/2026 · Ticket: [OOC-175](https://nr-hub.fly.dev/w/software-house/issues/OOC-175) · Fase: Módulo de Supervisión

Constrói sobre o formulário (OOC-168), as incidências (OOC-173), a pirâmide (OOC-214, `2026-12-01-supervision-risk-pyramid-design.md`) e os reportes (OOC-174). Tudo atrás da flag `backoffice.supervision`, desligada em produção.

## Por quê

A coordenação de supervisão monta o informe mensal a partir das abas DASHBOARD, CRITERIOS DEL MES e ANÁLISIS DEL MES da planilha BASE (script "Supervision Automatica", `calcularMes` / `guardarCriterios_` / `leerAnalisis_`). Com as supervisões no painel, os números saem dele. O informe continua montado fora (ticket: "não gerar apresentação nem informe"); a tela entrega os números, os gráficos como imagem e o texto da análise.

## Objetivos

- Uma aba **Métricas** na seção Supervisión, com filtro de mês (`YYYY-MM`, padrão o mês anterior em Lima, como a pirâmide).
- Cartões: supervisões do mês, docentes supervisionados e média geral, cada um com o mês anterior ao lado.
- Gráficos A–E: a média de cada critério dentro do seu grupo.
- Supervisões por módulo.
- Por supervisora: total no mês e total com feedback escrito, em barras, mais a evolução dos últimos 12 meses; clicar abre a lista (data, docente, módulo, horário). Só contagem, sem meta.
- Pontos fracos e problema institucional; pontos fortes.
- Da pirâmide (OOC-214): a distribuição por nível e os docentes em risco.
- **Análise do mês**: texto da coordenação ao lado dos números.
- Exportar cada gráfico como PNG.
- A supervisora (só `supervision.record_own`) vê **somente a própria contagem** — checado na API.

## Não objetivos

- Cancelamentos (OOC-163) e enquete (OOC-165): entram quando existirem.
- Meta e atraso por supervisora (CONTROL SUPERVISORAS): fora, como na OOC-172.
- Gerar o informe em Slides ou PDF.
- *Siguen / Nuevos / Salieron* da pirâmide: o painel mostra o mês e o anterior por docente na própria aba Pirámide, que já existe.

## Anti-objetivos

- A supervisora vendo nota, média ou critério de supervisão alheia — a rota dela não devolve nada disso.
- O docente vendo qualquer número (nenhuma rota de `/teaching/*` muda).
- Limite fixo no código: o "≤ 3" e os 10% são configuração.
- Ponto flutuante decidindo o "problema institucional".

## Abordagens consideradas

**O que a supervisora vê** (escolha do Miguel, 02/12/2026: seguir com a recomendação).
- **A) Só a própria contagem — escolhida.** Total e com feedback no mês, evolução de 12 meses e a lista das próprias supervisões. É o texto do ticket e não expõe nota.
- B) O painel inteiro recortado nas supervisões dela: o dobro de números e nota de docentes que ela não supervisionou na média de outro corte.

**O "≤ 3" dos pontos fracos.**
- **Reaproveitar `risk_score_threshold` (OOC-214) — escolhida.** O script usa o mesmo `umbral` para a pirâmide e para CRITERIOS DEL MES; dois números para a mesma "falla" divergiriam. Só os 10% viram parâmetro novo.
- Um parâmetro próprio: descartado pelo motivo acima.

**A análise do mês.**
- **Uma linha por mês, editada no lugar — escolhida.** Como a linha da aba ANÁLISIS DEL MES; o `audit_log` guarda só os nomes dos campos (ticket). Texto de trabalho da coordenação, não registro legal.
- Append-only com versões: descartado — nada pede histórico do texto, e o ticket já fixa o `audit_log` com nomes.

**Gráficos e exportação.**
- **Os gráficos do painel (`components/backoffice/charts.tsx`) na tela, e o PNG desenhado num `<canvas>` a partir dos mesmos dados — escolhida.** Os gráficos do painel são HTML, não SVG; capturar HTML pediria uma biblioteca nova (`html-to-image`). Desenhar o PNG dos dados dá uma imagem limpa, de fundo branco, igual no tema claro e no escuro, sem dependência.
- Biblioteca de captura: descartada (peça nova, resultado depende do tema e da largura da tela).

## Regras de cálculo

Entrada: as supervisões **vivas** (`deleted_at is null`) cuja `session_date` cai no mês, de docente **não demo** (como a pirâmide). O mês é o da aula.

- **Supervisões do mês** = quantas.
- **Docentes supervisionados** = docentes distintos com ao menos uma supervisão (incidência sozinha não conta — o `nDocentesConSup` do script).
- **Média geral** = soma de todas as notas ÷ quantidade de notas. A API manda `scoreSum` e `scoreCount`; a tela divide e mostra com 2 decimais.
- **Gráficos A–E**: por grupo do formulário, por critério, `scoreSum`/`scoreCount`. Rótulos e ordem vêm da versão de formulário **mais nova** entre as supervisões do mês; critério que só existe numa versão anterior entra ao fim do seu grupo com o rótulo daquela versão. Dado do cliente, em espanhol.
- **Por módulo**: contagem por `(module, full_course)` congelados na supervisão; `module` nulo e não curso completo é "sem módulo".
- **Feedback escrito**: `hasWrittenFeedback` (OOC-174) — mais de 3 caracteres em positivos ou a melhorar.
- **Por supervisora**: total e com feedback no mês; evolução nos 12 meses que terminam no mês escolhido. Supervisora = `supervisor_user_id`; o nome é o da conta (`"user".name`), conta eliminada mostra o nome que ficou.
- **Pontos fracos**: para cada critério com alguma nota ≤ `risk_score_threshold`: quantas supervisões e quantos docentes distintos. **Problema institucional** ⇔ `100 × docentes ≥ supervision_institutional_percent × docentes supervisionados` (inteiro, sem float; zero supervisionados nunca é institucional). Ordem: docentes desc, supervisões desc, ordem do formulário.
- **Pontos fortes**: docentes cujas notas, em todas as supervisões do mês, são todas 5 (`MAX_SUPERVISION_SCORE`).
- **Pirâmide**: a tela lê `GET /supervision/risk?month=` (já existe): `levelCounts` é a distribuição; **docentes em risco** = linhas com nível final `high` ou `medium`, na ordem da pirâmide.

## Dados (migration `0092`)

- `platform_settings.supervision_institutional_percent` int, padrão **10**, CHECK 1–100. Lido e escrito pelo repositório de métricas (como os blocos e a pirâmide), fora da tela de Configuração geral.
- **`supervision_month_analyses`**: `id`, `month` (text `YYYY-MM`, CHECK, único), `main_message`, `conclusions`, `problems`, `actions`, `decisions` (text, nulos, até 5000 cada), `updated_by_user_id` (FK `"user"`), `created_at`, `updated_at`. Sem `deleted_at` e sem rota de apagar: esvaziar os campos é o "apagar". Não entra na lista de append-only (é editada).

Os cinco campos são os do ticket; o script tinha quatro (mensagem principal, problemas institucionais com a ação proposta, ações trabalhadas, decisões) — **conclusões** é o quinto.

## Rotas (`apps/api/src/http/supervision/SupervisionMetricsRoutes.ts`)

| Rota | Permissão | O quê |
| --- | --- | --- |
| `GET /supervision/metrics?month=` | `supervision.metrics` | Tudo do mês acima, mais o mês anterior dos cartões, a evolução de 12 meses por supervisora, `scoreThreshold` e `institutionalPercent` usados. |
| `GET /supervision/metrics/supervisors/:userId/supervisions?month=` | `supervision.metrics` | A lista da supervisora no mês: data, docente, módulo, curso completo, horário (slots), se tem feedback. Ordem por data. |
| `GET /supervision/metrics/mine?month=` | `supervision.record_own` | A contagem **da sessão**: total e com feedback no mês, evolução de 12 meses e a lista. Nunca nota. O id vem da sessão, nunca do cliente. |
| `GET /supervision/metrics/analysis?month=` | `supervision.metrics` | O texto do mês (campos nulos quando não há), quem editou e quando. |
| `PUT /supervision/metrics/analysis/:month` | `supervision.edit_all` | Grava os cinco campos (cada um texto ou nulo; vazio vira nulo). Audita `supervision.month_analysis_updated` `{month, fields}` só quando algo muda. |
| `GET /supervision/metrics/settings` · `PUT` | `supervision.metrics` · `supervision.configure` | `{ institutionalPercent }`. Audita `supervision.metrics_settings_updated` `{fields}`. 422 `supervision.metrics_settings_invalid` fora de 1–100. |

Mês inválido ou depois do atual em Lima: 422 `supervision.metrics_month_invalid`. Nenhuma permissão nova; as ações novas entram em `auditCatalog.ts`.

## Telas

Aba **Métricas** (`/backoffice/supervision/metrics`), visível com `supervision.metrics` ou `supervision.record_own`. Quem tem `metrics` vê o painel; quem só tem `record_own` vê *Mis números*.

```
Métricas · [◀ noviembre 2026 ▶]
[Supervisiones 84  ▲12 vs oct] [Docentes supervisados 61  ▲3] [Promedio general 4,62  ▼0,05]

A. Dominio …   [PNG]   B. …   [PNG]   … (uma barra horizontal por critério, escala 1–5)
Supervisiones por módulo [PNG]
Por supervisora (mes) [PNG]          Evolución mensual [PNG]
  Ana  ████████ 32 · con feedback 30  → clique abre a lista
Puntos débiles (nota ≤ 3)   tabla: criterio · grupo · supervisiones · docentes · % · ⚠ institucional
Puntos fuertes: docentes con 5 en todo
Pirámide: distribución [PNG] · docentes en riesgo (link para a aba Pirámide)
Análisis del mes: cinco campos (texto; [Editar] com edit_all)
```

- *Mis números*: o mesmo seletor de mês, as barras total/com feedback do mês, a evolução e a lista.
- Rótulos dos números e estados nos três idiomas; nomes de critério e grupo são dado do cliente.
- (?) ao lado do que não é óbvio (skill `screen-help`): feedback escrito, ponto fraco, institucional, média.
- **Configuración** ganha, no bloco das regras, o campo *% para tema institucional* (com `configure`).
- Celular: cartões em coluna, gráficos em largura cheia, tabela vira cartões (`apps/app/CLAUDE.md`).

## Testes

- Domínio: função pura das métricas (média, institucional na fronteira exata 10% — 1 de 10 é, 1 de 11 não —, pontos fortes, versões de formulário misturadas, módulos, feedback) e use cases (mês inválido, análise vazia vira nulo, `fields` só do que mudou, percentual fora da faixa).
- Repositório contra o Postgres: só linhas vivas, só o mês, docente demo fora, `mine` só da sessão.
- Rotas: autorização por permissão (cargo errado falha; quem só tem `record_own` não lê `/supervision/metrics`).
- App: o desenho do PNG (dimensões, título) e a divisão de cartões.

## Fica para quem construir

- Nomes de componentes, quantos gráficos por linha.
- O texto das ajudas (?), nos três idiomas.

## Contrato das respostas (JSON)

Datas `YYYY-MM-DD`, instantes ISO 8601 UTC, meses `YYYY-MM`. `WeeklySlot` é o mesmo das supervisões (`packages/domain/src/catalog/classGroupTeaching.ts`).

```ts
// GET /supervision/metrics?month=
type MetricsMonth = {
  month: string
  scoreThreshold: number        // risk_score_threshold em vigor
  institutionalPercent: number  // supervision_institutional_percent em vigor
  current: MonthTotals
  previous: MonthTotals & { month: string }
  groups: { key: string; label: string; criteria: { key: string; label: string; scoreSum: number; scoreCount: number }[] }[]
  modules: { module: number | null; fullCourse: boolean; count: number }[]   // module asc, nulo por último
  supervisors: { userId: string; name: string | null; total: number; withFeedback: number }[] // total desc, nome
  trend: { months: string[] /* 12, o último é `month` */; supervisors: { userId: string; name: string | null; totals: number[]; withFeedback: number[] }[] }
  weaknesses: { key: string; label: string; groupKey: string; groupLabel: string; supervisions: number; teachers: number; institutional: boolean }[]
  strengths: { teacherId: string; teacherName: string; supervisions: number }[] // nome asc
}
type MonthTotals = { supervisions: number; teachers: number; scoreSum: number; scoreCount: number }

// GET /supervision/metrics/supervisors/:userId/supervisions?month=  → { items: SupervisionLine[] }
type SupervisionLine = { id: string; sessionDate: string; teacherName: string; module: number | null; fullCourse: boolean; slots: WeeklySlot[]; hasFeedback: boolean }

// GET /supervision/metrics/mine?month=
type MyMetrics = { month: string; total: number; withFeedback: number; trend: { months: string[]; totals: number[]; withFeedback: number[] }; items: SupervisionLine[] }

// GET /supervision/metrics/analysis?month=   ·   PUT /supervision/metrics/analysis/:month (corpo: os cinco campos) → MonthAnalysis
type MonthAnalysis = { month: string; mainMessage: string | null; conclusions: string | null; problems: string | null; actions: string | null; decisions: string | null; updatedAt: string | null; updatedByName: string | null }

// GET · PUT /supervision/metrics/settings
type MetricsSettings = { institutionalPercent: number }
```
