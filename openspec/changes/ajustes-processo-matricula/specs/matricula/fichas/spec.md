# Spec Delta

## Purpose

Define o que as fichas de matrícula perguntam à família e como explicam o motivo das perguntas sensíveis, cumprindo o Censo Escolar sem tom de cobrança ou de seleção.

## ADDED Requirements

### Requirement: Ficha 1 pergunta a cor/raça do estudante
A Ficha 1 MUST perguntar a cor/raça do estudante, autodeclarada pelo responsável, com as opções Branca, Preta, Parda, Amarela, Indígena e Não declarada. "Não declarada" MUST estar sempre disponível e valer como resposta completa. O texto explica que a informação vai para o Censo Escolar.

#### Scenario: Família prefere não declarar
- **WHEN** a família escolhe "Não declarada" e envia a Ficha 1
- **THEN** a ficha é aceita sem pendência nessa pergunta

#### Scenario: Família não responde
- **WHEN** a família tenta enviar a Ficha 1 sem escolher nenhuma opção de cor/raça
- **THEN** a pergunta aparece como obrigatória, como as demais

#### Scenario: Ficha em inglês
- **WHEN** a família usa a ficha em inglês
- **THEN** a pergunta e as seis opções aparecem traduzidas
- **AND** o valor gravado é o mesmo da versão em português

#### Scenario: Exportação para o ActiveSoft
- **WHEN** a equipe usa "Baixar dados" de um aluno com a Ficha 1 enviada
- **THEN** a cor/raça aparece entre os dados exportados

### Requirement: Pergunta de necessidade específica cita o Censo Escolar
A introdução da seção "Desenvolvimento e acompanhamento" da Ficha 2 MUST explicar, em tom leve, que a escola informa ao Censo Escolar, por obrigação legal, se o estudante tem deficiência, TEA ou altas habilidades. MUST dizer também que a resposta serve para acolher o estudante e não interfere na vaga. A pergunta e as opções continuam as mesmas.

#### Scenario: Família lê a seção
- **WHEN** a família abre a seção "Desenvolvimento e acompanhamento" da Ficha 2
- **THEN** o texto de abertura cita o Censo Escolar como um dos motivos da pergunta
- **AND** diz que a resposta não interfere na vaga

#### Scenario: Respostas já dadas
- **GIVEN** uma família que já respondeu a pergunta de necessidade específica antes da mudança
- **WHEN** a ficha é aberta de novo
- **THEN** a resposta anterior continua lá
