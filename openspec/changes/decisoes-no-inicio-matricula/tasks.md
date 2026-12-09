# Tasks

## 1. Catálogo de planos do ActiveSoft

- [ ] 1.1 Parser puro do `.planopagamento` (ISO-8859-1, seções `TbPlanoPagamento*`) e classificação pelo nome (tipo, segmento, Prime, variante, especial, tolerando "Rematr Antecipada", "PR 2" e "207"). Verificar com testes usando o arquivo de 2027 como fixture: 47 planos, 26 anuais, 13 de rematrícula, 7 oficinas, "Prime 3 - 207" classificado certo, aviso de vencimentos em 2026 no "Prime 0 (Alunos Esp)".
- [ ] 1.2 Migration `0091` (aditiva e idempotente): tabela `activesoft_payment_plan`, colunas de decisão em `enrollment_process` e as duas marcações em `enrollment_negotiation`. Verificar rodando duas vezes no SQL Editor sem erro.
- [ ] 1.3 Importação em Configurações → Integrações (só gestão): envio do arquivo, troca do catálogo do ano em transação, resumo do que foi lido e dos nomes suspeitos. Verificar no preview importando o arquivo de 2027 e conferindo o resumo.
- [ ] 1.4 `resolverPlano` puro (exatamente um plano ativo, ou o motivo). Verificar com testes: Junior 6 com 2 dias → "Ens. Fundamental I e II - Prime 2 - 2027"; Infantil com 0 dias; Médio com 3 dias → motivo; antecipada; aluno especial; catálogo ausente.

## 2. Decisões na abertura e no card

- [ ] 2.1 Dias de Prime em Nova matrícula (obrigatórios travados por turma, extras marcáveis), gravados em `prime_dias`, com o plano resolvido mostrado na hora. Verificar no preview abrindo uma matrícula Junior 6 com um dia extra.
- [ ] 2.2 Card: seção "Decisões para o ActiveSoft" (turma, dias de Prime, Prime N, plano, contrato), editável pela equipe, recalculando o plano e avisando sobre divergência com a negociação aceita e a Ficha 1. Verificar no preview mudando os dias depois de uma negociação aceita.
- [ ] 2.3 Matrículas já abertas: sem `prime_dias`, copiar da Ficha 1 enviada ou pedir no card. Verificar no preview com um card antigo.

## 3. Negociação e Ficha 1

- [ ] 3.1 Negociação: marcações "Rematrícula antecipada" e "Aluno especial (Prime 0)" (só Fundamental); turma e Prime vindos do card, travados; PDF e página da família mostrando o mesmo. Verificar com testes do modelo da negociação e no preview.
- [ ] 3.2 Ficha 1: dias de Prime do processo, travados, com "para mudar, fale com a secretaria"; `applyPrimeRule` respeitando os dias do processo. Verificar com testes de `form1` e abrindo o link da família no preview.

## 4. Pacote e extensão

- [ ] 4.1 `toActiveSoft`: `plano.nome` exato, `decisoes.ok` e a lista de divergências; sai o `parcelas` 12/13. Verificar com os testes de `activesoft.test.ts` atualizados.
- [ ] 4.2 Extensão, passo 1: turma pelo nome do card (casando "Junior 2A / 14 vagas") e situação "Cursando (Ativo)"; passo 4: plano pelo nome exato. Verificar no ActiveSoft real com o aluno de teste inativo, sem confirmar.
- [ ] 4.3 Extensão em modo contínuo: avança com "Próximo" só sem pendências; salva as janelas de desconto, vencimento e aglutinação depois de conferir; para antes de "Confirmar" e de "Gerar contrato"; sem `decisoes.ok`, volta ao passo a passo. Verificar no ActiveSoft real com o aluno de teste inativo até o passo 7, sem confirmar, e cancelar o assistente no fim.

## 5. Guia e notas

- [ ] 5.1 Guia da equipe: abertura da matrícula com os dias de Prime, marcações da negociação, importação anual dos planos e o lançamento contínuo com as duas conferências finais. Verificar relendo o guia no Claude Docs.
- [ ] 5.2 Registrar no `SPEC-FASE2.md` e avisar a gestão sobre os nomes suspeitos dos planos de 2027 ("Prime 3 - 207" e vencimentos de 2026 no "Prime 0 (Alunos Esp)"). Verificar a nota no arquivo.

## Workflow follow-up

- Depende da change `lancamento-activesoft` (implementada, não publicada).
- Publicar só depois de "pode publicar"; arquivar as duas changes depois.
