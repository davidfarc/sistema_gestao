# Design

## Context

- **Negociação** (`enrollment_negotiation`, `NegotiationPanel`):
  - hoje guarda `prime` ("Prime 1" a "Prime 5") e `prime_valor`, mais `valor_12x` e `valor_13x`;
  - editar depois de enviada cria nova versão; a família aceita uma versão.
- **Ficha 1** (`form1.ts`): pede `prime` e `prime_dias`, com os dias obrigatórios travados pela turma (`primeFixedDays`). Hoje nada liga esses dias ao Prime da negociação.
- **Abertura da matrícula** (`NewEnrollmentForm`/`startEnrollment`): já pede turma (lista `TURMAS`, com A/B) e ano letivo.
- **ActiveSoft:**
  - os planos anuais de 2027 têm 12 parcelas;
  - o "13x" da negociação é o plano "c/ Rematr Antec": 12 mensalidades menores (parcelas 03/14 a 14/14) mais 2 parcelas do plano "Rematr." em out–nov do ano anterior;
  - o nome do plano é a única chave visível na tela de Nova matrícula.
- **Extensão** (`extensions/activesoft`, change `lancamento-activesoft`): hoje para em cada passo e não clica em "Próximo".

## Goals / Non-Goals

**Goals:**
- zero decisão no meio do lançamento depois de a secretaria confirmar as decisões no card;
- Prime decidido uma vez, na negociação, e repetido igual na Ficha 1, no card e no ActiveSoft;
- plano escolhido por dados (catálogo importado), não por nomes no código;
- manter fora do alcance da extensão os dois cliques que comprometem a escola com a família.

**Non-Goals:**
- gerar o contrato ou confirmar a matrícula automaticamente;
- calcular os valores da negociação a partir do catálogo (o comercial continua informando);
- lançar o plano "Rematr." (2 parcelas) e as oficinas (continuam à parte com a secretaria).

## Decisions

1. **Dias de Prime vivem na negociação.**
   - Novos campos em `enrollment_negotiation`: `prime_dias text[]`, `aluno_especial boolean`, `opcao_parcelas text` ("12x" ou "13x").
   - `prime` passa a ser derivado: "Prime N" pelo número de dias. O texto atual continua no PDF.
   - A regra dos dias obrigatórios sai de `form1.ts` para um módulo comum, usado pela negociação e pela Ficha 1.
   - *Alternativa descartada*: decidir os dias na abertura da matrícula. O David explicou que o Prime é parte do valor negociado e deve ficar livre na negociação.
2. **Ficha 1 lê os dias da negociação aceita**, travados. Sem negociação aceita, mantém a regra atual. Mudar os dias = nova versão da negociação. Não é preciso nenhum caminho novo.
3. **Catálogo por importação do `.planopagamento`.**
   - Tabela `activesoft_payment_plan`, com:
     - ano, nome exato, ativo, parcelas, total, valor da parcela;
     - a classificação: tipo, segmento, prime, variante, especial.
   - Leitura em ISO-8859-1. O parser é uma função pura com testes, usando o arquivo de 2027 como fixture.
   - A importação substitui o ano inteiro, em transação.
   - *Alternativa descartada*: a extensão ler a lista na tela do ActiveSoft na hora. O card precisa mostrar o plano antes do lançamento.
4. **Resolução do plano.**
   - Função pura `resolverPlano(catalogo, {segmento, primeN, opcao, especial})`.
   - 12x → variante normal; 13x → "c/ Rematr Antec".
   - Exige exatamente um resultado ativo e devolve `{nome}` ou `{motivo}`.
5. **"Confirmar decisões" no card (etapa Contrato).**
   - Novos campos em `enrollment_process`: `decisoes jsonb` (turma, plano, contrato, prime, opção, versão da negociação), `decisoes_por`, `decisoes_em`.
   - O card compara o que foi confirmado com o estado atual (Ficha 1, negociação aceita) e mostra as diferenças. Diferença = precisa confirmar de novo.
   - Com o card em "Contrato emitido" ou adiante, o botão some e as decisões ficam só leitura.
6. **Primeiro dia letivo por ano.** Configurado em Configurações → Integrações, junto da importação dos planos (2027: 20/01/2027, como na gravação oficial de 09/12). Vai no pacote como `primeiraPresenca`.
7. **Pacote do ActiveSoft.** `toActiveSoft` passa a levar `decisoes.ok` (confirmadas e sem diferença), `plano.nome` e o contrato confirmado. Sai o `parcelas` 12/13.
8. **Extensão em modo contínuo**, ligado só com `decisoes.ok = true`:
   - a cada passo, preenche e, se `naoPreenchidos` estiver vazio, clica em "Próximo" e espera a troca de passo;
   - nas janelas (desconto, vencimento, aglutinação), clica no "Salvar"/"Alterar" da própria janela só depois de conferir os valores;
   - a trava de botões ganha uma lista explícita do que é permitido por passo. "Confirmar" e "Gerar contrato" continuam bloqueados sempre.
   - a situação na turma é sempre "Cursando (Ativo)" para aluno novo (confirmado pelo David em 09/12/2026).
   - *Alternativa descartada*: um botão "lançar tudo" que também confirma. O risco de uma matrícula errada com cobrança gerada é alto, e a conferência final custa um clique.

## Risks / Trade-offs

- [O ActiveSoft muda a tela de um passo e o "Próximo" avança com campo errado] → A extensão só avança quando cada campo foi conferido depois de preenchido. Qualquer item em "Não preenchido" interrompe.
- [Nomes de planos com erro no ActiveSoft ("Prime 3 - 207")] → A classificação tolera o ano errado. O resumo da importação lista os nomes suspeitos para a gestão corrigir no ActiveSoft.
- [Planos de 2027 "Prime 0 (Alunos Esp)" com vencimentos em 2026 no arquivo exportado] → O resumo da importação avisa sobre planos do ano cujas parcelas vencem fora do ano. A correção é no ActiveSoft.
- [Negociações antigas sem dias de Prime] → O card usa os dias da Ficha 1, se houver, ou pede que o comercial atualize a negociação. Nada é apagado.
- [Matrícula aberta antes da importação do catálogo do ano] → O card mostra "importe os planos de <ano>", e a secretaria pode escolher o plano à mão na lista quando o catálogo existir.

## Migration Plan

- Migration aditiva `0091`:
  - tabela `activesoft_payment_plan`;
  - `prime_dias`, `aluno_especial` e `opcao_parcelas` em `enrollment_negotiation`;
  - `decisoes`, `decisoes_por` e `decisoes_em` em `enrollment_process`.
- Rollback: as colunas ficam sem uso. A extensão sem `decisoes.ok` volta ao modo passo a passo atual.
