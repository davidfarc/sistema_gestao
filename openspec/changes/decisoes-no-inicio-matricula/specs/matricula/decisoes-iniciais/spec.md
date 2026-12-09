# Spec Delta

## Purpose

Fechar logo na abertura da matrícula as decisões que o lançamento no ActiveSoft precisa: turma com A/B, dias de Prime, plano e contrato. Assim nenhuma etapa posterior precisa parar para decidir.

## ADDED Requirements

### Requirement: Decisões na abertura do card
Ao abrir uma matrícula, o sistema MUST pedir à equipe a turma exata (com A/B quando a turma tiver divisão) e os dias de Prime. Os dias obrigatórios da turma MUST vir marcados e travados: Junior 1 a 4, terça; Junior 5 a 8, quinta; Junior 9 a 12, segunda e quarta; Educação Infantil, nenhum. A equipe MAY marcar dias extras. O card MUST mostrar o Prime N (número de dias marcados) e o plano do ActiveSoft escolhido pela regra de planos.

#### Scenario: Junior 6 com um dia extra
- **WHEN** a secretaria abre a matrícula na turma Junior 6 e marca também a segunda
- **THEN** quinta (obrigatória) e segunda ficam marcadas, o card mostra "Prime 2" e o plano "Ens. Fundamental I e II - Prime 2 - 2027"

#### Scenario: Turma com A/B
- **WHEN** a turma escolhida é do Junior 2
- **THEN** a secretaria só consegue escolher "Junior 2A" ou "Junior 2B", não "Junior 2"

### Requirement: Decisões travadas depois
Turma e dias de Prime MUST valer para a negociação, a Ficha 1 e o pacote do ActiveSoft. A negociação e a Ficha 1 MUST mostrar esses valores travados. Só a equipe MAY alterá-los, pelo card. Ao alterar, o plano MUST ser recalculado e o card MUST avisar se já houver uma negociação aceita com outro Prime.

#### Scenario: Família quer mudar os dias
- **WHEN** a família abre a Ficha 1
- **THEN** os dias de Prime aparecem marcados e travados, com a orientação "para mudar, fale com a secretaria"

#### Scenario: Mudança depois da negociação aceita
- **GIVEN** uma negociação aceita com "Prime 2"
- **WHEN** a secretaria muda os dias de Prime no card para três
- **THEN** o card avisa que a negociação aceita está com outro Prime e que é preciso refazê-la

### Requirement: Variantes do plano na negociação
A ficha de negociação MUST ter as marcações "Rematrícula antecipada" e "Aluno especial (Prime 0)", desmarcadas por padrão. "Aluno especial (Prime 0)" MUST só valer para o Fundamental e MUST zerar os dias de Prime da matrícula.

#### Scenario: Negociação sem marcações
- **WHEN** a negociação é aceita sem nenhuma das duas marcações
- **THEN** o plano usado é o normal do segmento e do Prime N

#### Scenario: Rematrícula antecipada autorizada
- **WHEN** a negociação aceita tem "Rematrícula antecipada" marcada
- **THEN** o plano usado é o "c/ Rematr Antec" do mesmo segmento e Prime N

### Requirement: Contrato definido pelo desconto
O contrato MUST ser definido pela % de desconto da negociação aceita: até 30% (ou sem desconto), o contrato principal; acima de 30%, só o de descontos especiais, sem o principal. O card MUST mostrar o contrato definido assim que a negociação for aceita.

#### Scenario: 40% de desconto
- **WHEN** a negociação aceita tem 40% de desconto
- **THEN** o card mostra "Só o contrato de descontos especiais"

### Requirement: Nada pendente antes do Contrato
Quando o card chega à etapa Contrato, o sistema MUST mostrar se turma, plano e contrato estão definidos e se há divergência entre card, negociação e Ficha 1. Com alguma pendência ou divergência, o card MUST dizer qual é, e a extensão MUST NOT avançar sozinha.

#### Scenario: Tudo definido
- **WHEN** turma, dias de Prime e negociação aceita estão coerentes
- **THEN** a caixa de conferência mostra "Turma, plano e contrato definidos" e a extensão pode seguir sem paradas
