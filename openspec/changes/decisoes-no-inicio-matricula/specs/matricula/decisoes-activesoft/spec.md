# Spec Delta

## Purpose

Deixar turma com A/B, plano e contrato decididos e confirmados no card antes do lançamento no ActiveSoft. O Prime e a forma de pagamento vêm da negociação. Assim a secretaria não precisa parar no meio do lançamento para decidir nada.

## ADDED Requirements

### Requirement: Dias de Prime na negociação
A ficha de negociação MUST pedir os dias de Prime. Os dias obrigatórios da turma MUST vir marcados e não podem ser desmarcados: Junior 1 a 4, terça; Junior 5 a 8, quinta; Junior 9 a 12, segunda e quarta; Educação Infantil, nenhum. O comercial MAY marcar dias extras. A ficha MUST mostrar o Prime N, que é o número de dias marcados. A negociação MUST continuar editável como hoje: editar depois de enviada cria uma nova versão.

#### Scenario: Junior 6 com um dia extra
- **WHEN** o comercial faz a negociação de um aluno do Junior 6 e marca também a segunda
- **THEN** quinta (obrigatória) e segunda ficam marcadas e a ficha mostra "Prime 2"

### Requirement: Aluno especial sem Prime
No Fundamental, a negociação MUST ter a opção "Aluno especial (sem Prime)", desmarcada por padrão. Marcada, ela MUST zerar os dias de Prime (Prime 0).

#### Scenario: Aluno especial
- **WHEN** a negociação de um aluno do Junior 3 tem "Aluno especial (sem Prime)" marcada
- **THEN** nenhum dia de Prime fica marcado e o Prime é 0

### Requirement: 12x ou 13x escolhido na negociação
Quando a negociação trouxer valores de 12x e de 13x, ela MUST registrar qual dos dois a família escolheu. Com um valor só, a escolha MUST ser esse valor. 12x MUST corresponder ao plano normal e 13x ao plano "c/ Rematr Antec".

#### Scenario: Família escolhe 13x
- **WHEN** a negociação aceita tem 13x escolhido, Prime 2 e turma do Fundamental
- **THEN** o plano sugerido é "Ens. Fundamental I e II - Prime 2 - 2027 c/ Rematr Antec"

### Requirement: Ficha 1 com os dias da negociação
A Ficha 1 MUST mostrar os dias de Prime da negociação aceita, marcados e travados, porque fazem parte do valor aceito pela família. Ao lado MUST aparecer a orientação de falar com a escola para mudar. Sem negociação aceita, a Ficha 1 MUST seguir a regra atual.

#### Scenario: Família quer mais um dia
- **WHEN** a família abre a Ficha 1 depois de aceitar a negociação com quinta e segunda
- **THEN** quinta e segunda aparecem marcadas e travadas, com "para mudar os dias, fale com a escola"

### Requirement: Decisões pré-selecionadas no card
Na etapa Contrato, o card MUST mostrar, já sugeridos:
- a turma com A/B: da Ficha 1 ou, antes dela, da negociação;
- o plano exato do ActiveSoft: pela regra de planos;
- o contrato pela % de desconto da negociação aceita: até 30% (ou sem desconto), o principal; acima de 30%, só o de descontos especiais.

A secretaria MAY corrigir a turma e o plano e MUST clicar em "Confirmar decisões" antes do lançamento. O sistema MUST guardar o que foi confirmado, quem confirmou e quando.

#### Scenario: Tudo sugerido
- **WHEN** a secretaria abre o card na etapa Contrato de um aluno Junior 2A, Prime 1, 12x e 20% de desconto
- **THEN** o card sugere "Junior 2A", "Ens. Fundamental I e II - Prime 1 - 2027" e "Contrato principal", e ela confirma com um clique

#### Scenario: Plano não definido
- **WHEN** a regra de planos não acha exatamente um plano
- **THEN** o card mostra o motivo e só deixa confirmar depois que a secretaria escolher o plano na lista do catálogo do ano

### Requirement: Travamento e divergência
Depois de "Contrato emitido", as decisões confirmadas MUST ficar travadas. Se a turma, o Prime ou a escolha 12x/13x mudar depois de "Confirmar decisões" e antes de "Contrato emitido", o card MUST pedir nova confirmação e mostrar o que mudou.

#### Scenario: Nova versão da negociação
- **GIVEN** decisões confirmadas com Prime 1
- **WHEN** o comercial envia uma nova versão da negociação com Prime 2 e a família aceita
- **THEN** o card mostra "Prime mudou de 1 para 2: confirme as decisões de novo" e o plano sugerido passa a ser o de Prime 2
