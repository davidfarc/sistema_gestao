# Spec Delta

## Purpose

Define o que acontece quando uma matrícula sai do processo sem ser concluída (arquivamento): o fim de toda comunicação automática com a família e por quanto tempo os dados dela ficam guardados.

## ADDED Requirements

### Requirement: Arquivar cancela as mensagens programadas
Ao arquivar uma matrícula, o sistema MUST cancelar na hora todas as mensagens de WhatsApp ainda não enviadas daquela matrícula. Isso vale para lembretes de etapa, avisos de agendamento, lembretes de agendamento e cobranças da transferência definitiva, venha o arquivamento da tela de Matrículas ou do quadro.

#### Scenario: Arquivar pelo quadro
- **GIVEN** uma matrícula com lembretes de WhatsApp pendentes para os próximos dias
- **WHEN** a equipe arquiva o card no pipeline Matrículas
- **THEN** todas as mensagens pendentes dessa matrícula ficam como canceladas, com o motivo "matrícula arquivada"
- **AND** nenhuma delas é enviada depois

#### Scenario: Outro filho da mesma família continua
- **GIVEN** uma família com dois filhos em matrícula
- **WHEN** a equipe arquiva o card de um dos filhos
- **THEN** só as mensagens desse filho são canceladas
- **AND** as do outro filho continuam programadas

#### Scenario: Desarquivar não reenvia o que foi cancelado
- **GIVEN** uma matrícula arquivada cujas mensagens foram canceladas
- **WHEN** a equipe desarquiva o card
- **THEN** as mensagens canceladas não são reenviadas
- **AND** as próximas etapas voltam a gerar mensagens normalmente

### Requirement: Arquivar cancela os agendamentos futuros
Ao arquivar uma matrícula, o sistema MUST cancelar a anamnese e a devolutiva ligadas a ela que ainda não aconteceram. Assim o horário volta para a agenda da psicóloga e a família não recebe lembretes por e-mail. Agendamentos já realizados não mudam.

#### Scenario: Anamnese marcada para a semana seguinte
- **GIVEN** uma matrícula com anamnese confirmada para daqui a 5 dias
- **WHEN** a equipe arquiva o card
- **THEN** o agendamento fica cancelado e o horário fica livre
- **AND** a família não recebe o lembrete de véspera nem o e-mail de cancelamento

#### Scenario: Anamnese já realizada
- **GIVEN** uma matrícula com anamnese marcada como realizada
- **WHEN** a equipe arquiva o card
- **THEN** o registro da anamnese continua como realizado

### Requirement: Dados de matrícula não concluída guardados por 12 meses
O sistema MUST apagar uma matrícula arquivada sem conclusão 12 meses depois do arquivamento. Isso inclui ficha, negociação, mensagens e card; a pasta do aluno no Drive vai para a lixeira. Matrículas concluídas não entram nessa regra. Desarquivar antes do prazo cancela a contagem.

#### Scenario: Desistência há mais de 12 meses
- **GIVEN** uma matrícula arquivada em 10/12/2026 sem ter chegado a Concluído
- **WHEN** a rotina diária roda em 11/12/2027
- **THEN** a ficha, a negociação, as mensagens e o card dessa matrícula são apagados
- **AND** a pasta do aluno no Drive vai para a lixeira

#### Scenario: Matrícula concluída
- **GIVEN** uma matrícula que chegou a Concluído e foi arquivada há mais de 12 meses
- **WHEN** a rotina diária roda
- **THEN** nada dessa matrícula é apagado

#### Scenario: Desarquivada antes do prazo
- **GIVEN** uma matrícula arquivada há 8 meses
- **WHEN** a equipe desarquiva o card
- **THEN** a contagem dos 12 meses deixa de valer para ela

### Requirement: Termo de consentimento informa o prazo de guarda
O termo de consentimento LGPD da Ficha 1 MUST dizer, em português e em inglês, que os dados de uma matrícula que não for concluída são apagados em até 12 meses.

#### Scenario: Família lê o termo
- **WHEN** a família abre a seção de termos da Ficha 1
- **THEN** o termo LGPD menciona o prazo de 12 meses para matrícula não concluída
