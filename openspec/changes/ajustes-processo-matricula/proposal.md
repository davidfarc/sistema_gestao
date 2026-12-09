# Proposal

## Why

A revisão do processo de matrícula (09/12) achou lacunas que pesam no dia a dia da escola:
- a matrícula não tem saída: quem desiste continua recebendo lembretes;
- os dados de quem desiste ficam guardados sem prazo;
- a ficha não traz a cor/raça pedida pelo Censo Escolar;
- a turma não é conferida com a idade;
- o card não registra se o contrato foi assinado;
- o guia da equipe não diz quem faz o quê.

São ajustes pequenos e independentes que deixam o processo mais seguro sem criar travas novas.

## What Changes

- **Arquivar encerra a comunicação com a família.** Ao arquivar o card:
  - todas as mensagens de WhatsApp programadas para aquela matrícula são canceladas na hora (hoje só caem no horário de envio);
  - os agendamentos futuros ligados ao card (anamnese e devolutiva) são cancelados, para não saírem os lembretes por e-mail e o horário voltar para a agenda.
- **Retenção de 12 meses (LGPD)** para matrículas arquivadas sem conclusão. Passado o prazo, ficha, negociação, mensagens e card são apagados, e a pasta do aluno no Drive vai para a lixeira. O termo de consentimento da Ficha 1 passa a informar esse prazo.
- **Ficha 1: pergunta de cor/raça** (autodeclarada pelo responsável), com as categorias do IBGE/Censo Escolar e a opção "Não declarada" sempre disponível.
- **Ficha 2: pergunta de necessidade específica ajustada pelo parecer do advogado** (07/12/2026): texto de ajuda sem "atenção especial" (passa a "adaptações ou recursos de apoio"), "Qual?" opcional com a opção de contar na anamnese, e consentimento específico da LGPD para dados sensíveis com link para a Política de Privacidade.
- **Alerta de idade × turma** no card e na visualização da ficha. Ele aparece quando a data de nascimento não bate com a turma pela data de corte de 31/03 (Resolução CNE/CEB nº 2/2018). É só um aviso para a equipe: não trava nada e a família não vê.
- **"Contrato assinado"** como tarefa no card, na etapa Contrato. Ela não trava o card: a assinatura é acompanhada pela secretaria.
- **Guia da equipe**:
  - quadro de papéis: comercial, secretaria, financeiro e psicólogas;
  - frase de inclusão: anamnese e sondagem não decidem vaga;
  - o que fazer na desistência;
  - boas práticas de LGPD;
  - trechos desatualizados corrigidos.

Fora do escopo, por decisão de 09/12:
- vagas por turma;
- rematrícula;
- mudar a exigência da declaração de quitação;
- mudar as condições de desconto da negociação;
- integração com o ActiveSoft, que terá uma mudança própria.

## Capabilities

### New Capabilities
- `matricula/encerramento`: o que acontece quando uma matrícula é arquivada (fim das mensagens e dos agendamentos) e por quanto tempo os dados de uma matrícula não concluída são guardados.
- `matricula/fichas`: o que as fichas da família perguntam e como explicam o motivo (cor/raça e necessidade específica).
- `matricula/card`: avisos e tarefas que a equipe vê no card da matrícula (conferência de idade × turma, contrato assinado).

### Modified Capabilities
- (nenhuma: o projeto ainda não tem especificações registradas)

## Impact

- **Código (apps/web):**
  - `lib/enrollment/staff.ts` (arquivar e excluir);
  - `lib/enrollment/family-messages.ts` (fila do WhatsApp);
  - `lib/enrollment/anamnese.ts` e `lib/anamnese/*` (cancelar agendamento);
  - `lib/enrollment/form1.ts` e `form2.ts` (perguntas e termo);
  - `lib/enrollment/process.ts` (nova tarefa);
  - `components/enrollment/ProcessPanel.tsx` e a visualização da ficha (alerta);
  - uma rotina diária nova de retenção.
- **Banco:**
  - migration para a retenção: data do arquivamento, se não existir;
  - o arquivamento também pode vir do quadro, pelo gatilho da 0080, então o cancelamento das mensagens precisa valer nos dois caminhos.
- **Google Drive:** a pasta do aluno vai para a lixeira na retenção.
- **Documentos:** guia da equipe (Claude Docs) e o PDF exportado.
- **Exportação "Baixar dados" (ActiveSoft):** ganha o campo cor/raça.
