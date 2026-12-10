# Proposal

## Why

Hoje três decisões só aparecem no meio do lançamento no ActiveSoft: a turma (A ou B), o plano de pagamento e o contrato. A extensão para em cada uma e a secretaria precisa olhar e escolher na hora. O objetivo é dar autonomia e velocidade à secretaria. Por isso as três decisões ficam pré-selecionadas no card antes de ela abrir o ActiveSoft, e a extensão preenche tudo de uma vez.

O plano depende do Prime. O arquivo de planos de 2027 exportado do ActiveSoft (09/12/2026, 47 planos) e a explicação do David (09/12) mostram a regra:

- **segmento**: Infantil, Ens. Fundamental I e II ou Ens. Médio;
- **número de tardes de Prime por semana**: Prime 0 a 5. No Médio só existe Prime 2. "Prime 0 (Alunos Esp)" é só para alunos especiais do Fundamental;
- **12x ou 13x da negociação**:
  - **12x** é o plano normal;
  - **13x** é o plano "c/ Rematr Antec": 12 mensalidades menores mais as parcelas do plano "Rematr." cobradas à parte.

No ActiveSoft, todos os planos anuais têm 12 parcelas.

## What Changes

- **Negociação (comercial) define o Prime em dias.** A ficha de negociação passa a pedir os dias de Prime:
  - os obrigatórios da turma vêm marcados e não podem ser desmarcados;
  - o comercial marca os extras;
  - o Prime N é calculado pelo número de dias;
  - no Fundamental, "Aluno especial (sem Prime)" vale como Prime 0, quando a direção autorizar.

  A negociação continua livre para editar como hoje: cada edição depois de enviada cria uma nova versão.
- **Negociação define 12x ou 13x.** Quando a ficha trouxer os dois valores, o comercial marca qual foi escolhido. 13x leva ao plano "c/ Rematr Antec".
- **Ficha 1 mostra os dias da negociação aceita.** São os dias que a família aceitou junto com o valor, por isso a família não os muda na Ficha 1. Para mudar, a escola faz uma nova versão da negociação, livre até o contrato ser emitido.
- **Card, etapa Contrato: decisões pré-selecionadas.** Antes de abrir o ActiveSoft, a secretaria vê e confirma num só lugar:
  - a turma com A/B, vinda da Ficha 1 ou da negociação;
  - o plano exato do ActiveSoft, vindo do segmento, do Prime N e de 12x/13x;
  - o contrato, vindo da % de desconto: até 30%, o principal; acima de 30%, só o de descontos especiais.

  O sistema sugere tudo. Ela corrige o que precisar e clica em "Confirmar decisões". Depois de "Contrato emitido", as decisões ficam travadas.
- **Catálogo de planos.** Em Configurações → Integrações, a gestão importa o arquivo `.planopagamento` do ano, exportado do ActiveSoft. A escolha do plano usa esse catálogo, sem nomes fixos no código.
- **Extensão sem paradas.** Com as decisões confirmadas, a extensão:
  - escolhe a turma, a situação "Cursando (Ativo)" e o plano exato;
  - percorre os passos da Nova matrícula clicando em "Próximo" sozinha;
  - salva as janelas de desconto, vencimento e aglutinação;
  - na tela de contratos, deixa pronto o contrato certo.

  Ela só deixa para a secretaria dois cliques: "Confirmar" a matrícula e "Gerar contrato", que dispara o e-mail para as assinaturas. **BREAKING** para o requisito da change `lancamento-activesoft` que proíbe clicar em "Próximo".
- **Aviso de divergência.** Se a turma ou o Prime mudar depois de "Confirmar decisões" (nova versão da negociação, Ficha 1 com outra turma), o card pede nova confirmação e a extensão não segue sozinha.

## Capabilities

### New Capabilities
- `matricula/decisoes-activesoft`: dias de Prime e 12x/13x na negociação; turma, plano e contrato pré-selecionados e confirmados no card antes do lançamento; travamento depois do contrato emitido.
- `matricula/planos-activesoft`: catálogo de planos do ActiveSoft importado por ano e regra de escolha do plano (segmento, Prime N, 12x/13x, aluno especial).
- `matricula/activesoft-preenchimento-continuo`: a extensão preenche e avança os passos da Nova matrícula sem parar, deixando só "Confirmar" e "Gerar contrato" para a secretaria.

### Modified Capabilities
- Nenhuma em `openspec/specs/`. A capability `matricula/activesoft` ainda está na change `lancamento-activesoft`, não arquivada. Esta change depende dela e altera o requisito "nunca clica em Próximo" (ver a capability `matricula/activesoft-preenchimento-continuo`).

## Impact

- **Banco:**
  - migration aditiva com a tabela do catálogo de planos;
  - dias de Prime, opção escolhida (12x/13x) e "aluno especial" na negociação;
  - decisões confirmadas no processo: turma, plano, contrato, quem confirmou e quando.
- **apps/web:**
  - ficha de negociação (`negotiation.ts`, `NegotiationPanel`, PDF e página da família);
  - Ficha 1 (`form1.ts`, regra do Prime);
  - card na etapa Contrato (`ContractCheck`/`ProcessPanel`);
  - `toActiveSoft` (o plano passa a ser o nome exato);
  - Configurações → Integrações (importação).
- **Extensão** `extensions/activesoft`: passo da turma, passo do plano, avanço entre passos e janelas.
- **Guia da equipe:** as etapas Negociação e Contrato.
- **Dependência:** a change `lancamento-activesoft` (implementação pronta, não publicada).
