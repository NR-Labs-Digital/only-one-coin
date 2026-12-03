# Envio do reporte de supervisão por e-mail (OOC-177) — design

Data: 03/12/2026 · Estado: construído (03/12/2026, decisões com o Miguel — a confirmar com o dono) · Ticket: [OOC-177](https://nr-hub.fly.dev/w/software-house/issues/OOC-177) · Fase: Módulo de Supervisión

Constrói sobre os reportes mensais (OOC-174, `2026-12-02-supervision-teacher-reports-design.md`): o reporte já existe congelado por versão em `supervision_reports`, com PDF montado na hora pelo WeasyPrint. Tudo atrás da flag `backoffice.supervision`, desligada em produção.

## Por quê

Hoje o Apps Script "Reportes docentes v2" manda cada PDF pelo Gmail da coordenação, com o PDF anexo, assunto `Reporte Supervisión - <docente> - <MES>`, e o e-mail do docente vem de uma aba DOCENTES casada pelo nome. Antes do lote, a coordenadora manda uma prova com 3 reportes para ela mesma. Com os reportes no painel, o envio sai dali: do quadro único de docentes (e-mail pessoal da ficha, OOC-196), com registro de quem recebeu qual versão.

## Objetivos

- A coordenação escolhe o mês e envia, num clique, o reporte vigente de cada docente ao **e-mail pessoal da ficha**, com o **PDF anexo** e um texto padrão.
- Registro de cada envio: docente, mês, **versão** do reporte, e-mail de destino, quem enviou, quando — e o estado de entrega que o Brevo devolver.
- O mesmo mês nunca vai duas vezes ao mesmo docente com a mesma versão. Depois de *Rehacer* (versão nova), a versão nova pode ser enviada.
- A tela mostra quem está **sem e-mail pessoal**; completada a ficha, o próximo *Enviar* do mês manda só para quem ainda não recebeu.
- Envio e reenvio individuais, por linha.
- *Enviar prueba a mí*: até 3 reportes do mês ao e-mail de quem clica, sem contar como envio.

## Não objetivos

- **O docente ver os reportes no portal** (OOC-178). O e-mail não leva link.
- **Editar o texto do e-mail no backoffice** (OOC-60): o template novo fica fora de `EDITABLE_EMAIL_KEYS` — *minha decisão*, o texto do script é curto e estável; entra depois se pedirem.
- **Remetente próprio** ("Equipo de Supervisión OOC"): sai com o remetente da plataforma de sempre (`BREVO_SENDER_*`) — *minha decisão*; o nome da equipe vai na assinatura do texto.
- **Pedir confirmação de recebimento** no texto, como o script fazia: o estado de entrega vem do webhook do Brevo, e ninguém lê as respostas — *minha decisão*.
- Gerar reporte que falta: o envio só manda reporte já gerado; *Generar* continua sendo o botão da OOC-174.
- Envio agendado ou automático por data.

## Anti-objetivos

- **O PDF nunca é guardado** — nem no bucket, nem no outbox, nem no Redis. O worker monta o PDF da versão registrada no instante do envio, como todo documento do painel.
- **O e-mail não leva nota, nível nem nome da supervisora** — o anexo é o mesmo PDF da OOC-174, e o corpo só tem nome do docente e mês.
- **Nenhum e-mail sai de staging fora da allowlist** (`AllowlistGuard`, inalterado).
- O `audit_log` nunca guarda o endereço de e-mail.

## Restrições

- E-mail passa pelo **outbox** na mesma transação do registro de envio (`apps/api/CLAUDE.md`, Notificações): um e-mail por docente, nova tentativa automática pela fila (5xx/429/rede), PII fora do Redis (o job leva só o `outboxId`).
- Registro **append-only** (§6): sem grant de UPDATE/DELETE para `ooc_app` e trigger para o dono, como as outras.
- O texto do e-mail nos três locales de `packages/notifications`, enviado em **es-PE** (os e-mails não leem a preferência da conta, OOC-150). O PDF continua só em espanhol (OOC-174).
- E-mail novo entra no **catálogo de e-mails** no mesmo PR, com nome e gatilho nos três locales do app e amostra para o preview (`emailPreviewSamples.ts`).
- Docente demo fora, como em toda lista da supervisão.

## Abordagens consideradas

1. **PDF anexo** — **escolhida** (Miguel, 03/12/2026). É o que os docentes recebem hoje; ninguém precisa entrar em nada. Custo: ensinar anexo ao provider e ao worker.
2. **Link para o portal do docente.** Puxa a OOC-178 (P4) para dentro deste ticket, obriga login para ler o feedback e precisa de flag própria no portal. Descartada.
3. **Os dois.** O link entra quando a OOC-178 existir; não muda nada aqui.

## O desenho

### Anexo no envio de e-mail

- `OutgoingEmail` ganha `attachments?: { fileName: string; content: Uint8Array }[]`. O `BrevoNotificationProvider` manda `attachment: [{ name, content: <base64> }]`. O `LogNotificationProvider` registra só nome e tamanho. Guardas (`AllowlistGuard`, `ReservedDomainGuard`) não mudam.
- O outbox ganha uma coluna **`attachment`** (jsonb, nula), a **referência** do anexo — nunca os bytes: `{ "kind": "supervision_report", "reportId": "<id da versão>" }`. Genérica por `kind` para um próximo anexo (constancia, acta) não pedir coluna nova; hoje só existe esse `kind`.
- Renderização: **um PDF por vez** no processo (fila de espera simples no resolvedor) — o worker `send-email` roda 5 jobs em paralelo numa VM de 512 MB, e cinco WeasyPrint juntos arriscam memória (*minha decisão*).
- O `deliverOutboxEmail` resolve a referência por uma porta injetada (`OutboxAttachmentResolver`): lê a linha de `supervision_reports` pelo id e roda o `SupervisionReportPdf` de sempre. Falha do renderizador é **transitória** (retenta como um 5xx); referência que não existe é falha definitiva (`attachment_missing`). Prova com anexo usa a mesma referência.

### O e-mail

- Template **`supervision_report`**, público novo **`teacher`** no catálogo (`EMAIL_AUDIENCES`), `stage: null`, `conditional: false`, `emitted: true`. A tela de Correos ganha o rótulo do público e o filtro; a jornada do aluno não muda.
- Vars: `teacherName` (primeiro nome para a saudação, e o nome completo no assunto), `monthLabel` ("Noviembre 2026"). Assunto: `Reporte de supervisión · <docente> · <Mes Año>`. Corpo curto: saudação, "adjuntamos el reporte de las clases supervisadas en <mes>", agradecimento, assinatura "Equipo de Supervisión · Only One Coin". Texto exato é do builder, nos três locales.
- `dedupe_key`: `supervision_report:<reportId>:<recipient normalizado>:<tentativa>` — a mesma tentativa nunca entra duas vezes no outbox, mesmo com dois cliques simultâneos. A prova usa `supervision_report_proof:<uuid novo>`.
- Primeiro nome da saudação: o primeiro token do nome congelado no reporte (`SupervisionReportData`), como o PDF faz — *minha decisão*.

### O registro de envios

Tabela **`supervision_report_sends`** (append-only, migration seguinte à `0092`): `id`, `report_id` (a versão, FK `supervision_reports`), `teacher_id`, `month`, `recipient` (o e-mail usado naquele dia), `attempt` (1, 2…), `outbox_id` (FK), `sent_by_user_id`, `created_at`. Índice único em `(report_id, lower(recipient), attempt)`.

- **"Já enviado"** = existe envio para a **versão vigente** no **e-mail pessoal atual** da ficha. Versão nova (*Rehacer*) ou e-mail corrigido na ficha deixam a linha enviável de novo — é o "reenvio de reporte corrigido" do ticket e o caso de e-mail errado. *Minha decisão:* o par (versão, endereço) é o que não se repete; o ticket fala só em mês e docente.
- **Reenviar quando não chegou** (decisão do Miguel, 03/12/2026): a última tentativa da versão vigente no e-mail atual que **falhou** (`outbox.status` `failed`), foi **bloqueada** (`blocked`, a allowlist de staging ou o Brevo) ou **voltou** (`delivery_status` `hard_bounce`/`soft_bounce`/`blocked` como última palavra) libera uma tentativa nova (`attempt + 1`). Entregue, enviada sem retorno ainda, ou na fila (`pending`) continua sendo "já enviado".
- O estado de entrega é lido do outbox da última tentativa (`status`, `delivery_status`) — não é gravado de novo. Na API vira `delivery`: `queued` (`pending`), `sent` (`sent` sem retorno), `delivered`, `bounced` (hard/soft bounce), `blocked` (bloqueado na saída ou pelo Brevo), `failed` — *minha decisão* do mapeamento.
- A tela *No entregados* de Correos (OOC-90) **não** passa a listar este e-mail: ela só lê os templates do aluno, e o reenvio genérico dela copia as vars sem o anexo. O reenvio do reporte é sempre pela aba Reportes.
- Prova não grava aqui (vai ao outbox com `is_proof`).

### Ações e regras

- **Enviar reportes del mes** (`POST /supervision/reports/send` `{ month }`): para cada docente do mês com reporte gerado, e-mail pessoal e **sem envio da versão vigente ao e-mail atual**, grava o envio (tentativa 1) + o outbox numa transação (uma só para o lote; 87 linhas). Pula quem não tem e-mail (contado). O lote **não** refaz tentativa que falhou — isso é por linha (*minha decisão*: um lote nunca vira reenvio em massa).
  - **Docente fora do quadro** (`inactive`) **recebe** (decisão do Miguel, 03/12/2026): é feedback de aulas que ele deu. A linha leva o selo *Fuera del cuadro*, e a confirmação do lote diz quantos. Responde `{ sent, withoutEmail }`. Idempotente pelo índice único (`ON CONFLICT DO NOTHING`, e o outbox correspondente só entra se o envio entrou).
  - **Reporte desatualizado** (`stale` da OOC-174) **é enviado como está**; a confirmação diz quantos estão desatualizados para a pessoa refazer antes se quiser — avisa, não trava (*minha decisão*).
  - Só mês **já terminado** (o mesmo `canGenerate` da OOC-174) — não existe reporte de mês aberto.
- **Enviar / Reenviar** por linha (`POST /supervision/reports/:teacherId/:month/send`): mesma regra para um docente. Já enviado (mesma versão, mesmo e-mail, última tentativa não falhou) é 409 `supervision_report.already_sent`; tentativa que falhou ou voltou grava a seguinte; sem e-mail, 422 `supervision_report.teacher_without_email`; sem reporte, o 404 `supervision_report.not_found` que o *Rehacer* já usa.
- **Enviar prueba a mí** (`POST /supervision/reports/proof` `{ month }`): os 3 primeiros reportes vigentes do mês (ordem da lista, por nome) ao e-mail da conta da sessão, `is_proof`, assunto marcado como as provas de Correos. Sem registro de envio. Rate limit próprio (provisório, 10/h por conta) — *minha decisão*, como os outros envios manuais.
- ***Rehacer* depois do envio** continua permitido; a confirmação ganha o aviso "este reporte ya fue enviado — la versión nueva queda sin enviar" (previsto na OOC-174).
- `audit_log` (entram no catálogo da bitácora no mesmo PR, nunca o endereço):
  - `supervision_report.sent` `{ month, count, withoutEmail }` no lote; `{ teacherId, month, version }` no individual;
  - `supervision_report.proof_sent` `{ month, count }`.

### Permissão

`supervision.reports_send` (área `supervision`, `access: "edit"`, padrão `master`/`admin`/`academic_supervisor`), já prevista no `CLAUDE.md` (OOC-162). Ler o estado de envio vem junto do `GET /supervision/reports` (`supervision.reports`). Rótulo nos três idiomas; `permission-catalog.test.ts` e `permission-matrix.test.ts` cobrem. Não é MFA-sensível.

### API

- `GET /supervision/reports?month=` — cada linha ganha `active` (docente no quadro), `email` (`{ hasPersonalEmail: boolean }`; o endereço não volta na lista — *minha decisão*, a tela não precisa) e `send` (`null` ou a última tentativa: `{ version, attempt, sentAt, sentByName, sameAsCurrent: boolean, delivery: "queued" | "sent" | "delivered" | "bounced" | "blocked" | "failed", canRetry: boolean }`), mais `canSend` (a sessão tem `supervision.reports_send`).
- `POST /supervision/reports/send`, `POST /supervision/reports/:teacherId/:month/send`, `POST /supervision/reports/proof`.

### Tela (aba Reportes, OOC-174)

Ao lado do estado do reporte, a coluna **Envío**:

```
Docente          Supervisiones  Reporte              Envío                      
Ana Pérez        3              Generado · v1        Enviado 02/12 · Entregado   [Descargar] [Rehacer]
Luis Gómez       2              Desactualizado · v1  Enviado 02/12 (v1)          [Descargar] [Rehacer]
Rosa Díaz        4              Generado · v2        Versión nueva sin enviar    [Enviar]
Juan Ríos        1              Generado · v1        Sin correo personal →ficha  
Mara Vela        2              Generado · v1        Enviado 02/12 · Rebotado    [Reenviar]
Teo Rojas ⓘFuera del cuadro 1  Generado · v1        Sin enviar                  [Enviar]
Eva Soto         2              Sin generar          —
                                          [Enviar prueba a mí]  [Enviar reportes del mes (2)]
```

- *Sin correo personal* leva à ficha do docente (quem corrige a ficha completa ali).
- O botão do lote diz quantos vão; a confirmação diz quantos sem e-mail e quantos desatualizados.
- Sem `supervision.reports_send`, os botões de envio somem e a coluna continua.
- (?) na coluna, nos estados e nos dois botões (skill `screen-help`). Tudo nos três locales.

## O que fica para quem constrói

- Texto exato do e-mail e dos (?).
- Onde mora o resolvedor de anexo (porta no worker, implementação na infra do reporte) e os nomes.
- O número da migration (a próxima livre no `main`).
- Ordem dos commits e granularidade dos testes; os de banco (`*.integration.test.ts`) cobrem o índice único e a trava append-only.
- Documentação: `CLAUDE.md` §1 (item da supervisão) e §5 (contagem de e-mails disparados), `apps/api/CLAUDE.md` (Notificações: anexo; Supervisão: envio), `packages/db/CLAUDE.md` e §6 (tabela nova na lista append-only), `docs/ROADMAP.md`, `apps/app/README.md`.

## Decisões a confirmar com o dono

- Remetente e texto padrão (sem pedir confirmação de recebimento).
- Reenvio permitido por versão nova, e-mail corrigido **ou** tentativa que não chegou.
- Docente fora do quadro recebe o reporte.
- Lote envia reporte desatualizado (avisa).
