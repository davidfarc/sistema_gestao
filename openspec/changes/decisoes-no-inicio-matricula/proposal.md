# Proposal

## Why

Hoje três decisões só aparecem no meio do lançamento no ActiveSoft: a turma (A ou B), o plano de pagamento e o contrato. A extensão para em cada uma e a secretaria precisa olhar e escolher na hora. O objetivo é que ela tenha autonomia e velocidade. Por isso as decisões passam para a abertura do card, e a extensão preenche tudo de uma vez.

O plano depende dos dias de Prime. O arquivo de planos de 2027 exportado do ActiveSoft (09/12/2026, 47 planos) mostra a regra:

- **segmento**: Infantil, Ens. Fundamental I e II ou Ens. Médio;
- **número de tardes de Prime por semana**: Prime 0 a 5 (no Médio, só Prime 2);
- **variante**: normal ou "c/ Rematr Antec". Na rematrícula antecipada, 2 parcelas são pagas em out–nov do ano anterior pelo plano "Rematr." e as 12 mensalidades ficam menores. "Prime 0 (Alunos Esp)" é só para alunos especiais do Fundamental.

Todos os planos anuais têm 12 parcelas, com vencimento no dia 2.

## What Changes

- **Decisões na abertura do card (secretaria).** Ao abrir a matrícula, a secretaria informa:
  - a turma exata, com A/B;
  - os dias de Prime. Os dias obrigatórios da turma vêm marcados; ela marca os extras.

  O sistema calcula o Prime N (número de tardes) e mostra o plano do ActiveSoft que vai ser usado.
- **Negociação (comercial).** A ficha de negociação passa a ter duas marcações, usadas só quando a direção autoriza:
  - "Rematrícula antecipada";
  - "Aluno especial (Prime 0)".

  Turma e Prime vêm do card e ficam travados na negociação. O contrato continua saindo da % de desconto: até 30%, o principal; acima de 30%, só o de descontos especiais.
- **Ficha 1.** Os dias de Prime aparecem já marcados e travados, com a orientação "para mudar, fale com a secretaria". A família não escolhe mais os dias.
- **Catálogo de planos.** Em Configurações → Integrações, a gestão importa o arquivo `.planopagamento` do ano, exportado do ActiveSoft. O sistema guarda o nome exato de cada plano, o segmento, o Prime, a variante, as parcelas e os valores. A escolha do plano usa esse catálogo, sem nomes fixos no código.
- **Extensão sem paradas.** Com as decisões fechadas, a extensão escolhe a turma (com A/B), a situação "Cursando (Ativo)" e o plano exato. Ela percorre os passos da Nova matrícula clicando em "Próximo" sozinha. Para só em dois pontos: antes de "Confirmar" a matrícula, e antes de "Gerar contrato", que dispara o e-mail para as assinaturas. **BREAKING** para o requisito da change `lancamento-activesoft` que proíbe clicar em "Próximo".
- **Aviso de divergência.** Se a negociação aceita ou a Ficha 1 trouxer Prime ou turma diferente do card, o card mostra o aviso e a extensão não segue sozinha.

## Capabilities

### New Capabilities
- `matricula/decisoes-iniciais`: turma com A/B, dias de Prime, plano e contrato decididos na abertura do card e usados pela negociação, pela Ficha 1 e pelo ActiveSoft.
- `matricula/planos-activesoft`: catálogo de planos do ActiveSoft importado por ano, e regra de escolha do plano (segmento, Prime N e variante).
- `matricula/activesoft-preenchimento-continuo`: a extensão preenche e avança os passos da Nova matrícula sem parar, com os dois pontos de parada fixos.

### Modified Capabilities
- Nenhuma em `openspec/specs/`. A capability `matricula/activesoft` ainda está na change `lancamento-activesoft`, não arquivada. Esta change depende dela e altera o requisito "nunca clica em Próximo" (ver a capability `matricula/activesoft-preenchimento-continuo`).

## Impact

- **Banco:**
  - migration aditiva com a tabela do catálogo de planos;
  - campos de decisão no processo de matrícula: turma, dias de Prime, plano escolhido;
  - as duas marcações na negociação.
- **apps/web:**
  - abertura do card e card (Novos alunos → Matrículas, `ProcessPanel`);
  - ficha de negociação (`negotiation.ts` e formulário);
  - Ficha 1 (`form1.ts`, regra do Prime);
  - `toActiveSoft` (o plano passa a ser um nome exato; sai a ideia de "13x");
  - Configurações → Integrações (importação).
- **Extensão** `extensions/activesoft`: passo da turma, passo do plano e avanço entre passos.
- **Guia da equipe:** a etapa de abertura e a etapa Contrato.
- **Dependência:** a change `lancamento-activesoft` (implementação pronta, não publicada).
