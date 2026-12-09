# Tasks

## 1. Arquivar cancela mensagens e agendamentos

- [x] 1.1 Criar `infra/migrations/0090_arquivar_cancela_mensagens.sql` com o gatilho em `enrollment_process` (archived_at de nulo para preenchido → mensagens `pendente` viram `cancelada`, nota "matrícula arquivada"), idempotente; verificar com um teste local no Postgres (run90.sh / q90.sql): arquivar pelo processo e pelo card cancela as pendentes e não toca nas enviadas
- [x] 1.2 Acrescentar a opção `notify: false` em `cancelAppointment` (`lib/anamnese/booking.ts`) sem mudar o comportamento padrão; verificar com `pnpm typecheck` e lendo as chamadas existentes (todas continuam notificando)
- [x] 1.3 Na rotina de 5 em 5 minutos (`lib/enrollment/family-messages.ts`), cancelar anamnese/devolutiva futuras confirmadas de matrículas arquivadas usando `notify: false`; verificar no preview arquivando uma matrícula de teste com agendamento: o horário volta a ficar livre e nenhum e-mail de cancelamento sai
- [x] 1.4 Mostrar no aviso de arquivar (tela de Matrículas e card) que as mensagens e os agendamentos futuros serão cancelados; verificar visualmente no preview

## 2. Retenção de 12 meses

- [x] 2.1 Criar `trashFile(id)` em `lib/drive/google.ts` (manda para a lixeira, não apaga de vez); verificar com `pnpm typecheck`
- [x] 2.2 Extrair da exclusão do administrador (`lib/enrollment/staff.ts`) uma função reutilizável que também manda a pasta do Drive para a lixeira e cancela agendamentos restantes; verificar que o botão "Excluir" continua funcionando no preview
- [x] 2.3 Criar `lib/enrollment/retention.ts` com `runEnrollmentRetention()` (arquivadas há mais de 12 meses e `stage <> 'concluido'`), registrando só a contagem no log do Worker (o log de edições é apagado junto com a família), e chamá-la uma vez por dia a partir do cron; verificar com teste local de SQL da seleção (q90.sql) e `pnpm -r test`
- [x] 2.4 Acrescentar a frase do prazo de 12 meses ao `TERMO_LGPD` (PT/EN); verificar na Ficha 1 do preview

## 3. Fichas

- [x] 3.1 Ficha 1: campo `cor_raca` (radio obrigatório, nível criança, depois de sexo; Branca, Preta, Parda, Amarela, Indígena, Não declarada; PT/EN; texto de ajuda); verificar no preview que é obrigatório e aparece em "Baixar dados (JSON)"
- [x] 3.2 Ficha 2 conforme o parecer do advogado: ajuda sem "atenção especial", "Qual?" opcional com orientação sobre a anamnese, consentimento de dados sensíveis com link para a Política de Privacidade (campo `link` novo no schema); verificar no preview que o consentimento é obrigatório, "Qual?" não trava o envio e respostas antigas continuam aparecendo

## 4. Card

- [x] 4.1 Função `ageVsTurma(nascimento, turma, anoLetivo)` (idade em 31/03 ≠ N+5 para Junior N; nula para Infantil ou dados faltando); verificar com teste unitário cobrindo os exemplos do spec
- [x] 4.2 Selo amarelo do alerta no `ProcessPanel` e na visualização só leitura da ficha (não aparece para a família); verificar no preview com uma ficha de teste com idade fora da turma
- [x] 4.3 Tarefa `contrato_assinado` ("Contrato assinado pela família", nonBlocking) na etapa Contrato, mostrando quem marcou e quando; verificar no preview que marcar ou não marcar não trava o avanço

## 5. Guia da equipe e notas

- [ ] 5.1 Atualizar o guia (Claude Docs): papéis (comercial, secretaria confere os dados antes do contrato, financeiro confirma a 1ª mensalidade), arquivar cancela mensagens e agendamentos, retenção de 12 meses, cor/raça (Censo Escolar), Ficha 2 ajustada pelo parecer jurídico, alerta de idade e quando ignorar, contrato assinado, política de não recusa por deficiência; exportar o PDF e enviar
- [x] 5.2 Registrar as mudanças no `SPEC-FASE2.md` e enviar a migration 0090 para aplicar no Supabase

## 6. Verificação final

- [ ] 6.1 Rodar `pnpm typecheck` (apps/web) e `pnpm -r test`, e percorrer no preview uma matrícula de teste do início ao arquivamento

## Workflow follow-up

- Publicar só depois de "pode publicar".
- Arquivar a change no OpenSpec depois de publicada.
- Change separada, futura: automação do lançamento da ficha no ActiveSoft (depende da descrição do processo).
