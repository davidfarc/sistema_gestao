# Spec Delta

## Purpose

Define o que as fichas de matrícula perguntam à família e como explicam o motivo das perguntas sensíveis, sem tom de cobrança ou de seleção e com o cuidado que a LGPD pede para dados sensíveis de crianças.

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

### Requirement: Pergunta de necessidade específica segue o parecer jurídico
A seção "Desenvolvimento e acompanhamento" da Ficha 2 MUST seguir o parecer do advogado da escola (07/12/2026):
- o texto de ajuda MUST trocar "atenção especial na aprendizagem" por "adaptações ou recursos de apoio na aprendizagem", sem termos derivados de "especial";
- o detalhe ("Qual?") MUST ser opcional e só aparecer para "Sim" ou "Em investigação", com a orientação de que a família pode preferir contar pessoalmente na anamnese;
- antes das perguntas, a família MUST marcar um consentimento específico (LGPD, art. 11 e 14) autorizando o uso desses dados de saúde e desenvolvimento só para o acolhimento pedagógico, com link para a Política de Privacidade.
A introdução atual (preparar a anamnese e a sondagem, acolher a família) continua. A pergunta e as opções continuam as mesmas.

#### Scenario: Família não quer detalhar
- **WHEN** a família responde "Sim" ou "Em investigação" e deixa "Qual?" em branco
- **THEN** a ficha é enviada sem pendência nessa pergunta

#### Scenario: Família responde "Não"
- **WHEN** a família responde "Não"
- **THEN** a pergunta "Qual?" não aparece

#### Scenario: Consentimento de dados sensíveis
- **WHEN** a família tenta enviar a Ficha 2 sem marcar o consentimento da seção
- **THEN** o consentimento aparece como obrigatório
- **AND** o texto tem um link para a Política de Privacidade

#### Scenario: Respostas já dadas
- **GIVEN** uma família que já respondeu a pergunta de necessidade específica antes da mudança
- **WHEN** a ficha é aberta de novo
- **THEN** a resposta anterior continua lá
