# Spec Delta

## Purpose

Manter no sistema o catálogo dos planos de pagamento do ActiveSoft de cada ano letivo e a regra que escolhe o plano exato de cada matrícula. Assim nenhum nome de plano fica fixo no código.

## ADDED Requirements

### Requirement: Importar o catálogo do ano
A gestão MUST conseguir importar o arquivo `.planopagamento` exportado do ActiveSoft (texto em ISO-8859-1, com seções `TbPlanoPagamento`, `TbPlanoPagamentoParcela` e `TbPlanoPagamentoParcelaLancamento`). O sistema MUST guardar, por ano letivo: nome exato, ativo, quantidade de parcelas, valor total e valor da parcela. A importação MUST substituir o catálogo daquele ano e MUST mostrar um resumo do que foi lido e do que não foi reconhecido.

#### Scenario: Arquivo de 2027
- **WHEN** a gestão importa o arquivo de planos de 2027
- **THEN** o catálogo de 2027 passa a ter os 47 planos, e o resumo lista 26 anuais, 13 de rematrícula, 7 de oficina, "Sem Cobrança" e outros não reconhecidos, se houver

#### Scenario: Arquivo de outro sistema
- **WHEN** o arquivo não tem a seção `TbPlanoPagamento`
- **THEN** nada é alterado e aparece "arquivo não reconhecido"

### Requirement: Classificar os planos pelo nome
Cada plano importado MUST ser classificado pelo nome em tipo (anual, rematrícula, oficina ou outro), segmento (Infantil, Fundamental ou Médio), Prime N (0 a 5), variante (normal, que corresponde ao 12x da negociação, ou "c/ Rematr Antec", que corresponde ao 13x) e aluno especial (sim ou não). Plano que não se encaixa MUST ficar como "outro" e nunca ser escolhido automaticamente.

#### Scenario: Plano de oficina
- **WHEN** o nome é "Oficina Ballet"
- **THEN** ele é classificado como oficina e nunca é escolhido como plano anual

### Requirement: Tolerar variações nos nomes
A classificação MUST tolerar as variações que existem nos nomes do ActiveSoft: "Rematr Antec" ou "Rematr Antecipada", "PR 2" ou "Prime 2", e "207" no lugar de "2027".

#### Scenario: Nome com erro de digitação
- **WHEN** o nome é "Ens. Fundamental I e II - Prime 3 - 207 c/ Rematr Antec"
- **THEN** ele é classificado como anual, Fundamental, Prime 3, rematrícula antecipada

### Requirement: Escolher o plano da matrícula
O plano anual da matrícula MUST ser o único plano ativo do ano que bate com o segmento da turma, o Prime N, a escolha 12x/13x da negociação e a marcação de aluno especial. Zero ou mais de um plano: o card MUST mostrar "plano não definido", com o motivo. Plano de rematrícula (2 parcelas) e oficinas MUST NOT ser escolhidos por essa regra.

#### Scenario: Médio com três dias
- **WHEN** a turma é Junior 10 e os dias de Prime são três
- **THEN** o card mostra "plano não definido: no Médio só existe Prime 2 em 2027"

#### Scenario: 13x no Infantil
- **WHEN** a turma é Little Kids B, Prime 0 e a negociação aceita tem 13x
- **THEN** o plano escolhido é "Infantil - Prime 0 - 2027 c/ Rematr Antec"

#### Scenario: Catálogo do ano ausente
- **WHEN** a matrícula é para 2028 e o catálogo de 2028 não foi importado
- **THEN** o card mostra "importe os planos de 2028 em Configurações → Integrações"
