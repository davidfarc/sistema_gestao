# Tasks

## 1. Catálogo de planos do ActiveSoft

- [x] 1.1 Parser puro do `.planopagamento` (ISO-8859-1, seções `TbPlanoPagamento*`) e classificação pelo nome (tipo, segmento, Prime, variante, especial, tolerando "Rematr Antecipada", "PR 2" e "207"). Verificar com testes usando o arquivo de 2027 como fixture: 47 planos, 26 anuais, 13 de rematrícula, 7 oficinas, "Prime 3 - 207" classificado certo, aviso de vencimentos em 2026 no "Prime 0 (Alunos Esp)".
- [ ] 1.2 Migration `0091` (aditiva e idempotente): tabela `activesoft_payment_plan`, campos novos da negociação e das decisões do processo. Verificar rodando duas vezes no SQL Editor sem erro. _(Código pronto em 09/12; falta a verificação indicada.)_
- [ ] 1.3 Importação em Configurações → Integrações (só gestão): envio do arquivo, troca do catálogo do ano em transação, resumo do que foi lido e dos nomes suspeitos. Verificar no preview importando o arquivo de 2027 e conferindo o resumo. _(Código pronto em 09/12; falta a verificação indicada.)_
- [x] 1.4 `resolverPlano` puro (exatamente um plano ativo, ou o motivo; 12x → normal, 13x → "c/ Rematr Antec"). Verificar com testes: Junior 6 com 2 dias e 12x → "Ens. Fundamental I e II - Prime 2 - 2027"; 13x; Infantil Prime 0; Médio com 3 dias → motivo; aluno especial; catálogo ausente.
- [ ] 1.5 Primeiro dia letivo do ano em Configurações → Integrações (só gestão). Verificar no preview gravando 20/01/2027 e vendo a data no pacote do aluno. _(Código pronto em 09/12; falta a verificação indicada.)_

## 2. Negociação e Ficha 1

- [x] 2.1 Regra dos dias obrigatórios de Prime num módulo comum (saindo de `form1.ts`). Verificar com os testes de `form1` passando sem mudança de comportamento.
- [ ] 2.2 Negociação: dias de Prime (obrigatórios travados, extras marcáveis), Prime N calculado, "Aluno especial (sem Prime)" só no Fundamental, escolha 12x/13x quando houver os dois valores; PDF e página da família mostrando os dias. Verificar com testes do modelo da negociação e no preview criando uma negociação Junior 6. _(Código pronto em 09/12; falta a verificação indicada.)_
- [ ] 2.3 Ficha 1: dias de Prime da negociação aceita, travados, com "para mudar os dias, fale com a escola"; sem negociação aceita, regra atual. Verificar com testes de `form1` e abrindo o link da família no preview. _(Código pronto em 09/12; falta a verificação indicada.)_

## 3. Decisões no card

- [ ] 3.1 Etapa Contrato: turma, plano e contrato sugeridos; correção de turma e plano (lista do catálogo do ano); botão "Confirmar decisões" gravando quem e quando. Verificar no preview com uma matrícula de teste. _(Código pronto em 09/12; falta a verificação indicada.)_
- [ ] 3.2 Diferenças depois da confirmação (nova versão da negociação, outra turma na Ficha 1) pedindo nova confirmação; travamento a partir de "Contrato emitido". Verificar com teste da função de comparação e no preview enviando nova versão da negociação. _(Código pronto em 09/12; falta a verificação indicada.)_

## 4. Pacote e extensão

- [x] 4.1 `toActiveSoft`: `decisoes.ok`, `plano.nome` exato e contrato confirmado; sai o `parcelas` 12/13. Verificar com os testes de `activesoft.test.ts` atualizados.
- [ ] 4.2 Extensão, passo 1: turma pelo nome do card (casando "Junior 2A / 14 vagas") e situação "Cursando (Ativo)"; passo 4: plano pelo nome exato. Verificar no ActiveSoft real com o aluno de teste inativo, sem confirmar. _(Código pronto em 09/12; falta a verificação indicada.)_
- [ ] 4.3 Extensão em modo contínuo: avança com "Próximo" só sem pendências; salva as janelas de desconto, vencimento e aglutinação depois de conferir; para antes de "Confirmar" e de "Gerar contrato"; sem `decisoes.ok`, volta ao passo a passo. Verificar no ActiveSoft real com o aluno de teste inativo até o passo 7, sem confirmar, e cancelar o assistente no fim. _(Código pronto em 09/12; falta a verificação indicada.)_
- [ ] 4.4 Extensão, passo 2: "Data da primeira presença" com o primeiro dia letivo do ano; sem a data configurada, para e avisa. Verificar no ActiveSoft real com o aluno de teste inativo, sem confirmar. _(Código pronto em 09/12; falta a verificação indicada.)_

## 5. Guia e notas

- [ ] 5.1 Guia da equipe: dias de Prime e 12x/13x na negociação, "Confirmar decisões" na etapa Contrato, importação anual dos planos e lançamento contínuo com as duas conferências finais. Verificar relendo o guia no Claude Docs.
- [ ] 5.2 Registrar no `SPEC-FASE2.md` e avisar a gestão sobre os nomes suspeitos dos planos de 2027 ("Prime 3 - 207" e vencimentos de 2026 no "Prime 0 (Alunos Esp)"). Verificar a nota no arquivo.

## Workflow follow-up

- Depende da change `lancamento-activesoft` (implementada, não publicada).
- Publicar só depois de "pode publicar"; arquivar as duas changes depois.
