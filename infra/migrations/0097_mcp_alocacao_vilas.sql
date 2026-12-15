-- 0097_mcp_alocacao_vilas.sql — MCP: alocação de assistentes, professores e
-- funcionários nas turmas da Gestão de Vila, para o rateio da DRE gerencial.
--
-- Nova ferramenta `alocacao_vilas` no mcp_call (o resto da função é igual à
-- 0048). Horas semanais = (fim − início) × dias da semana de cada alocação;
-- "parcela" = fração das horas semanais da pessoa naquela turma (base do
-- rateio do custo da pessoa). Exige salas:manage ou user:manage.
-- Idempotente.

-- Coleções do estado da Vila vêm como array OU objeto (herança do RTDB).
create or replace function public.report_jsonb_items(j jsonb)
returns setof jsonb
language sql
immutable
as $$
  select e from jsonb_array_elements(case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end) e
   where jsonb_typeof(e) = 'object'
  union all
  select v from jsonb_each(case when jsonb_typeof(j) = 'object' then j else '{}'::jsonb end) x(k, v)
   where jsonb_typeof(v) = 'object'
$$;

-- "07:30" → minutos desde meia-noite (null se inválido).
create or replace function public.report_hhmm(t text)
returns integer
language sql
immutable
as $$
  select case when t ~ '^\s*\d{1,2}:\d{2}\s*$'
              then split_part(trim(t), ':', 1)::integer * 60 + split_part(trim(t), ':', 2)::integer end
$$;

create or replace function public.report_vila_allocation(p_vila text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with st as (
    select state from sala_state where organization_id = public.current_org()
  ),
  rooms as (
    select r->>'id' as id, coalesce(nullif(r->>'name', ''), 'Sem nome') as name,
           coalesce(nullif(r->>'segmento', ''), 'vila1') as vila
      from st, public.report_jsonb_items(st.state->'rooms') r
  ),
  types as (
    select t->>'id' as id, coalesce(nullif(t->>'label', ''), t->>'id') as label
      from st, public.report_jsonb_items(st.state->'staffTypes') t
  ),
  adults as (
    select a->>'id' as id, coalesce(nullif(a->>'name', ''), 'Sem nome') as name,
           coalesce((select label from types where types.id = a->>'type'), nullif(a->>'type', ''), 'Sem função') as funcao,
           coalesce(nullif(a->>'segmento', ''), 'vila1') as vila,
           case when a->'leave'->>'from' is not null
                 and (a->'leave'->>'from')::date <= (now() at time zone 'America/Recife')::date
                 and (a->'leave'->>'until' is null or (a->'leave'->>'until')::date > (now() at time zone 'America/Recife')::date)
                then concat_ws(' ', a->'leave'->>'reason', 'desde ' || to_char((a->'leave'->>'from')::date, 'DD/MM/YYYY'),
                               'até ' || to_char((a->'leave'->>'until')::date, 'DD/MM/YYYY'))
           end as afastamento,
           a->'assignments' as assignments
      from st, public.report_jsonb_items(st.state->'adults') a
  ),
  asg as (
    select ad.id as adult_id, x->>'roomId' as room_id, x->>'start' as inicio, x->>'end' as fim,
           case when jsonb_typeof(x->'days') = 'array' then (select array_agg(d order by n) from jsonb_array_elements_text(x->'days') with ordinality as dd(d, n)) end as dias,
           greatest(coalesce(public.report_hhmm(x->>'end') - public.report_hhmm(x->>'start'), 0), 0) as minutos,
           case when jsonb_typeof(x->'days') = 'array' then jsonb_array_length(x->'days') else 5 end as ndias
      from adults ad, public.report_jsonb_items(ad.assignments) x
  ),
  lines as (
    select a.adult_id, a.room_id,
           coalesce(r.name, 'Sala removida') as turma, coalesce(r.vila, 'desconhecida') as vila_turma,
           a.inicio, a.fim, a.dias,
           round(a.minutos * a.ndias / 60.0, 2) as horas
      from asg a left join rooms r on r.id = a.room_id
  ),
  per_adult as (
    select adult_id, sum(horas) as total from lines group by adult_id
  ),
  full_lines as (
    select l.*, ad.name, ad.funcao, ad.vila as vila_pessoa, ad.afastamento,
           case when pa.total > 0 then round(l.horas / pa.total, 4) else 0 end as parcela
      from lines l join adults ad on ad.id = l.adult_id join per_adult pa on pa.adult_id = l.adult_id
     where p_vila is null or l.vila_turma = p_vila
  )
  select jsonb_build_object(
    'vila', coalesce(p_vila, 'todas'),
    'como_ler', 'horas_semanais = (fim - início) × dias da semana de cada alocação (sem dias informados = 5). parcela = fração das horas semanais da pessoa naquela turma, considerando TODAS as turmas dela; use parcela × custo da pessoa para ratear. Afastamento é o que está em vigor hoje.',
    'turmas', coalesce((
      select jsonb_agg(t order by t->>'vila', t->>'turma') from (
        select jsonb_build_object(
                 'turma', turma, 'vila', vila_turma,
                 'horas_semanais', sum(horas),
                 'horas_por_funcao', (select jsonb_object_agg(funcao, h) from (
                     select f2.funcao, sum(f2.horas) h from full_lines f2
                      where f2.turma = f.turma and f2.vila_turma = f.vila_turma group by f2.funcao) z),
                 'pessoas', jsonb_agg(jsonb_build_object(
                     'nome', name, 'funcao', funcao, 'inicio', inicio, 'fim', fim, 'dias', dias,
                     'horas_semanais', horas, 'parcela', parcela, 'afastamento', afastamento)
                   order by funcao, name)) t
          from full_lines f group by turma, vila_turma) q), '[]'::jsonb),
    'pessoas', coalesce((
      select jsonb_agg(p order by p->>'funcao', p->>'nome') from (
        select jsonb_build_object(
                 'nome', name, 'funcao', funcao, 'vila', vila_pessoa, 'afastamento', afastamento,
                 'horas_semanais_total', (select total from per_adult where per_adult.adult_id = f.adult_id),
                 'alocacoes', jsonb_agg(jsonb_build_object('turma', turma, 'vila', vila_turma,
                                'horas_semanais', horas, 'parcela', parcela) order by turma)) p
          from full_lines f group by adult_id, name, funcao, vila_pessoa, afastamento) q), '[]'::jsonb),
    'sem_alocacao', coalesce((
      select jsonb_agg(jsonb_build_object('nome', ad.name, 'funcao', ad.funcao, 'vila', ad.vila, 'afastamento', ad.afastamento)
                       order by ad.funcao, ad.name)
        from adults ad
       where not exists (select 1 from lines l where l.adult_id = ad.id and l.horas > 0)
         and (p_vila is null or ad.vila = p_vila)), '[]'::jsonb)
  )
$$;

revoke all on function public.report_vila_allocation(text) from public, anon, authenticated;
grant execute on function public.report_vila_allocation(text) to service_role;

-- ── mcp_call com a nova ferramenta ──────────────────────────────────────────
create or replace function public.mcp_call(p_token_hash text, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t        api_token%rowtype;
  args     jsonb := coalesce(p_args, '{}'::jsonb);
  v_from   timestamptz;
  v_to     timestamptz;
  v_days   integer;
  v_board  uuid;
  v_user   uuid;
  v_card   uuid;
  v_txt    text;
  n        integer;
  res      jsonb;
  err      text;
begin
  -- Token válido, não revogado, não vencido, de pessoa ativa.
  select * into t from api_token where token_hash = p_token_hash;
  if not found or t.revoked_at is not null
     or (t.expires_at is not null and t.expires_at < now())
     or not exists (select 1 from app_user u where u.id = t.user_id and u.archived_at is null) then
    return jsonb_build_object('error', jsonb_build_object('code', 'invalid_token',
      'message', 'Token inválido, revogado ou vencido.'));
  end if;

  -- Limite: 60 chamadas por minuto por token.
  select count(*) into n from api_token_call
   where token_id = t.id and created_at > now() - interval '1 minute';
  if n >= 60 then
    return jsonb_build_object('error', jsonb_build_object('code', 'rate_limited',
      'message', 'Muitas consultas em pouco tempo. Aguarde um minuto.'));
  end if;

  -- Daqui em diante, tudo é lido COMO o dono do token (só nesta transação).
  perform set_config('request.jwt.claims',
    json_build_object('sub', t.user_id, 'role', 'authenticated')::text, true);

  if not public.has_permission('report:read') then
    insert into api_token_call (token_id, tool, ok) values (t.id, left(p_tool, 60), false);
    return jsonb_build_object('error', jsonb_build_object('code', 'forbidden',
      'message', 'Sua conta não tem a permissão de relatórios (report:read).'));
  end if;

  -- Período: {"dias": N} (padrão 30, máx. 366) ou {"de": "AAAA-MM-DD", "ate": "AAAA-MM-DD"}.
  begin
    v_days := least(greatest(coalesce((args->>'dias')::integer, 30), 1), 366);
    v_to := coalesce(((args->>'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo', now());
    v_from := coalesce((args->>'de')::date::timestamp at time zone 'America/Sao_Paulo',
                       v_to - make_interval(days => v_days));
  exception when others then
    err := 'Período inválido. Use "dias" (número) ou "de"/"ate" no formato AAAA-MM-DD.';
  end;

  -- Pipeline: id ou parte do nome, entre os que a pessoa enxerga.
  v_txt := nullif(trim(args->>'pipeline'), '');
  if err is null and v_txt is not null then
    select count(*), min(b.id::text)::uuid into n, v_board from board b
     where b.archived_at is null and public.can_see_board(b.id)
       and (b.id::text = v_txt or b.name ilike '%' || v_txt || '%');
    if n = 0 then err := format('Nenhum pipeline com "%s". Use listar_pipelines para ver os nomes.', v_txt);
    elsif n > 1 then
      -- Nome exato desempata.
      select count(*), min(b.id::text)::uuid into n, v_board from board b
       where b.archived_at is null and public.can_see_board(b.id) and lower(b.name) = lower(v_txt);
      if n <> 1 then err := format('Mais de um pipeline combina com "%s". Informe o nome completo.', v_txt); end if;
    end if;
  end if;

  -- Pessoa: id, parte do nome ou e-mail. Ver OUTRA pessoa exige user:manage.
  v_txt := nullif(trim(args->>'usuario'), '');
  if err is null and v_txt is not null then
    select count(*), min(u.id::text)::uuid into n, v_user from app_user u
     where u.organization_id = public.current_org() and u.archived_at is null
       and (u.id::text = v_txt or u.name ilike '%' || v_txt || '%' or u.email ilike v_txt);
    if n = 0 then err := format('Ninguém encontrado com "%s".', v_txt);
    elsif n > 1 then err := format('Mais de uma pessoa combina com "%s". Informe o nome completo.', v_txt);
    end if;
  end if;

  if err is null then
    case p_tool
      when 'listar_pipelines' then
        res := public.report_pipelines();

      when 'resumo_pipeline' then
        if v_board is null then err := 'Informe o pipeline (nome ou parte do nome).';
        else res := public.report_pipeline_summary(v_board, v_from, v_to); end if;

      when 'atividades' then
        if v_user is not null and v_user <> t.user_id and not public.has_permission('user:manage') then
          err := 'Você só pode filtrar as atividades por você mesmo.';
        else
          res := public.report_activity(v_from, v_to, v_board, v_user,
                   coalesce((args->>'limite')::integer, 100),
                   greatest(coalesce((args->>'pular')::integer, 0), 0),
                   coalesce((args->>'agrupar_lotes')::boolean, true));
        end if;

      when 'tempo_por_tarefa' then
        -- Sem `time:read`, a pessoa vê só o próprio tempo (a função filtra).
        if v_user is not null and v_user <> t.user_id and not public.has_permission('time:read') then
          err := 'Você só pode ver o seu próprio tempo.';
        else
          res := public.report_time(v_from, v_to, v_board, v_user);
        end if;

      when 'produtividade_usuario' then
        if public.has_permission('user:manage') then
          res := public.report_user_productivity(v_user, v_from, v_to);
        elsif v_user is not null and v_user <> t.user_id then
          err := 'Você só pode ver os seus próprios números.';
        else
          res := public.report_user_productivity(t.user_id, v_from, v_to);
        end if;

      when 'produtividade_pipeline' then
        res := public.report_pipeline_productivity(v_from, v_to);

      when 'buscar_cards' then
        res := public.report_search_cards(
          nullif(trim(args->>'texto'), ''), v_board, nullif(trim(args->>'etapa'), ''), v_user,
          coalesce((args->>'so_em_aberto')::boolean, false),
          coalesce((args->>'so_atrasados')::boolean, false),
          coalesce((args->>'limite')::integer, 30));

      when 'detalhe_card' then
        v_txt := nullif(trim(args->>'card'), '');
        if v_txt is null then err := 'Informe o card: o id, ou o número (ex.: "#142") junto com o pipeline.';
        elsif v_txt ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          v_card := v_txt::uuid;
        elsif ltrim(v_txt, '#') ~ '^[0-9]+$' then
          select count(*), min(c.id::text)::uuid into n, v_card from public.report_scope_cards() c
           where c.number = ltrim(v_txt, '#')::bigint and (v_board is null or c.board_id = v_board);
          if n = 0 then err := format('Card %s não encontrado.', v_txt);
          elsif n > 1 then err := format('Há mais de um card %s. Informe também o pipeline.', v_txt);
          end if;
        else err := 'Card inválido: use o id ou o número (ex.: "#142").';
        end if;
        if err is null then
          res := public.report_card_detail(v_card);
          if res is null then err := 'Card não encontrado.'; end if;
        end if;

      when 'alocacao_vilas' then
        -- Alocação de pessoas nas turmas da Gestão de Vila (rateio da DRE).
        if not (public.has_permission('salas:manage') or public.has_permission('user:manage')) then
          err := 'Sua conta não tem permissão para ver a alocação das vilas (Gestão de Vila ou Usuários).';
        else
          v_txt := lower(nullif(trim(args->>'vila'), ''));
          if v_txt is not null and v_txt not in ('vila1', 'vila2', '1', '2', 'vila 1', 'vila 2') then
            err := 'Vila inválida: use "vila1" ou "vila2" (ou deixe em branco para as duas).';
          else
            res := public.report_vila_allocation(case when v_txt like '%1' then 'vila1' when v_txt like '%2' then 'vila2' end);
          end if;
        end if;

      else
        err := format('Ferramenta desconhecida: %s', left(p_tool, 60));
    end case;
  end if;

  insert into api_token_call (token_id, tool, ok) values (t.id, left(p_tool, 60), err is null);
  update api_token set last_used_at = now() where id = t.id;

  if err is not null then
    return jsonb_build_object('error', jsonb_build_object('code', 'bad_request', 'message', err));
  end if;
  return jsonb_build_object('result', coalesce(res, 'null'::jsonb));
end$$;

revoke all on function public.mcp_call(text, text, jsonb) from public;
grant execute on function public.mcp_call(text, text, jsonb) to anon, authenticated, service_role;
