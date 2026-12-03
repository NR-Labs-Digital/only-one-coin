# Portal do docente: ver seus reportes (OOC-178)

_Desenho curto, 03/12/2026 — decisões com o Miguel, a confirmar com o dono._

## Por quê

O docente recebe o reporte mensal de feedback por e-mail (OOC-177). O cliente quer que ele também o encontre no portal ("idealmente", P4): o e-mail se perde, rebota, cai em spam. O portal é o arquivo dele.

## O que entra

- Na home do portal do docente, um bloco **Mis reportes**: um item por mês, mais novo primeiro, com o mês, a data em que foi enviado e *Descargar* (o mesmo PDF do e-mail, só em espanhol).
- **O docente vê só o que foi enviado a ele** (decisão do Miguel): para cada mês, a **última versão com algum envio** registrado em `supervision_report_sends`. Gerar continua sendo rascunho da coordenação; *Rehacer* sem reenviar deixa o portal na versão que o docente recebeu, então portal e e-mail batem. A prova (*Enviar prueba a mí*) não grava envio e não conta.
- **Envio que rebotou, foi bloqueado ou falhou conta como enviado** (*minha decisão*): a coordenação liberou o reporte, e o portal é justamente o caminho de quem não recebeu o e-mail.
- "Enviado el" é o instante do primeiro envio daquela versão.
- Sem nota, nível, incidência nem supervisora: o conteúdo congelado do reporte já não os tem (schema estrito da OOC-174), e a lista só leva mês, data de envio e id da versão.

## Como

- **API**, no padrão das actas de notas (`/teaching/grade-register-records`):
  - `GET /teaching/supervision-reports` — os reportes enviados da ficha ligada à conta. Conta sem ficha (`teacherId` nulo) → lista vazia.
  - `GET /teaching/supervision-reports/:reportId/pdf` — o PDF daquela versão, montado na hora pelo `SupervisionReportPdf` de sempre. Versão de outro docente, versão nunca enviada ou id que não existe → o mesmo 404.
  - O escopo é checado no caso de uso, pelo `teacher_id` da ficha da sessão, nunca por id vindo do cliente.
- **Permissão** `teaching.own_feedback` (o nome que a OOC-162 reservou), `access: "view"`, `grant: "teacher"`, padrão `teacher`, com rótulo nos três idiomas.
- **Bitácora:** o download do docente grava o mesmo `supervision.report.downloaded` da equipe (como a acta faz com `grade_register_record.downloaded`) — o ator diz quem foi.
- **Flag** `teacher.supervision_reports` no registro, **desligada em produção** como o resto do módulo; desligada, o bloco não aparece (a API continua igual — flag não é controle de acesso).
- **Tela:** `own-supervision-reports.tsx` ao lado de `own-grade-records.tsx`, mesmo desenho; sem reportes, o bloco não aparece (*minha decisão*: um bloco vazio todo mês na home de quem nunca foi supervisionado é ruído). Texto nos três locales; (?) explicando o que é o reporte.

## Fora

- Mostrar o reporte como texto na tela (o PDF é o que o e-mail mandou).
- Link no e-mail para o portal (a OOC-177 decidiu sem link; entra quando alguém pedir).
- Avisar no sino do docente que chegou reporte.

## Docs no mesmo PR

`CLAUDE.md` raiz (item dos reportes), `apps/api/CLAUDE.md` (rotas e escopo), `docs/ROADMAP.md` (Estado), `apps/app/README.md` (Estado por tela), catálogo de permissões.
