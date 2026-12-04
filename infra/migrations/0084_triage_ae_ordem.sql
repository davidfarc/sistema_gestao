-- 0084_triage_ae_ordem.sql — Triagem: conversas do Agenda Edu sem data falsa.
-- Aplicar DEPOIS de atualizar o Worker ecco-triagem (prompt v3.3-wa). Aditiva e idempotente.
--
-- O Agenda Edu não informa a data de cada mensagem. Quando a triagem vê uma
-- conversa pela primeira vez, grava as últimas 30 mensagens com a hora da
-- leitura, e mensagens de meses atrás pareciam ser do mesmo dia. O resumo da
-- direção juntou uma reclamação de 2025 com uma de ontem (04/12).
--  - Para o Agenda Edu, a conversa vai ao classificador na ordem real (pelo
--    número da mensagem), sem "quando", só as 15 últimas, e o canal diz
--    "Agenda Edu (canal)". O prompt v3.3-wa manda olhar só o pedido mais recente.
--  - Reclassifica as conversas do Agenda Edu dos últimos 3 dias (os avisos de
--    P0 não se repetem: cada conversa avisa uma vez só).
--  WhatsApp: sem mudança.

create or replace function public.triage_to_classify(p_limit integer default 10)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(x.j), '[]'::jsonb) from (
    select jsonb_build_object(
             'episodio', e.id, 'upto', e.last_at,
             'canal', case e.source when 'whatsapp_vila' then 'WhatsApp da Gestão de Vila'
                                    when 'agendaedu' then public.triage_origin(e)
                                    else e.source end,
             'turma', nullif(e.room, ''),
             'turnos', (select coalesce(jsonb_agg(jsonb_build_object(
                          'de', case when m.from_family then 'FAMILIA' else 'ESCOLA' end,
                          'quando', case when e.source = 'agendaedu' then null
                                         else to_char(m.at at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') end,
                          'texto', case when m.body = '' then null else m.body end,
                          'anexo', case when m.kind in ('audio', 'image', 'other') then m.kind end)
                          order by m.k, m.at), '[]'::jsonb)
                          from (select t.*,
                                       case when e.source = 'agendaedu'
                                            then nullif(regexp_replace(t.provider_id, '\D', '', 'g'), '')::numeric end as k
                                  from triage_message t
                                 where t.episode_id = e.id
                                 order by k desc nulls last, t.at desc
                                 limit case when e.source = 'agendaedu' then 15 else 40 end) m)) as j
      from triage_episode e
     where e.last_family_at is not null
       and e.last_family_at > coalesce(e.classified_upto, '-infinity'::timestamptz)
       and e.last_at < now() - interval '10 minutes'
       and e.last_at > now() - interval '30 days'
     order by e.last_family_at
     limit least(greatest(p_limit, 1), 30)) x
$$;

-- Reclassifica o Agenda Edu recente com a regra nova.
update triage_episode set classified_upto = null
 where source = 'agendaedu' and last_family_at > now() - interval '3 days';
