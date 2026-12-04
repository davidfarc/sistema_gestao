-- ============================================================================
-- 0083_triage_direcao.sql — Triagem: P0 só para risco físico ou sexual; resumo
-- da direção só com o dia anterior; pendências na segunda; origem em cada item;
-- Andressa e Gabriel na direção.
--
-- Pedido do David (04/12):
--  NÍVEIS:
--   P0 máxima — risco à integridade física ou de natureza sexual envolvendo
--               aluno (novo eixo do classificador, `risco_integridade`, prompt
--               v3.2-wa). Com confiança baixa, vai a P1 (uma pessoa revisa).
--   P1 grave  — o resto do que era P0 (gravidade alta, risco de escalar alto,
--               queixa formal) e o P1 de antes (escalonamento, risco médio,
--               gravidade "atenção").
--   P2 ciência — sem mudança (só coordenação).
--  RESUMO DAS 7h30 DA DIREÇÃO: só P0 e P1, e só o que a família mandou desde o
--   resumo anterior (o dia anterior; na segunda, de sexta a domingo). Cada item
--   diz se está atrasado, sem resposta no prazo ou respondido. O que ficou sem
--   resposta NÃO volta nos dias seguintes.
--  SEGUNDA: uma segunda mensagem à direção com as pendências P0 e P1 ainda sem
--   resposta (Agenda Edu e WhatsApp), dos últimos 30 dias.
--  ORIGEM: todo item diz se veio do WhatsApp ou do Agenda Edu (e o canal).
--  COORDENAÇÃO: resumo igual ao de antes (P0 a P2 do segmento), agora com a origem.
--
-- O Worker ecco-triagem precisa ser publicado de novo (prompt v3.2-wa); sem
-- ele, nenhuma conversa nova vira P0 (cai em P1, que também vai à direção).
-- Idempotente. Aplicar DEPOIS da 0075.
-- ============================================================================

alter table triage_episode add column if not exists risco_integridade text;
alter table triage_digest add column if not exists sent_at timestamptz not null default now();

-- ── Grava a classificação (agora com risco_integridade) ─────────────────────
create or replace function public.triage_save(p_episode uuid, p_upto timestamptz, p_label jsonb, p_model text, p_version text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare e triage_episode; v_assunto text[];
begin
  v_assunto := array(select distinct a from jsonb_array_elements_text(coalesce(p_label->'assunto', '[]'::jsonb)) a
                      where a in ('pedagogico', 'rotina_evento', 'material', 'ausencia', 'saude', 'convivencia',
                                  'comportamento', 'alimentacao', 'socioemocional', 'secretaria_financeiro', 'outro')
                      order by a);
  update triage_episode set
    classified_upto = p_upto,
    assunto = v_assunto,
    acao = case when p_label->>'acao' in ('pede_resposta', 'informativo', 'encerrado', 'exige_escalonamento') then p_label->>'acao' else 'pede_resposta' end,
    gravidade = case when p_label->>'gravidade' in ('nenhuma', 'atencao', 'alta') then p_label->>'gravidade' else 'atencao' end,
    risco = case when p_label->>'risco_escalar' in ('baixo', 'medio', 'alto') then p_label->>'risco_escalar' else 'baixo' end,
    risco_integridade = case when p_label->>'risco_integridade' in ('nenhum', 'fisico', 'sexual') then p_label->>'risco_integridade' else null end,
    queixa_formal = coalesce((p_label->>'queixa_formal')::boolean, false),
    confianca = case when p_label->>'confianca' in ('alta', 'media', 'baixa') then p_label->>'confianca' else 'baixa' end,
    motivo = left(coalesce(p_label->>'motivo_direcao', ''), 400),
    modelo = left(p_model, 80), prompt_versao = left(p_version, 20)
  where id = p_episode
  returning * into e;
  if e.id is null then return jsonb_build_object('erro', 'episódio não encontrado'); end if;

  update triage_episode set prioridade = public.triage_priority(e) where id = e.id returning * into e;
  perform public.triage_alert(e.id);
  return jsonb_build_object('ok', true, 'prioridade', e.prioridade);
end$$;

-- ── Nível ───────────────────────────────────────────────────────────────────
create or replace function public.triage_priority(e triage_episode)
returns text
language sql
stable
as $$
  select case
    when e.acao is null then null
    when e.risco_integridade in ('fisico', 'sexual') and e.confianca <> 'baixa' then 'P0'
    when e.risco_integridade in ('fisico', 'sexual') then 'P1'
    when e.gravidade = 'alta' or e.risco = 'alto' or e.queixa_formal then 'P1'
    when e.acao = 'exige_escalonamento' or e.risco = 'medio' or e.gravidade = 'atencao' then 'P1'
    when e.acao = 'pede_resposta' or e.assunto && array['convivencia', 'saude', 'socioemocional'] then 'P2'
    else null end
$$;

-- ── De onde veio ────────────────────────────────────────────────────────────
create or replace function public.triage_origin(e triage_episode)
returns text
language sql
stable
as $$
  select case when e.source = 'agendaedu'
              then 'Agenda Edu' || case when coalesce(e.channel, '') <> '' then ' (' || e.channel || ')' else '' end
              else 'WhatsApp' end
$$;

-- ── Uma linha de resumo ─────────────────────────────────────────────────────
create or replace function public.triage_digest_line(e triage_episode)
returns text
language sql
stable
as $$
  select format('- %s · %s%s · %s · %s · %s', e.prioridade,
                coalesce(nullif(e.student_name, ''), 'não identificado'),
                case when e.room <> '' then ' (' || e.room || ')' else '' end,
                public.triage_origin(e),
                coalesce(nullif(e.motivo, ''), nullif(array_to_string(e.assunto, ', '), ''), 'ainda sem classificação'),
                case when public.triage_late(e) then 'ATRASADA'
                     when public.triage_unanswered(e) then 'sem resposta, no prazo'
                     else 'respondida' end)
$$;

-- ── Resumos das 7h30 ────────────────────────────────────────────────────────
-- p_weekly = false: resumo diário (direção: P0 e P1 desde o resumo anterior;
--                   coordenação: P0 a P2 do segmento, como antes).
-- p_weekly = true (o Worker chama na segunda, depois do diário): pendências P0
--                   e P1 ainda sem resposta, só para a direção.
create or replace function public.triage_digests(p_weekly boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r       record;
  v_local timestamp := now() at time zone 'America/Sao_Paulo';
  v_day   date := v_local::date;
  v_prev  date;
  v_since timestamptz;
  v_kind  text := case when p_weekly then 'pendencias' else 'diario' end;
  v_list  text;
  v_late  integer;
  v_more  integer;
  n       integer := 0;
begin
  -- Resumo anterior: o último dia útil, às 7h30 (na segunda, a sexta).
  v_prev := v_day - case extract(isodow from v_day)::int when 1 then 3 when 7 then 2 else 1 end;
  v_since := (v_prev + time '07:30') at time zone 'America/Sao_Paulo';

  for r in select distinct tr.organization_id, tr.user_id, tr.scope from triage_recipient tr
            where not p_weekly or tr.scope = 'direcao' loop
    if exists (select 1 from triage_digest d where d.organization_id = r.organization_id and d.day = v_day
                and d.kind = v_kind and d.user_id = r.user_id) then continue; end if;

    if p_weekly then
      -- Segunda: o que segue sem resposta (ou aguardando), de qualquer dia dos últimos 30.
      select string_agg(public.triage_digest_line(x.ep) || case when x.dias = 0 then ' (desde hoje)'
                                                                 else format(' (há %s dia%s)', x.dias, case when x.dias = 1 then '' else 's' end) end,
                        E'\n' order by x.prio, x.desde),
             count(*) filter (where public.triage_late(x.ep))
        into v_list, v_late
        from (select e as ep, e.prioridade as prio, y.desde,
                     greatest(0, v_day - (y.desde at time zone 'America/Sao_Paulo')::date) as dias
                from triage_episode e
                cross join lateral (select coalesce(case when e.source = 'agendaedu' then e.ae_unanswered_since end,
                                                    e.last_family_at, e.last_at) as desde) y
               where e.organization_id = r.organization_id
                 and e.last_at > now() - interval '30 days'
                 and e.prioridade in ('P0', 'P1')
                 and public.triage_unanswered(e)
               order by e.prioridade, y.desde limit 15) x;
      select greatest(0, count(*) - 15) into v_more
        from triage_episode e
       where e.organization_id = r.organization_id and e.last_at > now() - interval '30 days'
         and e.prioridade in ('P0', 'P1') and public.triage_unanswered(e);
      perform public.whatsapp_enqueue(r.user_id, null, 'triagem_resumo', format(
        E'Pendências da semana · Direção · %s\nP0 e P1 ainda sem resposta no Agenda Edu e no WhatsApp:\n%s%s%s',
        to_char(v_day, 'DD/MM'),
        coalesce(v_list, 'Nenhuma pendência P0 ou P1.'),
        case when coalesce(v_more, 0) > 0 then format(E'\n…e mais %s.', v_more) else '' end,
        case when coalesce(v_late, 0) > 0 then format(E'\n\nAtrasadas: %s', v_late) else '' end));

    elsif r.scope = 'direcao' then
      -- Só o que a família mandou desde o resumo anterior: nada de dias passados.
      select string_agg(public.triage_digest_line(x.ep), E'\n' order by x.prio, x.late desc, x.at),
             count(*) filter (where x.late)
        into v_list, v_late
        from (select e as ep, e.prioridade as prio, e.last_family_at as at, public.triage_late(e) as late
                from triage_episode e
               where e.organization_id = r.organization_id
                 and e.prioridade in ('P0', 'P1')
                 and e.last_family_at >= v_since
               order by e.prioridade, e.last_family_at limit 25) x;
      perform public.whatsapp_enqueue(r.user_id, null, 'triagem_resumo', format(
        E'Resumo da triagem · Direção (P0 e P1) · %s\nMensagens %s:\n%s%s',
        to_char(v_day, 'DD/MM'),
        case when v_day - v_prev > 1 then format('de %s a %s', to_char(v_prev, 'DD/MM'), to_char(v_day - 1, 'DD/MM'))
             else 'de ' || to_char(v_prev, 'DD/MM') end,
        coalesce(v_list, 'Nenhuma P0 ou P1.'),
        case when coalesce(v_late, 0) > 0 then format(E'\n\nAtrasadas: %s', v_late) else '' end));

    else
      -- Coordenação: como antes (P0 a P2 do segmento, sem resposta ou dos últimos 3 dias).
      select string_agg(public.triage_digest_line(x.ep), E'\n' order by x.prio, x.late desc, x.at desc),
             count(*) filter (where x.late)
        into v_list, v_late
        from (select e as ep, e.prioridade as prio, e.last_at as at, public.triage_late(e) as late
                from triage_episode e
               where e.organization_id = r.organization_id
                 and e.last_at > now() - interval '30 days'
                 and e.prioridade in ('P0', 'P1', 'P2') and (e.segment is null or e.segment = r.scope)
                 and (public.triage_unanswered(e) or e.last_at > now() - interval '3 days')
               order by e.prioridade, e.last_at desc limit 20) x;
      perform public.whatsapp_enqueue(r.user_id, null, 'triagem_resumo', format(
        E'Resumo da triagem · %s (P0 a P2) · %s\n%s%s',
        public.triage_segment_label(r.scope),
        to_char(v_day, 'DD/MM'),
        coalesce(v_list, 'Nada pendente.'),
        case when coalesce(v_late, 0) > 0 then format(E'\n\nAtrasadas: %s', v_late) else '' end));
    end if;

    insert into triage_digest (organization_id, day, kind, user_id) values (r.organization_id, v_day, v_kind, r.user_id)
      on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end$$;

-- ── Aviso de hora em hora da coordenação: mesma regra de 0075, com a origem ──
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
            public.triage_origin(e),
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

  update triage_episode
     set alerted_coord_prio = prioridade, alerted_coord_at = now()
   where prioridade in ('P0', 'P1')
     and (alerted_coord_prio is null or (alerted_coord_prio = 'P1' and prioridade = 'P0'))
     and last_at > now() - interval '7 days';
  return n;
end$$;

-- Recalcula os níveis com a regra nova, sem gerar avisos (o P0 antigo vira P1).
update triage_episode e
   set prioridade = public.triage_priority(e),
       alerted_coord_prio = case when public.triage_priority(e) in ('P0', 'P1')
                                 then coalesce(alerted_coord_prio, public.triage_priority(e)) else alerted_coord_prio end
 where e.acao is not null and e.last_at > now() - interval '30 days'
   and public.triage_priority(e) is distinct from e.prioridade;

do $$
declare f text;
begin
  foreach f in array array[
    'public.triage_save(uuid, timestamptz, jsonb, text, text)', 'public.triage_digests(boolean)',
    'public.triage_coord_alerts(boolean)', 'public.triage_origin(triage_episode)',
    'public.triage_digest_line(triage_episode)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end$$;

-- ── Andressa e Gabriel na direção ───────────────────────────────────────────
-- Entra quem tem esse primeiro nome no sistema (usuário interno e ativo), só se
-- houver UMA pessoa com o nome; se houver duas, nada entra (a conferência abaixo mostra).
insert into triage_recipient (organization_id, scope, user_id)
select a.organization_id, 'direcao', a.id
  from app_user a
  join (select lower(split_part(trim(name), ' ', 1)) as first, count(*) as qtd
          from app_user where archived_at is null and is_internal group by 1) c
    on c.first = lower(split_part(trim(a.name), ' ', 1))
 where a.archived_at is null and a.is_internal
   and c.first in ('andressa', 'gabriel') and c.qtd = 1
on conflict do nothing;

-- Conferência (o SQL Editor mostra este resultado): quem recebe o resumo da
-- direção e se tem WhatsApp cadastrado (sem celular, a mensagem não sai).
select a.name as diretor,
       case when a.archived_at is not null or not a.is_internal then 'usuário inativo: não recebe'
            when not exists (select 1 from user_phone p where p.user_id = a.id) then 'SEM CELULAR: cadastrar o WhatsApp'
            else 'ok' end as whatsapp
  from triage_recipient tr
  join app_user a on a.id = tr.user_id
 where tr.scope = 'direcao'
union all
select initcap(w.first),
       case c.qtd when 0 then 'NÃO ENTROU: não há usuário com esse nome no sistema'
                  else format('NÃO ENTROU: há %s pessoas com esse nome; incluir à mão', c.qtd) end
  from (values ('andressa'), ('gabriel')) w(first)
  cross join lateral (select count(*) as qtd from app_user a
                       where a.archived_at is null and a.is_internal
                         and lower(split_part(trim(a.name), ' ', 1)) = w.first) c
 where not exists (select 1 from triage_recipient tr join app_user a on a.id = tr.user_id
                    where tr.scope = 'direcao' and lower(split_part(trim(a.name), ' ', 1)) = w.first)
 order by 1;
