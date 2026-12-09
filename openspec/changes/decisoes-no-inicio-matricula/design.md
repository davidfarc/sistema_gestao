# Design

## Context

- **Abertura da matrícula** (Novos alunos → Matrículas → Nova matrícula, `NewEnrollmentForm` + `startEnrollment`):
  - já pede responsável, aluno, turma (lista `TURMAS`, com A/B no Infantil e no Junior 1 a 3) e ano letivo;
  - a turma vai para `enrollment_process.turma` e para a Ficha 1 como valor inicial.
- **Prime:**
  - a negociação (`enrollment_negotiation`) guarda `prime` ("Prime 1" a "Prime 5") e `prime_valor`;
  - a Ficha 1 pede `prime` e `prime_dias`, com os dias obrigatórios travados pela turma (`primeFixedDays`);
  - hoje nada liga os dias da Ficha 1 ao "Prime N" da negociação.
- **ActiveSoft:**
  - os planos de 2027 têm 12 parcelas; a variante "c/ Rematr Antec" numera as parcelas 03/14 a 14/14, porque as 2 primeiras vêm do plano "Rematr." (out–nov do ano anterior);
  - o nome do plano é a única chave visível na tela de Nova matrícula.
- **Extensão** (`extensions/activesoft`, change `lancamento-activesoft`): hoje para em cada passo e não clica em "Próximo".

## Goals / Non-Goals

**Goals:**
- zero decisão no meio do lançamento quando o card está coerente;
- plano escolhido por dados (catálogo importado), não por nomes no código;
- manter fora do alcance da extensão os dois cliques que comprometem a escola com a família: "Confirmar" a matrícula e "Gerar contrato".

**Non-Goals:**
- gerar o contrato ou confirmar a matrícula automaticamente;
- calcular valores da negociação a partir do catálogo (o comercial continua informando os valores);
- planos de oficina (continuam lançados à parte pela secretaria).

## Decisions

1. **Dias de Prime como dado do processo, não da Ficha 1.**
   - Novo campo em `enrollment_process`: `prime_dias text[]`.
   - Também `plano_activesoft text` (o nome exato resolvido) e `plano_motivo text` (por que não foi resolvido, quando for o caso).
   - Preenchido em `NewEnrollmentForm`, com a mesma regra `primeFixedDays`. Editável depois só no card.
   - A Ficha 1 lê esses dias, que a família vê travados.
   - *Alternativa descartada*: deixar a família escolher na Ficha 1 e a secretaria conferir depois. É justamente a parada que se quer eliminar.
2. **Prime N = quantidade de dias marcados.**
   - "Aluno especial (Prime 0)" na negociação zera os dias e só vale para o Fundamental.
   - O campo `prime` da negociação passa a ser derivado (travado) do card, para não divergir.
3. **Catálogo por importação do `.planopagamento`.**
   - Tabela `activesoft_payment_plan`, com:
     - ano, nome exato, ativo, parcelas, total, valor da parcela;
     - a classificação: tipo, segmento, prime, variante, especial.
   - Leitura em ISO-8859-1. O parser é uma função pura com testes, usando o arquivo de 2027 como fixture.
   - A importação substitui o ano inteiro, em transação.
   - *Alternativa descartada*: a extensão ler a lista na tela do ActiveSoft na hora. Ela não funciona antes do Contrato, e o card precisa mostrar o plano desde a abertura.
4. **Resolução do plano.**
   - Função pura `resolverPlano(catalogo, {segmento, primeN, antecipada, especial})`.
   - Exige exatamente um resultado ativo e devolve `{nome}` ou `{motivo}`.
   - Recalculada ao abrir, ao mudar dias ou turma no card e ao aceitar a negociação; o resultado é gravado no processo.
   - O pacote do ActiveSoft (`toActiveSoft`) passa a levar `plano.nome` e deixa de usar `parcelas` 12/13.
5. **Extensão em modo contínuo**, ligado só quando o pacote vem com `decisoes.ok = true`:
   - a cada passo, preenche e, se `naoPreenchidos` estiver vazio, clica em "Próximo" e espera a troca de passo;
   - nas janelas (desconto, vencimento, aglutinação), clica no "Salvar"/"Alterar" da própria janela só depois de conferir que os valores ficaram certos;
   - a trava de botões passa a ter uma lista explícita do que é permitido por passo. "Confirmar" e "Gerar contrato" continuam bloqueados sempre.
   - *Alternativa descartada*: um botão "lançar tudo" que também confirma. O risco de uma matrícula errada com cobrança gerada é alto, e a conferência final custa um clique.
6. **Divergência bloqueia o modo contínuo, não o card.** As divergências são turma ou Prime diferente entre card, negociação aceita e Ficha 1. O card mostra o aviso; a extensão preenche só o passo aberto.

## Risks / Trade-offs

- [O ActiveSoft muda a tela de um passo e o "Próximo" avança com campo errado] → A extensão só avança quando cada campo foi conferido depois de preenchido. Qualquer item em "Não preenchido" interrompe.
- [Nomes de planos com erro no ActiveSoft ("Prime 3 - 207")] → A classificação tolera o ano errado. O resumo da importação lista os nomes suspeitos para a gestão corrigir no ActiveSoft.
- [Plano "Prime 0 (Alunos Esp)" de 2027 com vencimentos em 2026 no arquivo exportado] → O resumo da importação avisa sobre planos do ano cujas parcelas vencem fora do ano. A correção é no ActiveSoft.
- [Comercial negocia Prime diferente dos dias do card] → O Prime da negociação vem travado do card. Para mudar, a secretaria muda no card e o sistema avisa que a negociação aceita precisa ser refeita.
- [Matrícula aberta antes da importação do catálogo do ano] → O card mostra "plano não definido: importe os planos de <ano>". O resto do processo segue.

## Migration Plan

- Migration aditiva `0091`:
  - tabela `activesoft_payment_plan`;
  - colunas `prime_dias`, `plano_activesoft` e `plano_motivo` em `enrollment_process`;
  - colunas `rematricula_antecipada` e `aluno_especial` em `enrollment_negotiation` (default false).
- Matrículas já abertas: `prime_dias` vazio. O card pede os dias na primeira abertura ou copia da Ficha 1 enviada, se houver. Nada é apagado.
- Rollback: as colunas ficam sem uso. A extensão sem `decisoes.ok` volta ao modo passo a passo atual.

## Open Questions

- O que é o "13x" da ficha de negociação no ActiveSoft? O arquivo de planos não tem plano de 13 parcelas; o mais provável é a 1ª parcela/matrícula cobrada à parte. Isso não muda a escolha do plano. Afeta só o texto do pacote e um possível lançamento avulso, a confirmar com o financeiro.
- A situação na turma deve ser sempre "Cursando (Ativo)" para aluno novo, ou "Pré-matrícula" até o contrato ser assinado? A suposição é "Cursando (Ativo)", como nos vídeos.
