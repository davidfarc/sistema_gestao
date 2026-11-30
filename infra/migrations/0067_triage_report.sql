-- ============================================================================
-- 0067_triage_report.sql — Relatório da triagem pelo Luix
--
-- Quem recebe a triagem (triage_recipient) pode pedir ao Luix, a qualquer hora:
-- "me dá os últimos 15 dias" das mensagens das famílias. A direção vê todos os
-- segmentos; a coordenação, só o seu. Sem texto das mensagens: só contagens,
-- situação e o motivo resumido de cada caso P1/P2.
-- Idempotente. Aplicar DEPOIS da 0066.
-- ============================================================================

create or replace function public.whatsapp_triage(p_user uuid, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_scopes text[];
  v_all    boolean;
  v_days   integer;
  v_since  timestamptz;
  v_out    jsonb;
begin
  select array_agg(scope) into v_scopes from triage_recipient where user_id = p_user;
  v_all := 'direcao' = any (coalesce(v_scopes, '{}'));

  if p_tool = 'triagem_contexto' then
    return jsonb_build_object('pode_triagem', coalesce(array_length(v_scopes, 1), 0) > 0,
      'triagem_segmentos', case when v_all then 'todos' else
        (select string_agg(public.triage_segment_label(s), ', ') from unnest(coalesce(v_scopes, '{}')) s) end);
  end if;

  if coalesce(array_length(v_scopes, 1), 0) = 0 then
    return jsonb_build_object('erro', 'Só quem recebe a triagem (coordenação e direção) pode pedir este relatório.');
  end if;

  if p_tool = 'relatorio_triagem' then
    v_days := least(greatest(coalesce(nullif(regexp_replace(coalesce(p_args->>'dias', ''), '\D', '', 'g'), '')::integer, 15), 1), 90);
    v_since := now() - make_interval(days => v_days);

    with e as (
      select * from triage_episode
       where last_at > v_since
         and (v_all or coalesce(segment, 'infantil') = any (v_scopes))
    )
    select jsonb_build_object(
      'periodo', format('últimos %s dias', v_days),
      'segmentos', case when v_all then 'todos' else
        (select string_agg(public.triage_segment_label(s), ', ') from unnest(v_scopes) s) end,
      'conversas', (select count(*) from e),
      'por_prioridade', (select jsonb_object_agg(coalesce(prioridade, 'sem prioridade'), n)
                           from (select prioridade, count(*) n from e group by 1) z),
      'sem_resposta_agora', (select count(*) from e
                              where acao in ('pede_resposta', 'exige_escalonamento')
                                and (last_school_at is null or last_school_at < last_family_at)),
      'por_segmento', (select jsonb_object_agg(public.triage_segment_label(segment), n)
                         from (select segment, count(*) n from e group by 1) z),
      'assuntos', (select jsonb_object_agg(a, n) from (
                     select a, count(*) n from e, unnest(assunto) a group by 1 order by 2 desc limit 6) z),
      'casos', (select coalesce(jsonb_agg(jsonb_build_object(
                  'prioridade', prioridade,
                  'aluno', coalesce(nullif(student_name, ''), 'não identificado'),
                  'turma', nullif(room, ''),
                  'quando', to_char(last_family_at at time zone 'America/Sao_Paulo', 'DD/MM'),
                  'situacao', case when last_school_at is null or last_school_at < last_family_at
                                   then 'sem resposta' else 'respondida' end,
                  'motivo', nullif(motivo, '')) order by prioridade, last_family_at desc), '[]'::jsonb)
                  from (select * from e where prioridade in ('P1', 'P2')
                         order by prioridade, last_family_at desc limit 12) c)
    ) into v_out;
    return v_out;
  end if;

  return jsonb_build_object('erro', 'Ferramenta desconhecida.');
end$$;

revoke all on function public.whatsapp_triage(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.whatsapp_triage(uuid, text, jsonb) to service_role;
