# Nota por exame com cálculo automático (OOC-181) — design

Data: 03/12/2026 · Ticket: [OOC-181](https://nr-hub.fly.dev/w/software-house/issues/OOC-181) · Fase: Módulo de Supervisión

Constrói sobre as notas (OOC-38), a correção da supervisão (OOC-102), o registro de notas (OOC-180) e a progressão (OOC-156). Decisões com o Miguel de 03/12/2026, sobre as propostas do ticket — **a confirmar com o cliente**.

## Por quê

Nos cursos de inglês (Kids e Adultos) a nota do módulo não é um número só: é a soma de exames, cada um convertido de uma pontuação (do Forms, sobre 7, 20, 80 ou 100) para pontos, e a regra de DA depende de quais exames o aluno não rendeu. Hoje o docente faz a conta numa planilha e digita o resultado; um erro de faixa vira nota errada sem rastro.

## Objetivos

- O curso escolhe um **esquema de avaliação** (Adultos, Kids…) e se é **intensivo**.
- No curso com esquema, o docente lança a **pontuação de cada exame** (ou *No rindió*), e a plataforma calcula P, a nota final, o 0 e o DA — na tela antes de salvar, e de novo na API, que é quem grava.
- A supervisão corrige **por exame**, com motivo, e a nota final é recalculada.
- Os exames, as faixas e os máximos são **dado** (`assessment_schemes`), nunca código.

## Não objetivos

- Exame de rezagados (Atención al Alumno, procedimento ainda não desenhado).
- Editar esquemas pela tela: os dois do ticket entram por migration; esquema novo é migration nova (append-only, como os formulários de supervisão).
- Exame de classificação.

## Decisões

1. **Intensivo é marca do curso** (proposta (a) do ticket): `courses.intensive`, editado por quem edita as opções do curso. Se o cliente disser que um mesmo curso tem turmas regulares e intensivas, a marca desce para a turma — a nota guarda o valor congelado, então a mudança não reescreve nota nenhuma.
2. **"Não fez nenhum exame = 0" vence "faltou a um exame final = DA"** (proposta do ticket).
3. **O 14 do quiz do Kids é do esquema**, não `passing_grade`: é uma faixa (0–13 → 0, 14–20 → 1) como as outras.
4. **A nota final continua sendo a linha de `grades`.** Os exames são dado ao lado dela: `grades.exam_scores` (o que o docente digitou, por chave do exame) com o esquema e o intensivo **congelados** (`assessment_scheme_id`, `assessment_intensive`), e cada linha de `grade_corrections` com os próprios `exam_scores`. A nota calculada vai para `score`/`did_not_sit` como sempre — por isso e-mail, portal, registro de notas, acta, progressão, certificado, relatórios e métricas não mudam: já leem a nota final de `current_grades`. Nas métricas e na acta, 0 é desaprovado e DA é DA, como hoje.
5. **A forma da nota segue a nota.** Nota lançada com exames se muda e se corrige por exames, com o esquema congelado dela; nota lançada sem exames (antes do esquema, ou em curso sem esquema) continua com a nota final só. Lançar segue o curso de hoje: com esquema, só por exames (422 `teaching.grade_exams_required`); sem, só a nota final (422 `teaching.grade_exams_not_expected`).
6. **Esquema e intensivo se fixam na primeira nota por exames.** Trocar qualquer um dos dois num curso que já tem nota lançada por exames é recusado (422 `catalog.course_assessment_locked`). Pôr um esquema num curso que só tem notas antigas é permitido: elas ficam como estão (proposta do ticket).
7. **Toda pontuação é inteira**, de 0 ao máximo do exame; decimal ou fora da faixa é 422 `teaching.grade_exam_out_of_range`. O lançamento traz **todos** os exames do esquema, cada um com pontuação ou *No rindió* (422 `teaching.grade_exams_mismatch`). Com esquema a nota final é soma de inteiros e sai inteira; sem esquema, decimais como na OOC-38.

## Regra do cálculo (`computeExamGrade`, domínio, pura)

Para cada exame: pontos = a pontuação, quando o exame é de nota direta; ou os pontos da faixa onde a pontuação cai. *No rindió* vale 0 ponto.

- Nenhum exame rendido → **0** (regular e intensivo).
- Intensivo → soma dos pontos (*No rindió* = 0). Nunca DA.
- Regular → **DA** se faltou a algum exame final (FWE ou FOE) ou a 2 ou mais exames regulares (seção P); senão, soma (o único regular faltante vale 0).

P = soma dos regulares. O resultado diz o motivo — `none_sat`, `did_not_sit` (com quantos finais e regulares faltaram) ou `computed` (com quantos faltaram) —, e a ficha o mostra nos três idiomas.

## Dados (`0095`)

- `assessment_schemes`: `key` única, `name` (dado, como o nome do curso), `exams` jsonb (`key`, `label`, `section` `regular|final`, `maxInput`, `bands` `[{from,to,points}]` ou nulo para nota direta), `created_at`. **Append-only** (REVOKE + trigger). Semeia `adults` e `kids` com as tabelas do ticket.
- `courses.assessment_scheme_id` (nulo = sem esquema) e `courses.intensive` (padrão falso).
- `grades.assessment_scheme_id`, `grades.assessment_intensive`, `grades.exam_scores` — os três nulos ou os três preenchidos (CHECK); `exam_scores` só com `did_not_sit`/`score` inteiro.
- `grade_corrections.exam_scores` (nulo na correção de nota sem exames).
- `current_grades` ganha, no fim, `exam_scores` (o da última mudança), `assessment_scheme_id` e `assessment_intensive`.

## API

- `GET /assessment-schemes` (`catalog.view`): a lista para o formulário do curso.
- Curso: `assessmentSchemeId` e `intensive` no create, no update das opções (`catalog.course_options`), no duplicar (vêm do original) e nas leituras do catálogo.
- `POST …/grades` (docente e supervisão): cada entrada traz `grade` **ou** `exams` (`{<chave>: <inteiro> | "not_sat"}`). `PUT /teaching/…/grades/:enrollmentId` e a correção idem.
- Leituras de nota (`/teaching/…/grades`, `/catalog/class-groups/:id/grades`): cada nota com `exams` (`{schemeId, intensive, scores}` ou nulo), cada passo do histórico com os seus `exams`, e a resposta com `assessment` — o esquema e o intensivo do curso hoje (nulo = sem esquema), para a tela montar a ficha.
- Reenvio (fila do aparelho): igual quando a nota final **e** os exames são iguais ao lançado; diferente é 409, como hoje.

## Telas (PR seguinte)

- Curso: *Esquema de evaluación* (lista; *Sin esquema — nota final*) e *Grupo intensivo*, com o (?) explicando; travados com o aviso quando já há nota por exames.
- Ficha do docente e bloco *Notas* da turma: uma coluna por exame, *No rindió* por exame, P e a nota final calculados ao vivo, o motivo do resultado; *Cambiar* e *Corregir* abrem os exames.
- Portal do aluno, e-mails e relatórios: sem mudança — leem a nota final.

## Testes

- Domínio: cada linha das duas tabelas de casos (regular e intensivo), para Kids e Adultos; cada faixa nas bordas; pontuação decimal, negativa, acima do máximo e chave faltando ou sobrando.
- Integração: lançar, reenviar, mudar e corrigir por exames no Postgres; esquema travado com nota por exames; a view devolvendo os exames da última mudança.
