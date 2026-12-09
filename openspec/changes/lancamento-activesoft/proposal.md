# Proposal

## Why

Hoje a secretaria copia, campo por campo, os dados da ficha para o ActiveSoft. O vídeo de 07/12/2026 (30 minutos, transcrito) mostra o processo inteiro: cadastro do aluno, pai, mãe e responsável financeiro, matrícula na turma em 7 passos e emissão do contrato. É trabalho repetido e com riscos conhecidos:

- e-mail no cadastro do aluno, que quebra o Agenda Edu;
- pai e mãe invertidos na filiação;
- plano de 12 em vez de 13 parcelas;
- esquecer "Não aglutinar";
- vencimento no dia 2 em vez do dia pedido pela família.

A ideia da escola é que tudo chegue pelo sistema: fichas, documentos e negociação. Na etapa Contrato, a secretaria só confere os documentos, deixa a automação preencher o ActiveSoft, escolhe o modelo de contrato, envia e depois registra que foi assinado.

## What Changes

- **Conferência na etapa Contrato.** O card mostra, num só lugar, o que a secretaria precisa validar antes de emitir: os 11 documentos (abrir cada um) e os dados obrigatórios para o contrato (e-mail e data de nascimento do responsável financeiro).
- **Botão "Preencher no ActiveSoft"** (extensão do Chrome). Com a secretaria já logada no ActiveSoft, a extensão preenche as telas com os dados do sistema. A secretaria confere e salva; nada é salvo sozinho.
  - **Novo aluno:**
    - dados pessoais: nome, sexo, cor/raça, nascimento;
    - endereço pelo CEP;
    - dados complementares: naturalidade e dados da certidão;
    - nunca o e-mail do aluno.
  - **Filiação e responsáveis:**
    - Filiação 1 = pai e Filiação 2 = mãe;
    - procura cadastro existente pelo CPF; se não achar, preenche o cadastro novo;
    - parentesco e responsável financeiro, com e-mail e nascimento obrigatórios.
  - **Nova matrícula**, pré-preenchida com o que a negociação já diz:
    - período (ano letivo), curso e série pela turma;
    - plano (12 ou 13 parcelas e Prime);
    - "Não aglutinar";
    - desconto "Migração / não condicionado" com a % e a validade até 31/12;
    - dia de vencimento pedido pela família.

    A secretaria escolhe a turma A/B e confere as parcelas.
  - **Contrato:** a extensão **não escolhe o modelo**, porque o nome do contrato muda todo ano no ActiveSoft. A secretaria escolhe. Como lembrete, o card mostra a % de desconto (até 30% ou acima de 30%).
- **Documentos:** todos chegam pelo link. Os que estão resolvidos no sistema aparecem como "entregue" na matrícula do ActiveSoft. A transferência definitiva pendente aparece como "aguardando". A foto 3x4 recebida por WhatsApp continua aceita (a equipe anexa no card), mas o guia orienta pedir pelo link.
- **Card:** a tarefa "Contrato" passa a mostrar um passo a passo curto (conferir, preencher, escolher o modelo, enviar), e "Contrato assinado" continua manual.

## Out of scope

- Robô no servidor ou login automático no ActiveSoft. O login tem verificação em duas etapas e não guardamos a senha.
- Integração oficial (API) da ActiveSoft. Fica para uma futura change, se o suporte confirmar que existe.
- Gerar boletos, dar baixa na 1ª mensalidade ou acompanhar as assinaturas. Continua com o financeiro e a secretaria no ActiveSoft.
- Escolha automática do modelo de contrato e da turma A/B.

## Capabilities

### New Capabilities
- `matricula/activesoft`: entrega dos dados da matrícula ao ActiveSoft (conferência no card, dados no formato do ActiveSoft, preenchimento assistido pela extensão).

### Modified Capabilities
<!-- nenhuma -->

## Impact

- Nova extensão do Chrome no repositório (pasta própria). A secretaria instala uma vez em cada computador da secretaria.
- Nova rota da equipe que entrega os dados de um aluno no formato do ActiveSoft. Exige o login da equipe no sistema, e nada é público.
- Card da matrícula, na etapa Contrato: painel de conferência.
- Guia da equipe: a etapa Contrato é reescrita.
- Depende de a escola permitir instalar extensões no Chrome da secretaria. Ver Open Questions no design.
