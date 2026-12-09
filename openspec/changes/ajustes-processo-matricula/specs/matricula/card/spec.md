# Spec Delta

## Purpose

Define os avisos e as tarefas que a equipe vê no card de uma matrícula: o que ajuda a conferir o processo sem travar a família.

## ADDED Requirements

### Requirement: Alerta de idade incompatível com a turma
Para turmas Junior N, o card e a visualização da ficha MUST mostrar um aviso quando a idade do estudante em 31/03 do ano letivo for diferente de N + 5 anos. Exemplo: Junior 1 corresponde ao 1º ano e pede 6 anos completos até 31/03. O aviso MUST NOT travar o card, a família nem o envio das fichas, e a família não o vê.

#### Scenario: Criança nova demais para a turma
- **GIVEN** um aluno no Junior 1A, ano letivo 2027, nascido em 15/05/2021
- **WHEN** a equipe abre o card
- **THEN** aparece o aviso "Idade não confere com a turma: 5 anos em 31/03/2027 (Junior 1 pede 6)"

#### Scenario: Idade certa
- **GIVEN** um aluno no Junior 1A, ano letivo 2027, nascido em 10/02/2021
- **WHEN** a equipe abre o card
- **THEN** nenhum aviso de idade aparece

#### Scenario: Sem data de nascimento ou sem ano letivo
- **WHEN** a Ficha 1 ainda não tem a data de nascimento ou o ano letivo
- **THEN** nenhum aviso de idade aparece

#### Scenario: Educação Infantil
- **GIVEN** um aluno numa turma que não é Junior (Little Kids ou Kids)
- **WHEN** a equipe abre o card
- **THEN** nenhum aviso de idade aparece

#### Scenario: Aluno retido ou adiantado de propósito
- **GIVEN** um aluno com o aviso de idade, cuja turma foi escolhida de propósito
- **WHEN** a equipe segue com a matrícula
- **THEN** o card anda normalmente, com o aviso ainda visível

### Requirement: Tarefa "Contrato assinado" sem trava
A etapa Contrato do card MUST ter a tarefa "Contrato assinado", que a equipe marca à mão. Ela MUST NOT impedir o card de avançar nem a anamnese de abrir, que continuam dependendo só de "Contrato".

#### Scenario: Contrato enviado, ainda não assinado
- **GIVEN** um card com "Contrato" marcado e "Contrato assinado" pendente
- **WHEN** a automação avalia o card
- **THEN** o card segue para Anamnese e o agendamento abre no link da família

#### Scenario: Secretaria registra a assinatura
- **WHEN** a secretaria marca "Contrato assinado" no card
- **THEN** a tarefa mostra quem marcou e quando
