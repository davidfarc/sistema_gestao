# Design

## Context

- **Dois caminhos para arquivar.** Uma matrícula é arquivada pela tela de Matrículas ou pelo quadro. Os gatilhos da migration 0080 sincronizam `enrollment_process.archived_at` com o `card` nos dois sentidos. Assim, `enrollment_process.archived_at` é o único ponto confiável para saber que a matrícula foi arquivada, e já guarda a data.
- **Fila do WhatsApp.** A fila (`enrollment_message`, rotina de 5 em 5 minutos em `lib/enrollment/family-messages.ts`) já deixa de enviar mensagens de matrícula arquivada, mas só quando cada uma vence. Até lá elas aparecem como "pendente" em Envios do WhatsApp.
- **Lembretes por e-mail.** Os lembretes de agendamento por e-mail vêm da Central de Agendamentos (Prisma, schema `anamnese`, `lib/anamnese/notifications.ts`). Eles não olham a matrícula.
- **Cancelamento de agendamento.** `cancelAppointment` (`lib/anamnese/booking.ts`) libera o horário, marca os eventos do Google para remoção e sempre enfileira o e-mail de cancelamento para a família.
- **Exclusão de matrícula.** Já existe a exclusão feita pelo administrador (`lib/enrollment/staff.ts`): apaga ficha, negociação, mensagens e card, e mantém a pasta do Drive e o agendamento. A retenção pode reaproveitar essa rotina.
- **Drive.** O acesso ao Drive (`lib/drive/google.ts`, escopo `drive`) cria pastas e envia arquivos, mas ainda não manda para a lixeira.
- **Cron.** O Worker web tem um cron de 5 em 5 minutos (`wrangler.jsonc`, `worker.ts`).

## Goals / Non-Goals

**Goals:**
- Cancelar as mensagens no momento do arquivamento, venha ele de onde vier.
- Retenção automática, mas recuperável por 30 dias no Drive (lixeira).
- Alerta de idade calculado na leitura, sem gravar nada.

**Non-Goals:**
- Fluxo de "desistência" com motivo e coluna própria: por ora, arquivar é a saída.
- Alerta de idade na Educação Infantil (falta a tabela turma × idade; ver Open Questions).
- Mexer na anonimização da Central de Agendamentos, que já tem retenção própria.

## Decisions

1. **Mensagens: gatilho no banco em `enrollment_process`.** Quando `archived_at` passa de nulo para preenchido, o gatilho muda as mensagens pendentes do processo para `cancelada`, com a nota "matrícula arquivada".
   - *Por quê:* cobre os dois caminhos (tela e quadro) num lugar só e na mesma transação.
   - *Alternativa:* cancelar no código de cada caminho. Descartada porque o quadro é genérico e não conhece matrícula.
   - Desarquivar não precisa de nada. As chaves únicas impedem reenviar o que foi cancelado, e as etapas seguintes geram chaves novas.

2. **Agendamentos: na rotina de 5 em 5 minutos, não no gatilho.** A rotina procura matrículas arquivadas com anamnese ou devolutiva futura em situação confirmada e chama `cancelAppointment` com uma opção nova, `notify: false`. Assim não sai o e-mail de cancelamento, mas o horário volta a ficar livre e o evento do Google é removido.
   - *Por quê:* o cancelamento precisa da lógica do app (agenda do Google, liberar o horário), que um gatilho SQL não alcança.
   - *Efeito:* atraso de até 5 minutos entre arquivar e cancelar o agendamento.
   - *Alternativa:* cancelar só o lembrete e manter o horário reservado. Descartada: prende a agenda da psicóloga.

3. **Retenção: rotina diária na mesma rotina agendada, rodando uma vez por dia.** Ela seleciona matrículas com `archived_at < agora − 12 meses` que nunca chegaram a `concluido` e reaproveita a exclusão do administrador, com dois acréscimos:
   - mandar a pasta do aluno no Drive para a lixeira (chamada nova `trashFile` em `lib/drive/google.ts`);
   - cancelar agendamentos que sobraram.

   O registro fica só no log do Worker, com a contagem e sem dados pessoais: o log de edições é apagado junto com a família. Os documentos enviados no bucket `enrollment-docs` também são apagados.
   - *Por quê lixeira e não exclusão definitiva:* dá 30 dias para corrigir um engano.
   - *Como saber que "nunca chegou a concluído":* `stage <> 'concluido'` no momento da rotina. Um card concluído e depois arquivado fica de fora; um card movido à mão para trás depois de concluído é raro e é aceito como risco.

4. **Cor/raça na seção "Dados do estudante" da Ficha 1**, nível criança, logo depois de sexo, como `radio` obrigatório.
   - Valores gravados em português: `Branca`, `Preta`, `Parda`, `Amarela`, `Indígena`, `Não declarada`.
   - Texto de ajuda: "Autodeclaração do responsável, pedida pelo Censo Escolar (INEP). Se preferir, escolha 'Não declarada'."
   - A exportação JSON ("Baixar dados") inclui o campo sozinha.

5. **Ficha 2, conforme o parecer do advogado (07/12/2026).** A pergunta e o id `necessidade_especial` continuam, para não perder respostas.
   - Texto de ajuda: "…ou outra condição que peça adaptações ou recursos de apoio na aprendizagem."
   - `necessidade_qual` deixa de ser obrigatório. Continua aparecendo só para "Sim" e "Em investigação", com ajuda: "Se preferir, conte pessoalmente na anamnese."
   - Novo campo `consentimento_dados_sensiveis` (tipo `consent`, obrigatório) no início da seção, com link para `/privacidade`. Para isso, o campo ganha um `link` opcional (texto e endereço), mostrado depois da ajuda.
   - A ideia de citar o Censo Escolar na ficha foi descartada: o parecer não pede isso, e a finalidade declarada fica só o acolhimento pedagógico.

6. **Alerta de idade: função pura.** `ageVsTurma(nascimento, turma, anoLetivo)` em `lib/enrollment/process.ts` (ou `form1.ts`) devolve `null` ou o texto do aviso. Fica num selo amarelo no `ProcessPanel` e na visualização só leitura da ficha. Nada é gravado: se a ficha for corrigida, o aviso some sozinho.

7. **"Contrato assinado":** nova tarefa `contrato_assinado` na etapa Contrato, com `nonBlocking: true` e `optional` como "pagamento". Não entra em `familyMayBook`, que continua olhando só `contrato`.

8. **Termo LGPD:** frase acrescentada ao fim do `TERMO_LGPD` (PT/EN):

   > "Se a matrícula não for concluída, os dados desta ficha e os documentos enviados são apagados em até 12 meses."

   Os aceites já dados continuam valendo: a frase só informa um prazo menor que o anterior, que era indefinido.

## Risks / Trade-offs

- [Arquivar por engano cancela o agendamento da anamnese] → O aviso ao arquivar diz isso. O horário volta a ficar livre e a equipe pode reagendar pelo card depois de desarquivar.
- [A retenção apaga uma matrícula que a família retoma depois de 1 ano] → A família começa uma matrícula nova, como faria de qualquer forma num novo ano letivo. A pasta fica 30 dias na lixeira do Drive.
- [O alerta de idade gera falso positivo (aluno retido, adiantado, vindo do exterior)] → É só aviso. O guia explica quando ignorar.
- [Mudar o texto do termo LGPD] → Vale para novos aceites. O texto anterior não prometia prazo, então não há conflito.
- [Gatilho novo em `enrollment_process`] → É idempotente (`create or replace`) e só age na transição de nulo para preenchido.

## Migration Plan

1. **Migration `0090`:**
   - gatilho de cancelamento das mensagens;
   - atualização do log de edições, se a ação "retencao" precisar entrar num `check`.
2. **Publicar o código:** pergunta nova, textos, tarefa, alerta, rotinas.
3. **Primeira execução da retenção:** só afeta arquivamentos de 12 meses atrás. Como o processo começou no fim de 2026, nada deve ser apagado antes do fim de 2027.
4. **Rollback:**
   - o gatilho pode ser removido com `drop trigger`;
   - o código volta pelo histórico do Git;
   - o que a retenção apagou só volta pela lixeira do Drive (30 dias). O banco não guarda cópia.

## Open Questions

- **Alerta de idade na Educação Infantil:** falta a tabela turma × idade (Little Kids A/B/C, Kids 1/2/3). A secretaria passa e o alerta passa a valer também ali, sem mudar o desenho.
