-- 0075: avisos da coordenação de hora em hora (pedido do David, 01/12).
-- Aplicar DEPOIS da 0074. Idempotente.
--
--  - A coordenação passa a receber P0 E P1, mas não mais "na hora": o Worker da
--    triagem chama triage_coord_alerts uma vez por hora, só no horário comercial
--    (dia útil, 7h55 às 16h55). Vai UMA mensagem por pessoa com tudo o que é novo.
--  - Um caso avisado como P1 que depois sobe para P0 é avisado de novo.
--  - O que já entrou no resumo das 7h30 não se repete no aviso das 7h55
--    (o Worker chama triage_coord_alerts(false) logo depois do resumo).
--  - triage_alert deixa de enviar (continua existindo porque outras funções a chamam).
--  - A Ouvidoria continua indo para a direção, mas o Worker só lê o canal de hora em hora.

alter table triage_episode add column if not exists alerted_coord_prio text;
alter table triage_episode add column if not exists alerted_coord_at timestamptz;

-- O aviso "na hora" foi substituído pelo de hora em hora.
create or replace function public.triage_alert(p_episode uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  return;
end$$;

create or replace function public.triage_coord_alerts(p_send boolean default true)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record; e triage_episode; n integer := 0; v_lines text[]; v_count integer;
begin
  if p_send then
    for r in select organization_id, user_id, array_agg(scope) as scopes
               from triage_recipient where scope <> 'direcao'
              group by organization_id, user_id loop
      v_lines := '{}'; v_count := 0;
      for e in select * from triage_episode t
                where t.organization_id = r.organization_id
                  and t.prioridade in ('P0', 'P1')
                  and (t.alerted_coord_prio is null or (t.alerted_coord_prio = 'P1' and t.prioridade = 'P0'))
                  and t.last_at > now() - interval '7 days'
                  and (t.segment is null or t.segment = any (r.scopes))
                order by t.prioridade, t.last_at loop
        v_count := v_count + 1;
        if v_count <= 8 then
          v_lines := v_lines || format(
            E'• %s · %s\n  Aluno: %s%s · Responsável: %s\n  O que houve: %s\n  Situação: %s',
            case e.prioridade when 'P0' then 'P0 (máxima)' else 'P1 (grave)' end,
            coalesce(nullif(e.channel, ''), case e.source when 'whatsapp_vila' then 'WhatsApp da Gestão de Vila' else 'Agenda Edu' end),
            coalesce(nullif(e.student_name, ''), 'não identificado'),
            case when e.room <> '' then ' (' || e.room || ')' else '' end,
            coalesce(nullif(e.guardian_name, ''), case when e.source = 'agendaedu' then '-' else e.contact end),
            left(coalesce(nullif(e.motivo, ''), array_to_string(e.assunto, ', ')), 200),
            case when public.triage_unanswered(e) then 'sem resposta da equipe' else 'respondida' end);
        end if;
      end loop;
      if v_count > 0 then
        perform public.whatsapp_enqueue(r.user_id, null,
          case when exists (select 1 from unnest(v_lines) l where l like '• P0%') then 'triagem_p0' else 'triagem_p1' end,
          format(E'Triagem · casos novos da última hora (%s)\n\n%s%s', v_count, array_to_string(v_lines, E'\n\n'),
                 case when v_count > 8 then format(E'\n\n…e mais %s. Peça o relatório ao Luix.', v_count - 8) else '' end));
        n := n + 1;
      end if;
    end loop;
  end if;

  -- Marca como avisado (ou, com p_send = false, como já visto no resumo).
  update triage_episode
     set alerted_coord_prio = prioridade, alerted_coord_at = now()
   where prioridade in ('P0', 'P1')
     and (alerted_coord_prio is null or (alerted_coord_prio = 'P1' and prioridade = 'P0'))
     and last_at > now() - interval '7 days';
  return n;
end$$;

-- O que já existe hoje não vira aviso de uma vez na primeira hora.
update triage_episode set alerted_coord_prio = prioridade, alerted_coord_at = now()
 where prioridade in ('P0', 'P1') and alerted_coord_prio is null;

do $$
declare f text;
begin
  foreach f in array array['public.triage_alert(uuid)', 'public.triage_coord_alerts(boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end$$;
