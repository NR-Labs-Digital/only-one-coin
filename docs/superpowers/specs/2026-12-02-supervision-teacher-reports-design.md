# Reportes de supervisão a docentes (OOC-174) — design

Data: 02/12/2026 · Estado: construído (API, PDF e telas), em PR · Ticket: [OOC-174](https://nr-hub.fly.dev/w/software-house/issues/OOC-174) · Fase: Módulo de Supervisión

Constrói sobre o formulário de supervisão (OOC-168, `2026-12-01-supervision-form-design.md`), a agenda e o histórico (OOC-172) e a pirâmide (OOC-214, `2026-12-01-supervision-risk-pyramid-design.md`), todos atrás da flag `backoffice.supervision`, desligada em produção.

## Por quê

Todo mês a coordenação de supervisão manda a cada docente supervisionado um PDF com o feedback das aulas observadas (87 reportes em outubro/2026). Hoje isso roda no Apps Script "Reportes de supervisión a docentes · versión 2", numa planilha separada: lê as respostas do Google Forms, limpa o texto, monta um Google Doc por docente a partir de um modelo, exporta o PDF, grava numa aba REGISTRO REPORTES e envia por Gmail. Com as supervisões já no painel, o reporte sai dali, do quadro único de docentes, sem planilha.

A referência é o código anexado pelo cliente (`REPORTES DE SUPERVISIÓN A DOCENTES · versión 2`). Onde este documento diz "o script", é ele: `rpCrearReporte_` (o desenho), `rpAnalizar_`/`rpLimpiarTexto_`/`RP_DESCARTAR`/`RP_SALUDO` (a limpeza), `RP_TEMAS`/`rpTemaDe_`/`rpTop_` (o resumo) e `rpGuardarRegistro_` (o registro).

## Objetivos

- A coordenação gera, para um mês, o reporte de cada docente com ao menos uma supervisão com feedback escrito naquele mês, e baixa o PDF.
- O PDF reproduz o desenho do script: cabeçalho com logo, docente e mês; faixa com mês, aulas supervisionadas e módulos; "1. En resumen" com até 4 temas em *Lo que más destaca* e até 4 em *Para seguir trabajando*; "2. Detalle de cada supervisión", um cartão por supervisão; fechamento.
- O reporte **congela** o que imprimiu (decisão do Miguel, 02/12/2026): os cartões já limpos e o resumo ficam gravados, e o PDF é sempre montado a partir deles. O e-mail (OOC-177) e o portal do docente (OOC-178) vão mostrar exatamente o que foi gerado.
- Gerar o mesmo mês duas vezes não duplica: só cria o reporte de quem ainda não tem.
- *Rehacer* gera uma versão nova do reporte de um docente — o caminho para quem corrigiu o texto de uma supervisão no painel (OOC-172). A tela avisa quando um reporte ficou desatualizado.
- Os 20 temas do resumo e as palavras-chave de cada um ficam em configuração, editados pela coordenação de supervisão.

## Não objetivos

- **Word / .docx** (decisão do Miguel, 02/12/2026): só PDF. Corrigir é corrigir o texto da supervisão no painel e refazer o reporte. Se alguém pedir Word, volta como exportação.
- **Enviar por e-mail**, a prova "envia-me 3" e "docentes sem e-mail": OOC-177.
- **O docente ver os reportes no portal**: OOC-178.
- **Separar positivos/a melhorar pelos títulos numa caixa única** e a aba REVISAR TÍTULOS do script: só servem ao histórico migrado (OOC-179), que tem uma caixa OBSERVACIONES só. As supervisões do painel já têm as duas caixas (OOC-168).
- **Refazer todos de uma vez.** O script pede apagar as linhas do registro e gerar de novo; aqui *Rehacer* é por docente. Se a coordenação pedir em lote, entra depois.
- **Temas por IA** (OOC-171): o resumo é a lista fixa de temas por palavra-chave, como o script.

## Anti-objetivos

- **Nada de nota, nível da pirâmide, nome da supervisora, incidência, enquete ou cancelamento no PDF** (regra do ticket, igual ao script). O formato do dado congelado não tem campo para isso — garantido pelo tipo, não pela tela.
- **O texto da supervisora não é reescrito.** A limpeza tira emojis, saudações, despedidas e pedidos de "confirmar recepción", por regra fixa, e nada mais: nenhuma frase é parafraseada nem traduzida.
- **Nenhum número na tela do resumo do PDF**: os temas aparecem sem contagem, como no script.

## Restrições

- Documento do engine é **só em espanhol** (decisão de 23/10/2026, a mesma da acta). A revisão técnica do ticket pedia a moldura nos três idiomas; seguimos a decisão registrada (**a confirmar com o dono**). A tela do backoffice continua trilíngue.
- O PDF é montado na hora a cada download, **nunca guardado** (padrão dos documentos do painel), pelo WeasyPrint de sempre. A renderização **nunca acessa a rede**: logo e qualquer imagem entram como data URI.
- Append-only no Postgres para o que foi gerado (§6, mesma trava das outras tabelas append-only: sem grant de UPDATE/DELETE para `ooc_app` e trigger para o dono).
- `audit_log` com ids e nomes de campos, nunca o texto do feedback.
- Docente demo fica fora (`teachers.is_demo`), como em toda lista da supervisão.
- Mês no formato `YYYY-MM`, lido como **o mês da aula** (`sessionDate`), não o do registro — o mesmo da pirâmide e do histórico.

## Abordagens consideradas

1. **Ao vivo:** o PDF é montado das supervisões de hoje a cada download; o registro só marca o mês. Descartada: o que o docente leria no portal mudaria sozinho depois do envio, e *Rehacer* perderia o sentido.
2. **Congelado, layout como template editável** (tipo de documento Liquid em NR Labs → Documentos, como a acta). Descartada (decisão do Miguel, 02/12/2026): o desenho (cartões coloridos, faixa creme, duas colunas verde/laranja) viraria HTML dentro de um editor visual feito para quem não sabe HTML; uma edição descuidada quebraria os 87 reportes, e sem modelo publicado nada imprimiria. Só a NR Labs mexeria nele, e ela pode fazer deploy.
3. **Congelado, layout no código** — **escolhida** (Miguel, 02/12/2026). O desenho do script é uma moldura HTML fixa no código; os textos fixos ficam no locale de documentos (es-PE); o registro guarda o conteúdo. Mudar frase ou cor pede deploy. Se um dia pedirem para editar a saudação, só aquele bloco vira template.

## O desenho

### Quais supervisões entram

Para um docente e um mês: as supervisões vivas (`deleted_at` nulo) cujo docente congelado é ele, com `sessionDate` naquele mês e com **feedback escrito** — `hasWrittenFeedback` (`packages/domain/src/supervision/Supervision.ts`): positivos ou a melhorar com mais de 3 caracteres. Em ordem de `sessionDate`, depois de registro. Uma supervisão cujo texto, depois de limpo, não tem nenhum ponto não vira cartão (*minha decisão*: é o caso "só saudação"; se nenhuma sobrar, o docente não tem reporte). **"Qualificada" é sempre depois da limpeza**, em todo lugar: a lista, o "quantos faltam" do botão, a geração e o *Rehacer* rodam a mesma função pura (barata), então um docente só com supervisões vazias depois de limpas não aparece como *Sin generar* (*minha decisão*).

### Limpar e quebrar o texto em pontos

Função pura no domínio (`packages/domain/src/supervision/report/`), testada contra trechos reais do script. Para cada caixa, com a seção inicial = a da caixa (`pos` para positivos, `mej` para a melhorar):

1. **Limpar** (`rpLimpiarTexto_`): NFKC (desfaz as letras "negrito especial" 𝗔𝘀𝗽…), tira emojis, bandeiras, modificadores de tom, seletores de variação, zero-width e `\r`.
2. Por linha: tira o marcador de lista (`•`, `-`, `1.`, `✓`…), asteriscos e `_itálico_` do WhatsApp.
3. **Descarta** a linha que bate em `RP_DESCARTAR` (assinatura "Feedback – nome", "atte", "atentamente", "saludos", "equipo de supervisión", "keep up the great work"…) e a que pede confirmar recepção.
4. **Título** (`RP_POS`/`RP_MEJ`, até 60 caracteres): muda a seção e não vira ponto; "Aspectos a mejorar: texto" muda a seção e o resto vira ponto. Assim um título "Aspectos a mejorar" escrito dentro da caixa de positivos manda os pontos seguintes para a melhorar — os sinônimos *a reforzar, por mejorar, a considerar, sugerencias, recomendaciones* caem todos em **Aspectos a mejorar**, como pede o ticket.
5. **Ponto** (`rpPunto_`): "Tema: texto" com tema curto (até 7 palavras, sem terminar em dígito, sem URL) vira `{tema, texto}`; senão `{texto}`. Primeira letra maiúscula.
6. Antes do primeiro título, linha de saudação (`RP_SALUDO`: "hola", "estimado/a", "buenos días", "gracias por tu…", "hemos supervisado", "a continuación") é descartada.
7. **Tema solto** (`rpUnirTemaSuelto_`): linha curta sem ponto final seguida de uma longa vira um ponto só.
8. **Fechamento** (`cierre`): numa seção com pontos "com forma" (tema ou marcador), as frases soltas do fim ("¡Sigue así!") saem da lista e vão para uma linha em itálico ao pé do cartão, sem saudação.

As expressões regulares do script vêm como estão (constantes do domínio, não configuração): são a regra que o cliente já usa, heurística sem garantia, e mudá-las é mudança de código.

O cartão leva positivos e a melhorar; o bloco **Observaciones** do script (texto sem título numa caixa única) não existe aqui, porque cada caixa já sabe a sua seção. Texto antes de qualquer título fica na seção da caixa.

### O resumo: temas configuráveis

- **Temas** em tabela própria, editados em *Configuración → Temas del reporte* (permissão `supervision.configure`, como os tipos de incidência): nome, palavras-chave, ordem. Semeados com os 20 do script, na ordem dele. Nome único sem maiúscula, acento nem espaço; retirar é exclusão lógica; o último não sai. `audit_log` com os nomes dos campos.
- **Palavras-chave sem regex** (*minha decisão*: a equipe não edita regex, e uma regex digitada é porta para ReDoS). Cada palavra-chave é uma palavra ou expressão curta, comparada sobre o texto normalizado (minúsculo, sem acento): **terminada em `*` casa o começo de uma palavra** (`puntual*` casa "puntualidad"); **sem `*` casa a palavra ou expressão inteira** (`tarde`, `on time`, `notas`). A semente traduz cada regex do script nessa forma (`/puntual|punctual|ingres|on time|llegada|tarde\b|late\b/` → `puntual*, punctual*, ingres*, on time, llegada*, tarde, late`). Diferença aceita: no script `grab` casava também no meio da palavra; aqui casa no começo.
- **Tema de um ponto** (`rpTemaDe_`): pelo tema escrito, se casar algum tema da lista; senão, **o próprio tema escrito, se tiver até 5 palavras** (como o script — por isso o resumo pode mostrar um tema que não está na lista); senão, pelos primeiros 140 caracteres do texto. O primeiro tema da lista, na ordem configurada, ganha.
- **Top 4** (`rpTop_`), separado para positivos e a melhorar: cada supervisão conta uma vez por tema; empate pela primeira aparição. Sem contagem no PDF. Coluna vazia mostra a frase do script ("Este mes no se registraron aspectos a mejorar. ¡Sigue así!").
- O resumo é calculado **na geração** e congelado. Mudar os temas não reescreve reporte gerado nem o marca desatualizado (*minha decisão*); vale para o próximo *Generar*/*Rehacer*.

### O registro

Uma tabela **append-only**, `supervision_reports`: uma linha por versão — `teacher_id`, `month` (`YYYY-MM`), `version` (1, 2…), `data` (jsonb, o conteúdo congelado), `input_fingerprint`, `created_by`, `created_at`; único em `(teacher_id, month, version)`. Vale a versão mais alta.

**Conteúdo congelado** (schema zod, `SupervisionReportDataSchema`): o nome do docente (do quadro, no dia), o mês, a lista de módulos distintos, e os cartões — por supervisão: rótulo do módulo, horário (o congelado na supervisão), número da sessão, data da aula, pontos positivos, pontos a melhorar (`{tema?, texto}`) e o fechamento — mais os temas do resumo de cada coluna. Nada de id de supervisora, nota, nível ou incidência no schema. O nº de aulas supervisionadas é o número de cartões.

**Rótulo do módulo** (*minha decisão*; no script era o texto que a supervisora digitava): a supervisão congela curso, nº do módulo e curso completo, então o cartão imprime "<curso> · Módulo 3", "<curso> · Curso completo" ou só "<curso>" sem módulo definido. A faixa MÓDULO lista os rótulos distintos, na ordem em que aparecem — dois cursos com o mesmo número de módulo são dois rótulos.

**Desatualizado:** `input_fingerprint` é um hash da lista (id da supervisão, `updated_at`) das supervisões que entraram. Na lista, a API recalcula sobre as supervisões de hoje; diferente do gravado → *Desactualizado* (supervisão corrigida, nova com feedback, excluída). É só um selo; nada se refaz sozinho.

### Ações e regras

- **Generar reportes del mes**: só para mês **anterior ao atual** em Lima (*minha decisão*: é um reporte do mês fechado de aulas; o script sugere o mês anterior). Cria a versão 1 de cada docente com supervisões qualificadas e sem reporte naquele mês; quem já tem fica como está. Idempotente; corrida resolvida pelo índice único (`ON CONFLICT DO NOTHING`). Responde quantos criou. 87 reportes são 87 linhas de jsonb — síncrono na rota, sem fila (*minha decisão*; se medir lento, vira job).
- **Rehacer** (um docente, um mês com reporte): grava a versão seguinte com o conteúdo de hoje. Sem motivo (*minha decisão*: refazer não apaga nada, a versão anterior fica). Se não restar supervisão qualificada, é recusado (422) e o reporte existente continua. **Depois do envio** (OOC-177), refazer continua permitido, como no script (que pergunta se reenvia): cada versão tem id próprio e nunca muda, então o envio vai gravar **qual versão** mandou, e o portal (OOC-178) decide se mostra a enviada ou a vigente. Nada disso precisa de coluna nesta tabela; a confirmação do *Rehacer* ganha o aviso "já enviado" quando a OOC-177 existir.
- **Descargar**: PDF da versão vigente, montado na hora. `Content-Disposition: attachment; filename="reporte-supervision-<nome-em-slug>-2026-11.pdf"`, `Cache-Control: no-store`.
- `audit_log`: `supervision_report.generated` (mês, quantos), `supervision_report.regenerated` (docente, mês, versão), `supervision_report.downloaded` (docente, mês, versão). Entram no catálogo da bitácora no mesmo PR.

### Permissão

Nova `supervision.reports` (área `supervision`, `access: "edit"`, padrão `master`/`admin`/`academic_supervisor`): lista, gera, refaz e baixa. O `analyst` (Gerência) fica fora — o reporte é feedback escrito, não métrica (*minha decisão*, a confirmar com o dono). A supervisora com só `record_own` não vê reportes. Enviar será `supervision.reports_send` (OOC-177). Rótulo nos três idiomas; `permission-catalog.test.ts` e `permission-matrix.test.ts` cobrem.

### API

- `GET /supervision/reports?month=YYYY-MM` — os docentes do mês com supervisão qualificada **ou** com reporte: nome, nº de supervisões qualificadas hoje, versão vigente (número, quando, quem), `stale`.
- `POST /supervision/reports/generate` `{ month }`.
- `POST /supervision/reports/:teacherId/:month/regenerate`.
- `GET /supervision/reports/:teacherId/:month/pdf`.
- Temas: `GET/POST/PATCH/DELETE /supervision/report-topics` (`supervision.configure`).

### Telas (backoffice, atrás de `backoffice.supervision`)

- Aba **Reportes** em `/backoffice/supervision`: seletor de mês (abre no anterior), botão *Generar reportes del mes* com quantos faltam, tabela por docente — nome, supervisões, estado (*Sin generar* · *Generado* com versão e data · *Desactualizado*), *Descargar*, *Rehacer* (com confirmação). Mês atual: o botão some, com o (?) dizendo por quê.
- Bloco **Temas del reporte** em *Configuración* da supervisão: lista ordenável, nome e palavras-chave (com o (?) explicando o `*`), criar, editar, retirar.
- (?) nos estados, no botão e nas palavras-chave (skill `screen-help`). Tudo nos três locales.

### O PDF

Layout próprio no código (`apps/api/src/documents/supervisionReport/`), HTML + CSS de página para o WeasyPrint, reproduzindo o desenho de `rpCrearReporte_`: cores do script (`navy #1E2B47`, `gold #C49A3F`, `cream #FFF3D6`, verde e laranja dos blocos), cabeçalho com logo, "REPORTE DE SUPERVISIÓN", nome e "Retroalimentación pedagógica · Noviembre 2026"; linha dourada; faixa MES / CLASES SUPERVISADAS / MÓDULO; saudação ("Hola, <primeiro nome>: …"); seções numeradas; cartão com faixa navy ("SUPERVISIÓN n", módulo · horário · Sesión n · data) e os blocos; fechamento "Gracias por tu dedicación…" / "Equipo de Supervisión · Only One Coin". Cartão não quebra no meio da página quando couber. Rodapé com contador de páginas. Textos fixos no `apps/api/src/documents/locales/es-PE.json`. Todo texto da supervisora passa por escape.

## O que fica para quem constrói

- **Logo**: o do modelo Google Doc do cliente não está no repo. Usar o logo oficial que a landing já serve, embutido como data URI na API; se não houver versão adequada para impressão, pedir ao cliente.
- **Fontes**: o script usa Montserrat e Plus Jakarta Sans. Usar as que a imagem da API já tem para os outros documentos, a menos que instalar essas duas seja simples e sem rede no render; registrar a escolha.
- Onde exatamente vivem a limpeza e o top no domínio, nomes de arquivos, e o número da migration (a próxima livre no `main` no dia).
- Texto exato dos (?) e da tela.

## Decisões a confirmar com o dono

- Só em espanhol (o ticket pedia três idiomas).
- `supervision.reports` sem o `analyst`.
- Gerar só mês anterior ao atual.
- Palavra-chave com `*` no lugar de regex.
