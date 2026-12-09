# Spec Delta

## Purpose

Define o que as fichas de matrícula perguntam à família e como explicam o motivo das perguntas sensíveis, sem tom de cobrança ou de seleção e com o cuidado que a LGPD pede para dados sensíveis de crianças.

## ADDED Requirements

### Requirement: Ficha 1 pergunta a cor/raça do estudante
A Ficha 1 MUST perguntar a cor/raça do estudante, autodeclarada pelo responsável, com as opções Branca, Preta, Parda, Amarela, Indígena e Não declarada. "Não declarada" MUST vir marcada por padrão e valer como resposta completa. O texto explica que a informação vai para o Censo Escolar.

#### Scenario: Família prefere não declarar
- **WHEN** a família escolhe "Não declarada" e envia a Ficha 1
- **THEN** a ficha é aceita sem pendência nessa pergunta

#### Scenario: Família não mexe na pergunta
- **WHEN** a família envia a Ficha 1 sem tocar na pergunta de cor/raça
- **THEN** a resposta gravada é "Não declarada"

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
- não há consentimento separado na Ficha 2: o termo LGPD da Ficha 1 já autoriza os dados de saúde e desenvolvimento (decisão da escola, 09/12).
A introdução atual (preparar a anamnese e a sondagem, acolher a família) continua. A pergunta e as opções continuam as mesmas.

#### Scenario: Família não quer detalhar
- **WHEN** a família responde "Sim" ou "Em investigação" e deixa "Qual?" em branco
- **THEN** a ficha é enviada sem pendência nessa pergunta

#### Scenario: Família responde "Não"
- **WHEN** a família responde "Não"
- **THEN** a pergunta "Qual?" não aparece

#### Scenario: Respostas já dadas
- **GIVEN** uma família que já respondeu a pergunta de necessidade específica antes da mudança
- **WHEN** a ficha é aberta de novo
- **THEN** a resposta anterior continua lá
