# Enquete do aluno sobre o docente (OOC-165) — desenho curto

*05/12/2026 — construído sobre o ticket e o Google Forms do cliente; decisões com o Miguel, a confirmar com o cliente.*

## Por quê

A coordenação de supervisão hoje manda um Google Forms aos alunos no fim de cada módulo e junta as respostas à mão. A plataforma já sabe quem está em qual sub-turma, com qual docente e quando o módulo termina — então a enquete pode abrir sozinha, para as pessoas certas, e os números chegam ao painel de métricas sem planilha.

## Objetivos

- O aluno (ou o apoderado, no perfil do filho menor) avalia o docente da sub-turma no portal, uma vez por módulo.
- A enquete abre e fecha sozinha, em torno do fim do módulo, com aviso por e-mail, sino e cartão na home.
- A coordenação vê os números do mês no painel de métricas.

## Não-objetivos

- Mostrar os comentários (OOC-171).
- Entrar na pirâmide de risco (OOC-214).
- Mostrar qualquer coisa ao docente.
- As duas perguntas do Forms que não são sobre o docente (facilidade do Classroom/Meet, canal de atenção).

## Anti-objetivos

- A equipe conseguir saber quem respondeu o quê. A resposta não guarda a conta, e a tela só mostra agregados.
- Número de regra no código: dias e horas são `platform_settings`.

## Abordagens consideradas

1. **Janela calculada na leitura (escolhida).** A janela é `(matrícula, sub-turma, fim do módulo)`; aberta = agora entre `opensAt` e `closesAt`, calculados das configurações. Nada é gravado na abertura; a rotina de hora em hora só enfileira o e-mail, com dedupe. Mudar dias e horas vale na hora.
2. **Tabela de janelas criada por rotina.** Uma linha por janela aberta, com estado. Mais estado para manter em sincronia com mudanças de data e de configuração, sem ganho para a tela.
3. **Link do Forms por sub-turma.** Não junta os números, que é o pedido.

## O que ficou decidido

- Onze afirmações de 1 a 5 em cinco grupos (A–E), da versão 2027, como dado versionado (`student_survey_forms`), e um comentário opcional de até 2000 caracteres.
- Abertura às 9:00 de Lima, `student_survey_days_before_end` dias antes de `module_ends_on` (padrão 4), aberta por `student_survey_open_hours` horas (padrão 48). Desligada por padrão (`student_survey_enabled`).
- Uma resposta por janela, sem correção; as três tabelas append-only.
- `respondent` = `student` ou `guardian`, nunca a conta.
- Métricas por mês do fim do módulo: respostas, média, parte de 4 e 5, itens mais baixos (geral e por docente). Média em inteiro (`scoreSum`/`scoreCount`).

## Deixado ao construtor (e feito)

- O e-mail sai pelo outbox, um por destinatário e janela (dedupe).
- Sem flag de tela: o interruptor da configuração é o portão do portal, do e-mail e do sino.

## A confirmar com o cliente

As perguntas de fora, o apoderado respondendo pelo filho, a abertura às 9:00, o padrão desligado, o mês contado pelo fim do módulo e a anonimidade.
