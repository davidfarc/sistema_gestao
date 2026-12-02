-- ============================================================================
-- 0074_triage_levels.sql — Triagem: níveis P0/P1/P2, atraso, Ouvidoria e Agenda Edu
--
-- Regras do David (02/12):
--  NÍVEIS (pela classificação):
--   P0 máxima  — gravidade alta, risco alto ou queixa formal (com confiança);
--   P1 grave   — exige escalonamento, risco médio ou gravidade "atenção"
--                (e os casos de P0 com confiança baixa);
--   P2 ciência — pede resposta, ou convivência, saúde e socioemocional.
--  ATRASADA (separado do nível): pede resposta e está sem resposta —
--   WhatsApp: há 4 horas úteis ou mais; Agenda Edu (sem hora nas mensagens):
--   sem resposta desde o dia anterior (24 horas).
--  NA HORA (só em horário útil): coordenação recebe só P0; direção recebe só
--   mensagem nova na OUVIDORIA (Agenda Edu).
--  RESUMO DAS 7h30: direção, P0 e P1 de todos os segmentos; coordenação, P0, P1
--   e P2 do seu segmento. Marcando atrasada / sem resposta / respondida.
--   O resumo semanal (P3) deixa de existir.
--  AGENDA EDU: conversas sem resposta lidas pelo Worker (Ouvidoria a cada 5 min;
--   os outros canais antes das 7h30). Mensagens guardadas 30 dias, como no WhatsApp.
-- Idempotente. Aplicar DEPOIS da 0073.
-- ============================================================================

alter table triage_episode add column if not exists channel text not null default '';
alter table triage_episode add column if not exists ae_chat_id text;
alter table triage_episode add column if not exists ae_last_message_id text;
alter table triage_episode add column if not exists ae_answered boolean;
alter table triage_episode add column if not exists ae_unanswered_since timestamptz;
alter table triage_episode add column if not exists ae_seen_sweep text;
alter table triage_episode add column if not exists alerted_p0_at timestamptz;
alter table triage_episode add column if not exists alerted_ouvidoria_at timestamptz;
create unique index if not exists triage_episode_ae_chat_idx on triage_episode (ae_chat_id) where ae_chat_id is not null;
alter table triage_episode drop constraint if exists triage_episode_prioridade_check;
alter table triage_episode add constraint triage_episode_prioridade_check check (prioridade in ('P0', 'P1', 'P2', 'P3'));

-- Estado da leitura do Agenda Edu (uma linha só).
create table if not exists triage_ae_state (
  id              boolean primary key default true check (id),
  first_pass_done boolean not null default false,
  sweep_id        text,
  sweep_day       date,
  cursor          integer not null default 0,
  channels        jsonb not null default '[]'::jsonb,
  updated_at      timestamptz not null default now()
);
insert into triage_ae_state (id) values (true) on conflict do nothing;
alter table triage_ae_state enable row level security;
alter table triage_ae_state force row level security;
revoke all on triage_ae_state from anon, authenticated;

-- ── Segmento pelo nome do canal do Agenda Edu (turma ou coordenação) ────────
create or replace function public.triage_channel_segment(p_name text)
returns text
language sql
immutable
as $$
  select coalesce(
    public.triage_segment(replace(lower(coalesce(p_name, '')), 'litlle', 'little')),
    case
      when p ~ 'fund(amental)?\.? ?(ii|2)\M' or p ~ 'medio' then 'fund2em'
      when p ~ 'fund(amental)?\.? ?(i|1)\M' then 'fund1'
      when p ~ 'infantil' or p ~ 'vila (i|1)\M' then 'infantil'
      else null end)
  from (select public.sala_plain(p_name) as p) x
$$;

-- ── Nível ───────────────────────────────────────────────────────────────────
create or replace function public.triage_priority(e triage_episode)
returns text
language sql
stable
as $$
  select case
    when e.acao is null then null
    when (e.gravidade = 'alta' or e.risco = 'alto' or e.queixa_formal) and e.confianca <> 'baixa' then 'P0'
    when e.gravidade = 'alta' or e.risco = 'alto' or e.queixa_formal then 'P1'
    when e.acao = 'exige_escalonamento' or e.risco = 'medio' or e.gravidade = 'atencao' then 'P1'
    when e.acao = 'pede_resposta' or e.assunto && array['convivencia', 'saude', 'socioemocional'] then 'P2'
    else null end
$$;

-- ── Sem resposta e atrasada ─────────────────────────────────────────────────
create or replace function public.triage_unanswered(e triage_episode)
returns boolean
language sql
stable
as $$
  select case when e.source = 'agendaedu' then coalesce(e.ae_answered, true) = false
              else e.last_family_at is not null and (e.last_school_at is null or e.last_school_at < e.last_family_at) end
$$;

create or replace function public.triage_late(e triage_episode)
returns boolean
language sql
stable
as $$
  select e.acao in ('pede_resposta', 'exige_escalonamento') and public.triage_unanswered(e)
     and case when e.source = 'agendaedu' then e.ae_unanswered_since < now() - interval '24 hours'
              else public.business_minutes(e.last_family_at, now()) >= 240 end
$$;

-- ── Avisos com hora marcada (fora do horário útil esperam as 7h) ────────────
create or replace function public.triage_mark_test()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare s record;
begin
  if new.kind not like 'triagem%' then return new; end if;
  select test_mode, paused into s from triage_setting limit 1;
  if new.kind in ('triagem_p0', 'triagem_p1', 'triagem_p2', 'triagem_ouvidoria') then
    if coalesce(s.paused, false) then return null; end if;         -- avisos pausados: não enfileira
    new.not_before := public.next_business_start(now());           -- fora do horário: espera as 7h
  end if;
  if coalesce(s.test_mode, true) then
    new.body := left(E'[TESTE DA TRIAGEM]\n' || new.body
      || E'\n\nEstamos testando a triagem automática. Se a classificação parecer errada, avise a gestão do sistema.', 1500);
  end if;
  return new;
end$$;

-- ── Na hora: P0 para a coordenação do segmento ──────────────────────────────
create or replace function public.triage_alert(p_episode uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare e triage_episode; v_uid uuid; v_body text;
begin
  select * into e from triage_episode where id = p_episode;
  if e.id is null or e.prioridade is distinct from 'P0' or e.alerted_p0_at is not null then return; end if;
  v_body := format(
    E'Triagem · P0 (máxima) · %s\nAluno: %s%s\nResponsável: %s\nO que houve: %s\nSituação: %s',
    coalesce(nullif(e.channel, ''), case e.source when 'whatsapp_vila' then 'WhatsApp da Gestão de Vila' else 'Agenda Edu' end),
    coalesce(nullif(e.student_name, ''), 'não identificado'),
    case when e.room <> '' then ' (' || e.room || ')' else '' end,
    coalesce(nullif(e.guardian_name, ''), case when e.source = 'agendaedu' then '-' else e.contact end),
    coalesce(nullif(e.motivo, ''), array_to_string(e.assunto, ', ')),
    case when public.triage_unanswered(e) then 'sem resposta da equipe' else 'respondida' end);
  -- Sem segmento conhecido: todas as coordenações recebem.
  for v_uid in select distinct user_id from triage_recipient
                where organization_id = e.organization_id and scope <> 'direcao'
                  and (e.segment is null or scope = e.segment) loop
    perform public.whatsapp_enqueue(v_uid, null, 'triagem_p0', v_body);
  end loop;
  update triage_episode set alerted_p0_at = now() where id = e.id;
end$$;

-- ── Na hora: mensagem nova na Ouvidoria para a direção ──────────────────────
create or replace function public.triage_alert_ouvidoria(p_episode uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare e triage_episode; v_uid uuid;
begin
  select * into e from triage_episode where id = p_episode;
  if e.id is null then return; end if;
  for v_uid in select user_id from triage_recipient where organization_id = e.organization_id and scope = 'direcao' loop
    perform public.whatsapp_enqueue(v_uid, null, 'triagem_ouvidoria', format(
      E'Ouvidoria (Agenda Edu) · mensagem nova\nAluno: %s%s\nResponsável: %s\n"%s"',
      coalesce(nullif(e.student_name, ''), 'não identificado'),
      case when e.room <> '' then ' (' || e.room || ')' else '' end,
      coalesce(nullif(e.guardian_name, ''), '-'),
      left(coalesce(p_text, ''), 400)));
  end loop;
  update triage_episode set alerted_ouvidoria_at = now() where id = e.id;
end$$;

-- ── Relógio (a cada 5 min): recalcula o nível; P0 novo avisa ────────────────
create or replace function public.triage_tick()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare e triage_episode; n integer := 0; v_p text;
begin
  for e in select * from triage_episode where acao is not null and last_at > now() - interval '30 days' loop
    v_p := public.triage_priority(e);
    if v_p is distinct from e.prioridade then
      update triage_episode set prioridade = v_p where id = e.id;
      if v_p = 'P0' then perform public.triage_alert(e.id); n := n + 1; end if;
    end if;
  end loop;
  update triage_message set body = '' where at < now() - interval '30 days' and body <> '';
  return n;
end$$;

-- ── Agenda Edu: o que já se conhece de cada conversa ────────────────────────
create or replace function public.triage_ae_known(p_chat_ids text[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(ae_chat_id, coalesce(ae_last_message_id, '')), '{}'::jsonb)
    from triage_episode where ae_chat_id = any (p_chat_ids)
$$;

-- ── Agenda Edu: grava uma conversa sem resposta e as mensagens novas ────────
-- p_chat: {chat_id, channel, answered, student_name, guardian_name, last_message_id, sweep_id}
-- p_messages: [{id, from_family, kind, body}] (em ordem); p_alert: avisa a Ouvidoria?
create or replace function public.triage_record_ae(p_chat jsonb, p_messages jsonb, p_alert boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e        triage_episode;
  v_org    uuid;
  v_chat   text := p_chat->>'chat_id';
  v_room   text;
  m        jsonb;
  n_fam    integer := 0;
  n_school integer := 0;
  v_last   text := '';
  v_now    timestamptz := now();
begin
  if coalesce(v_chat, '') = '' then raise exception 'argumentos inválidos'; end if;
  v_org := coalesce((select organization_id from triage_recipient limit 1), (select id from organization order by created_at limit 1));

  select * into e from triage_episode where ae_chat_id = v_chat;
  if e.id is null then
    -- Turma pelo nome do aluno no cadastro de responsáveis (ActiveSoft); senão, pelo canal.
    select sg.room into v_room from student_guardian sg
     where public.sala_plain(sg.student_name) = public.sala_plain(p_chat->>'student_name') limit 1;
    insert into triage_episode (organization_id, source, contact, ae_chat_id, channel, student_name, room, guardian_name,
                                segment, opened_at, last_at)
    values (v_org, 'agendaedu', 'ae:' || v_chat, v_chat, left(coalesce(p_chat->>'channel', ''), 120),
            left(coalesce(p_chat->>'student_name', ''), 200), coalesce(v_room, ''),
            left(coalesce(p_chat->>'guardian_name', ''), 200),
            coalesce(public.triage_segment(v_room), public.triage_channel_segment(p_chat->>'channel')),
            v_now, v_now)
    returning * into e;
  end if;

  for m in select * from jsonb_array_elements(coalesce(p_messages, '[]'::jsonb)) loop
    insert into triage_message (organization_id, episode_id, provider_id, from_family, kind, body, at)
    values (e.organization_id, e.id, 'ae:' || (m->>'id'), coalesce((m->>'from_family')::boolean, true),
            case when m->>'kind' in ('text', 'image', 'other') then m->>'kind' else 'text' end,
            left(coalesce(m->>'body', ''), 4000), v_now)
    on conflict (provider_id) do nothing;
    if found then
      if coalesce((m->>'from_family')::boolean, true) then n_fam := n_fam + 1; v_last := coalesce(m->>'body', ''); else n_school := n_school + 1; end if;
    end if;
  end loop;

  update triage_episode set
    ae_answered = coalesce((p_chat->>'answered')::boolean, false),
    ae_unanswered_since = case when coalesce((p_chat->>'answered')::boolean, false) then null
                               else coalesce(ae_unanswered_since, v_now) end,
    ae_last_message_id = coalesce(p_chat->>'last_message_id', ae_last_message_id),
    ae_seen_sweep = coalesce(p_chat->>'sweep_id', ae_seen_sweep),
    last_at = case when n_fam + n_school > 0 then v_now else last_at end,
    last_family_at = case when n_fam > 0 then v_now else last_family_at end,
    last_school_at = case when n_school > 0 then v_now else last_school_at end
  where id = e.id;

  if p_alert and n_fam > 0 and public.sala_plain(p_chat->>'channel') ~ 'ouvidoria' then
    perform public.triage_alert_ouvidoria(e.id, v_last);
  end if;
  return jsonb_build_object('ok', true, 'episodio', e.id, 'novas', n_fam + n_school);
end$$;

-- Conversas que continuam sem resposta e não mudaram: só marca que foram vistas.
create or replace function public.triage_ae_seen(p_chat_ids text[], p_sweep_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update triage_episode
     set ae_seen_sweep = p_sweep_id, ae_answered = false, ae_unanswered_since = coalesce(ae_unanswered_since, now())
   where ae_chat_id = any (p_chat_ids);
  get diagnostics n = row_count;
  return n;
end$$;

-- Fim da leitura diária: o que não apareceu como "sem resposta" foi respondido.
create or replace function public.triage_ae_sweep_end(p_sweep_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update triage_episode set ae_answered = true, ae_unanswered_since = null
   where source = 'agendaedu' and ae_answered = false and ae_seen_sweep is distinct from p_sweep_id;
  get diagnostics n = row_count;
  update triage_ae_state set first_pass_done = true, updated_at = now();
  return n;
end$$;

create or replace function public.triage_ae_state_get()
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(s) from triage_ae_state s limit 1
$$;

create or replace function public.triage_ae_state_set(p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  update triage_ae_state set
    sweep_id   = coalesce(p_patch->>'sweep_id', sweep_id),
    sweep_day  = coalesce((p_patch->>'sweep_day')::date, sweep_day),
    cursor     = coalesce((p_patch->>'cursor')::integer, cursor),
    channels   = coalesce(p_patch->'channels', channels),
    updated_at = now();
end$$;

-- ── Resumos das 7h30 ────────────────────────────────────────────────────────
-- Direção: P0 e P1 de todos os segmentos. Coordenação: P0, P1 e P2 do segmento.
-- Entra o que está sem resposta ou teve movimento nos últimos 3 dias.
create or replace function public.triage_digests(p_weekly boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r      record;
  v_day  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_list text;
  v_late integer;
  n      integer := 0;
begin
  if p_weekly then return 0; end if;   -- resumo semanal desligado (decisão de 02/12)
  for r in select distinct tr.organization_id, tr.user_id, tr.scope from triage_recipient tr loop
    if exists (select 1 from triage_digest d where d.organization_id = r.organization_id and d.day = v_day
                and d.kind = 'diario' and d.user_id = r.user_id) then continue; end if;

    select string_agg(format('- %s · %s%s · %s · %s · %s', x.prioridade,
                             coalesce(nullif(x.student_name, ''), 'não identificado'),
                             case when x.room <> '' then ' (' || x.room || ')' else '' end,
                             coalesce(nullif(x.channel, ''), case x.source when 'whatsapp_vila' then 'WhatsApp da Vila' else 'Agenda Edu' end),
                             coalesce(nullif(x.motivo, ''), nullif(array_to_string(x.assunto, ', '), ''), 'ainda sem classificação'),
                             case when x.late then 'ATRASADA'
                                  when x.unanswered then 'sem resposta'
                                  else 'respondida' end),
                      E'\n' order by x.prioridade, x.late desc, x.last_at desc),
           count(*) filter (where x.late)
      into v_list, v_late
      from (select e.*, public.triage_late(e) as late, public.triage_unanswered(e) as unanswered
              from triage_episode e
             where e.organization_id = r.organization_id
               and e.last_at > now() - interval '30 days'
               and case when r.scope = 'direcao' then e.prioridade in ('P0', 'P1')
                        else e.prioridade in ('P0', 'P1', 'P2') and (e.segment is null or e.segment = r.scope) end
               and (public.triage_unanswered(e) or e.last_at > now() - interval '3 days')
             order by e.prioridade, e.last_at desc limit 20) x;

    perform public.whatsapp_enqueue(r.user_id, null, 'triagem_resumo', format(
      E'Resumo da triagem · %s · %s\n%s%s',
      case when r.scope = 'direcao' then 'Direção (P0 e P1)' else public.triage_segment_label(r.scope) || ' (P0 a P2)' end,
      to_char(v_day, 'DD/MM'),
      coalesce(v_list, 'Nada pendente.'),
      case when coalesce(v_late, 0) > 0 then format(E'\n\nAtrasadas: %s', v_late) else '' end));
    insert into triage_digest (organization_id, day, kind, user_id) values (r.organization_id, v_day, 'diario', r.user_id)
      on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end$$;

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
                  from (select * from e where prioridade in ('P0', 'P1', 'P2')
                         order by prioridade, last_family_at desc limit 12) c)
    ) into v_out;
    return v_out;
  end if;

  return jsonb_build_object('erro', 'Ferramenta desconhecida.');
end$$;

-- Recalcula o que já existe com os níveis novos (sem disparar avisos).
update triage_episode e set prioridade = public.triage_priority(e), alerted_p0_at = coalesce(alerted_p0_at, now())
 where e.acao is not null and e.last_at > now() - interval '30 days';

do $$
declare f text;
begin
  foreach f in array array[
    'public.triage_alert(uuid)', 'public.triage_alert_ouvidoria(uuid, text)', 'public.triage_tick()',
    'public.triage_ae_known(text[])', 'public.triage_record_ae(jsonb, jsonb, boolean)', 'public.triage_ae_seen(text[], text)',
    'public.triage_ae_sweep_end(text)', 'public.triage_ae_state_get()', 'public.triage_ae_state_set(jsonb)',
    'public.triage_digests(boolean)', 'public.whatsapp_triage(uuid, text, jsonb)', 'public.triage_mark_test()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end$$;
