# Spec Delta

## Purpose

Fazer a extensão do ActiveSoft lançar a Nova matrícula de ponta a ponta quando a secretaria já confirmou as decisões no card. A secretaria só confere no fim, sem parar a cada passo.

## ADDED Requirements

### Requirement: Turma, situação e plano preenchidos
Com as decisões confirmadas no card, a extensão MUST:
- escolher, no passo "Definir turma", a turma do ActiveSoft que corresponde à turma do card (por exemplo, "Junior 2A" casa com "Junior 2A / 14 vagas");
- escolher a situação "Cursando (Ativo)";
- marcar, no passo "Plano de pagamento", o plano com o nome exato confirmado no card.

Turma ou plano que não aparecer na tela MUST interromper o preenchimento com o motivo.

#### Scenario: Turma sem vaga listada
- **WHEN** a turma do card não aparece na lista de turmas do ActiveSoft
- **THEN** a extensão para no passo 1 e mostra "turma Junior 2A não encontrada no ActiveSoft"

### Requirement: Data da primeira presença
No passo "Diário de classe", a extensão MUST preencher "Data da primeira presença" com o primeiro dia letivo do ano da matrícula, configurado no sistema uma vez por ano. Sem a data configurada, a extensão MUST parar nesse passo e dizer que falta a configuração.

#### Scenario: Ano 2027
- **WHEN** o primeiro dia letivo de 2027 está configurado como 20/01/2027
- **THEN** o passo 2 fica com "Data da primeira presença" 20/01/2027 e a extensão segue

### Requirement: Avanço entre passos sem parar
Quando um passo for preenchido sem nenhum item em "Não preenchido", a extensão MUST clicar em "Próximo" e seguir para o passo seguinte, até a "Simulação da cobrança".

#### Scenario: Passo completo
- **WHEN** todos os campos do passo de documentos foram preenchidos e conferidos
- **THEN** a extensão clica em "Próximo" e segue para o plano de pagamento

### Requirement: Janelas salvas depois da conferência
Nas janelas de desconto, vencimento e aglutinação, a extensão MUST clicar em "Salvar" ou "Alterar" da própria janela só depois de conferir que os valores ficaram certos.

#### Scenario: Desconto conferido
- **WHEN** a janela do desconto mostra o nome, as datas, "Percentual (%)" e "40,00%"
- **THEN** a extensão clica em "Salvar" da janela e segue para a simulação

### Requirement: Dois pontos de parada fixos
A extensão MUST parar e entregar o controle à secretaria antes de "Confirmar" a matrícula (passo 7) e antes de "Gerar contrato".

#### Scenario: Matrícula completa
- **GIVEN** decisões confirmadas no card, sem divergência, e desconto, vencimento e documentos definidos
- **WHEN** a secretaria usa a extensão no passo 1
- **THEN** a extensão chega ao passo 7 com tudo preenchido e mostra um resumo para a secretaria conferir e clicar em "Confirmar"

#### Scenario: Pendência no meio
- **WHEN** um campo de um passo não é encontrado
- **THEN** a extensão não clica em "Próximo", mostra o que faltou e para naquele passo

#### Scenario: Divergência no card
- **WHEN** as decisões não foram confirmadas ou o card pede nova confirmação
- **THEN** a extensão preenche o passo aberto mas não avança sozinha e mostra "confirme as decisões no card"

### Requirement: Botões que a extensão nunca clica
A extensão MUST NOT clicar em "Confirmar" (finalização da matrícula), "Gerar contrato" nem em "Salvar" ou "Gravar" dos cadastros de aluno e de responsável, mesmo no modo contínuo.

#### Scenario: Chegada à confirmação
- **WHEN** a extensão chega ao passo "Confirmação"
- **THEN** ela não clica em nenhum botão e mostra "Confira e clique em Confirmar"
