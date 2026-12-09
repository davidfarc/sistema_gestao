-- 0090_arquivar_cancela_mensagens.sql — Arquivar a matrícula cancela na hora
-- as mensagens de WhatsApp que estavam programadas para a família. Idempotente.
--
-- Antes, a fila só deixava de enviar quando cada mensagem vencia; até lá ela
-- aparecia como "pendente" em Envios do WhatsApp. Arquivar pela tela de
-- Matrículas ou pelo quadro grava enrollment_process.archived_at (gatilhos da
-- 0080), então o gatilho aqui cobre os dois caminhos. Desarquivar não reenvia
-- o que foi cancelado: as chaves das mensagens são únicas.

create or replace function enrollment_process_cancel_messages()
returns trigger language plpgsql as $$
begin
  if old.archived_at is null and new.archived_at is not null then
    update enrollment_message
       set status = 'cancelada', note = 'matrícula arquivada', updated_at = now()
     where process_id = new.id and status = 'pendente';
  end if;
  return null;
end $$;

drop trigger if exists enrollment_process_cancel_messages on enrollment_process;
create trigger enrollment_process_cancel_messages after update of archived_at on enrollment_process
  for each row execute function enrollment_process_cancel_messages();

-- Conferência: mensagens ainda pendentes de matrículas já arquivadas (devem
-- ser canceladas agora, uma única vez).
update enrollment_message m
   set status = 'cancelada', note = 'matrícula arquivada', updated_at = now()
  from enrollment_process p
 where p.id = m.process_id and p.archived_at is not null and m.status = 'pendente';

select count(*) as mensagens_pendentes_de_arquivadas
  from enrollment_message m join enrollment_process p on p.id = m.process_id
 where p.archived_at is not null and m.status = 'pendente';
