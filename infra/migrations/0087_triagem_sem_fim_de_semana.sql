-- 0087_triagem_sem_fim_de_semana.sql — Mensagens da triagem só em dia útil. Idempotente.
--
-- Caso real (fim de semana de 05–06/12): chegou mensagem da triagem no fim de
-- semana. O Worker só gera resumo e aviso de hora em hora de segunda a sexta,
-- mas a fila do WhatsApp entregava qualquer mensagem com até 1 dia de atraso:
-- uma mensagem de sexta que não saiu na hora (número fora do ar, falha) saía no
-- sábado.
-- Agora a fila só entrega mensagens da triagem (kind 'triagem%') de segunda a
-- sexta, das 7h às 18h (horário de São Paulo). Fora disso esperam; e, como
-- continuam valendo só 1 dia, uma mensagem de sexta que não saiu morre no
-- sábado em vez de chegar no fim de semana ou atrasada na segunda.
-- Outras mensagens da fila (lembretes do Quadro etc.) não mudam.

create or replace function public.whatsapp_outbox_take(p_limit integer default 20)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with picked as (
    select id from whatsapp_outbox
     where sent_at is null and attempts < 3
       and (not_before is null or not_before <= now())
       and (taken_at is null or taken_at < now() - interval '5 minutes')
       and coalesce(not_before, created_at) > now() - interval '1 day'
       and (kind not like 'triagem%'
            or (extract(isodow from (now() at time zone 'America/Sao_Paulo')) between 1 and 5
                and (now() at time zone 'America/Sao_Paulo')::time >= time '07:00'
                and (now() at time zone 'America/Sao_Paulo')::time < time '18:00'))
     order by coalesce(not_before, created_at)
     limit least(greatest(p_limit, 1), 50)
     for update skip locked
  ), upd as (
    update whatsapp_outbox o set attempts = o.attempts + 1, taken_at = now()
      from picked where o.id = picked.id
    returning o.id, o.phone, o.body, o.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'phone', phone, 'body', body) order by created_at), '[]'::jsonb)
    from upd
$$;
revoke all on function public.whatsapp_outbox_take(integer) from public, anon, authenticated;
grant execute on function public.whatsapp_outbox_take(integer) to service_role;

-- Conferência: mensagens da triagem entregues no último fim de semana, com a
-- hora em que foram geradas e a hora em que saíram (horário de São Paulo).
select o.kind,
       to_char(o.created_at at time zone 'America/Sao_Paulo', 'DY DD/MM HH24:MI') as gerada,
       to_char(o.sent_at at time zone 'America/Sao_Paulo', 'DY DD/MM HH24:MI') as enviada,
       o.attempts as tentativas,
       left(o.body, 60) as inicio
  from whatsapp_outbox o
 where o.kind like 'triagem%'
   and o.sent_at > now() - interval '10 days'
   and extract(isodow from (o.sent_at at time zone 'America/Sao_Paulo')) > 5
 order by o.sent_at;
