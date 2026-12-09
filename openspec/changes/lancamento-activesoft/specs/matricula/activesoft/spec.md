# Spec Delta

## Purpose

Define como os dados da matrícula, que chegam todos pelo sistema, são conferidos pela secretaria e levados ao ActiveSoft sem digitação manual, deixando com a secretaria só as decisões e a conferência.

## ADDED Requirements

### Requirement: Conferência antes do contrato
Na etapa Contrato, o card MUST mostrar à secretaria, num só lugar, a situação dos 11 documentos (com acesso a cada arquivo) e os dados obrigatórios para o contrato. Se faltar um dado obrigatório, o card MUST dizer qual e onde corrigir.

#### Scenario: Dados completos
- **GIVEN** fichas enviadas, documentos resolvidos e responsável financeiro com e-mail e data de nascimento
- **WHEN** a secretaria abre o card na etapa Contrato
- **THEN** a conferência aparece completa e o botão de preencher o ActiveSoft fica disponível

#### Scenario: Falta dado do responsável financeiro
- **WHEN** a Ficha 1 não tem o e-mail ou a data de nascimento do responsável financeiro
- **THEN** o card avisa que o ActiveSoft não vai gerar o contrato sem esse dado e leva a "Editar ficha"

### Requirement: Dados no formato do ActiveSoft
O sistema MUST entregar, só à equipe logada, os dados de um aluno já no formato das telas do ActiveSoft: aluno, endereço, dados da certidão, pai, mãe, responsável financeiro e matrícula (ano, série, plano, desconto, vencimento, situação dos documentos).
- O e-mail do aluno MUST NOT ser entregue.
- Datas MUST vir no formato dd/mm/aaaa.

#### Scenario: Aluno sem CPF ainda
- **WHEN** a ficha não tem o CPF do aluno
- **THEN** os dados saem sem o CPF, sem erro (o CPF é exigido depois, para o Censo)

#### Scenario: Pessoa sem login
- **WHEN** alguém sem login da equipe pede os dados
- **THEN** o pedido é recusado

### Requirement: Preenchimento assistido, com salvamento manual
Com a secretaria logada no ActiveSoft, a extensão MUST preencher a tela aberta com os dados do aluno escolhido e MUST NOT clicar em Salvar, Próximo, Gerar contrato ou qualquer botão que grave. Campo que a extensão não reconheça MUST ficar como está, com um aviso do que não foi preenchido.

#### Scenario: Novo aluno
- **WHEN** a secretaria abre "Novo aluno" e escolhe o aluno na extensão
- **THEN** nome, sexo, cor/raça, nascimento, endereço e dados da certidão aparecem preenchidos e o e-mail fica vazio

#### Scenario: Filiação
- **WHEN** a secretaria preenche a filiação
- **THEN** Filiação 1 recebe o pai e Filiação 2 a mãe, buscando cadastros existentes pelo CPF
- **AND** quando não há cadastro, a extensão abre o novo cadastro já preenchido

#### Scenario: Nova matrícula
- **WHEN** a secretaria está nos passos da nova matrícula
- **THEN** "Não aglutinar", desconto com a % e a validade e o dia de vencimento vêm da negociação
- **AND** a turma A/B e o plano de pagamento ficam para a secretaria escolher; a extensão só mostra o que foi negociado (Prime e parcelas)

#### Scenario: Tela do ActiveSoft mudou
- **WHEN** um campo esperado não é encontrado
- **THEN** a extensão lista o que não preencheu e não altera mais nada

### Requirement: Modelo de contrato indicado pelo sistema; plano de pagamento com a secretaria
O sistema MUST indicar o contrato pela % de desconto negociada: até 30%, o contrato principal; acima de 30%, só o de descontos especiais (sem o principal). O card e o resumo da extensão MUST mostrar essa indicação. Na tela de contratos da turma, com desconto acima de 30% e sem contrato válido, a extensão MUST abrir "Gerar contrato avulso/aditivo" com o modelo "(DESC. ESPECIAIS)" do ano escolhido e MUST NOT gerar o contrato. A extensão MUST NOT escolher o plano de pagamento: ela mostra o que foi negociado e a secretaria escolhe.

#### Scenario: Desconto acima de 30%
- **GIVEN** uma negociação com 40% de desconto
- **WHEN** a secretaria está na etapa Contrato
- **THEN** o card mostra "Só o contrato de descontos especiais (desconto de 40%, acima de 30%)"

#### Scenario: Tela de contratos com contrato já gerado
- **GIVEN** a turma já tem um contrato não cancelado
- **WHEN** a secretaria usa a extensão na tela de contratos
- **THEN** a extensão só avisa e não abre nenhuma janela

#### Scenario: Passo do plano de pagamento
- **WHEN** a secretaria usa a extensão no passo "Plano de pagamento"
- **THEN** nenhum plano é marcado e o resumo diz "Plano de pagamento: escolha você (negociado: Prime 2, 13x)"
