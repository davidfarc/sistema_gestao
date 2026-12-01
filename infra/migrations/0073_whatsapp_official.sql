-- ============================================================================
-- 0073_whatsapp_official.sql — Envio pela API oficial do WhatsApp (Meta)
--
-- Mensagens para quem ainda não falou com a escola (fichas de matrícula,
-- pesquisa pós-reunião) saem pelo número oficial, com templates aprovados pela
-- Meta. Cadastro dos templates em Configurações → WhatsApp oficial.
--   - wa_template: espelho dos templates da conta (nome, texto, botão, situação);
--   - wa_template_use: qual template cada envio do sistema usa, e de onde vem
--     cada variável;
--   - wa_send_log: cada envio, com o id da Meta ou o motivo da recusa.
-- A pesquisa pós-reunião passa a sair pela Meta quando tiver template escolhido.
-- Só o servidor lê e grava. Aditiva e idempotente. Aplicar DEPOIS da 0063.
-- ============================================================================

create table if not exists wa_template (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  name            text not null,                     -- nome na Meta (minúsculas e _)
  language        text not null default 'pt_BR',
  category        text not null default 'UTILITY',   -- UTILITY | MARKETING
  purpose         text,                              -- ficha_cadastro | ficha_estudante | pesquisa_reuniao
  body            text not null,                     -- com {{1}}, {{2}}…
  variables       jsonb not null default '[]'::jsonb, -- fonte de cada {{n}}, na ordem
  button_text     text not null default '',
  meta_id         text,
  status          text not null default 'RASCUNHO',  -- RASCUNHO | PENDING | APPROVED | REJECTED | …
  rejected_reason text,
  created_by      uuid references app_user(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, name, language)
);

create table if not exists wa_template_use (
  organization_id uuid not null references organization(id),
  purpose         text not null check (purpose in ('ficha_cadastro', 'ficha_estudante', 'pesquisa_reuniao')),
  template_id     uuid not null references wa_template(id) on delete cascade,
  primary key (organization_id, purpose)
);

create table if not exists wa_send_log (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  purpose         text not null,
  template_name   text not null,
  to_phone        text not null,
  family_id       uuid references enrollment_family(id) on delete set null,
  card_id         uuid references card(id) on delete set null,
  meta_message_id text,
  error           text,
  sent_by         uuid references app_user(id),
  created_at      timestamptz not null default now()
);
create index if not exists wa_send_log_family_idx on wa_send_log (family_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['wa_template', 'wa_template_use', 'wa_send_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end$$;

create or replace function public.whatsapp_survey(p_user uuid, p_tool text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  args    jsonb := coalesce(p_args, '{}'::jsonb);
  s       record;
  v_num   bigint;
  v_phone text;
  v_token text;
  v_list  jsonb;
  v_words text[];
begin
  if not exists (select 1 from app_user where id = p_user and archived_at is null and is_internal) then
    return jsonb_build_object('erro', 'Pessoa não encontrada.');
  end if;

  if p_tool = 'pesquisas_pendentes' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'numero', c.number, 'pipeline', b.name, 'pipeline_id', b.id, 'reuniao', c.title,
             'participante', m.participant, 'telefone', nullif(m.phone, ''),
             'desde', to_char(m.created_at at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'))
             order by m.created_at), '[]'::jsonb)
      into v_list
      from meeting_survey m join card c on c.id = m.card_id join board b on b.id = c.board_id
     where m.status = 'confirmar' and c.archived_at is null
       and coalesce(b.survey_config->'confirmer_ids', '[]'::jsonb) ? p_user::text;
    return jsonb_build_object('pendentes', v_list);
  end if;

  -- Responsáveis do aluno (importados do ActiveSoft), para preencher o card da reunião.
  if p_tool = 'buscar_responsaveis' then
    v_words := array(select w from unnest(regexp_split_to_array(public.sala_plain(args->>'aluno'), '\s+')) w where length(w) > 1);
    if coalesce(array_length(v_words, 1), 0) = 0 then
      return jsonb_build_object('erro', 'Diga o nome do aluno.');
    end if;
    select coalesce(jsonb_agg(x.j order by x.score desc, x.nome), '[]'::jsonb) into v_list from (
      select g.student_name as nome,
             (select count(*) from unnest(v_words) w where public.sala_plain(g.student_name) like '%' || w || '%')
               + case when coalesce(args->>'turma', '') <> ''
                       and public.sala_room_key(g.room) = public.sala_room_key(args->>'turma') then 1 else 0 end as score,
             jsonb_build_object('aluno', g.student_name, 'turma', g.room,
               'responsaveis', jsonb_agg(jsonb_build_object(
                 'responsavel', g.slot, 'nome', g.name, 'parentesco', nullif(g.relation, ''),
                 'telefone', nullif(g.phone, '')) order by g.slot)) as j
        from student_guardian g
       where g.organization_id = (select organization_id from app_user where id = p_user)
       group by g.student_key, g.student_name, g.room
      having (select count(*) from unnest(v_words) w where public.sala_plain(g.student_name) like '%' || w || '%')
             >= greatest(1, ceil(array_length(v_words, 1) * 0.6))
       order by 2 desc limit 5) x;
    if jsonb_array_length(v_list) = 0 and not exists (select 1 from student_guardian) then
      return jsonb_build_object('erro', 'O cadastro de responsáveis ainda não foi importado do ActiveSoft. Peça o nome e o telefone à pessoa.');
    end if;
    return jsonb_build_object('alunos', v_list);
  end if;

  if p_tool = 'confirmar_telefone' then
    v_num := nullif(regexp_replace(coalesce(args->>'numero', ''), '\D', '', 'g'), '')::bigint;
    select m.*, c.number, c.board_id, c.title, b.name as board_name, b.survey_config as cfg
      into s
      from meeting_survey m join card c on c.id = m.card_id join board b on b.id = c.board_id
     where m.status = 'confirmar' and c.number = v_num and c.archived_at is null
       and coalesce(b.survey_config->'confirmer_ids', '[]'::jsonb) ? p_user::text
       and (coalesce(args->>'pipeline_id', '') = '' or b.id::text = args->>'pipeline_id')
     order by m.created_at desc limit 1;
    if s.id is null then
      return jsonb_build_object('erro', 'Não achei pesquisa a confirmar com esse número de reunião para você.');
    end if;

    v_phone := coalesce(nullif(public.survey_phone(args->>'telefone'), ''), s.phone);
    if v_phone !~ '^\+[1-9][0-9]{11,13}$' then
      return jsonb_build_object('erro', 'Telefone inválido. Peça o número com DDD, por exemplo (81) 99999-0000.');
    end if;
    if coalesce((args->>'confirmado_pela_pessoa')::boolean, false) is not true then
      return jsonb_build_object('erro', 'Antes, mostre o telefone à pessoa e peça a confirmação.');
    end if;

    -- Corrigido: o card passa a ter o número certo.
    if v_phone <> s.phone and s.cfg->>'phone_field_id' is not null then
      if (select type from field_definition where id = (s.cfg->>'phone_field_id')::uuid) = 'number' then
        insert into field_value (field_definition_id, card_id, organization_id, value_number)
        values ((s.cfg->>'phone_field_id')::uuid, s.card_id, s.organization_id, ltrim(v_phone, '+')::numeric)
        on conflict (field_definition_id, card_id) do update set value_number = excluded.value_number;
      else
        insert into field_value (field_definition_id, card_id, organization_id, value_text)
        values ((s.cfg->>'phone_field_id')::uuid, s.card_id, s.organization_id, v_phone)
        on conflict (field_definition_id, card_id) do update set value_text = excluded.value_text;
      end if;
    end if;

    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    update meeting_survey
       set phone = v_phone, status = 'enviada', token = v_token,
           confirmed_by = p_user, confirmed_at = now(), sent_at = now()
     where id = s.id;

    -- Com template da Meta escolhido para a pesquisa, quem envia é o site, pela
    -- API oficial (depois que o card avança). Sem ele, sai pelo número do Luix.
    -- %APP_URL% é trocado pelo endereço do site na hora do envio (Worker).
    if not exists (select 1 from wa_template_use where organization_id = s.organization_id and purpose = 'pesquisa_reuniao') then
      insert into whatsapp_outbox (organization_id, user_id, card_id, kind, phone, body)
      values (s.organization_id, null, s.card_id, 'pesquisa', v_phone, format(
        E'Olá, %s! Obrigado pela reunião com a escola Eccoprime (%s).\nSua opinião nos ajuda a melhorar: pode responder a uma pesquisa rápida, de 1 minuto?\n%%APP_URL%%/pesquisa/%s',
        split_part(s.participant, ' ', 1), s.board_name, v_token));
    end if;

    insert into comment (organization_id, card_id, author_id, body)
    values (s.organization_id, s.card_id, p_user,
            format('Telefone %s confirmado pelo WhatsApp; pesquisa de satisfação enviada.', v_phone));

    return jsonb_build_object('ok', true, 'numero', s.number, 'card_id', s.card_id,
                              'participante', s.participant, 'telefone', v_phone,
                              'etapa_aguardando', s.cfg->>'waiting_stage_id');
  end if;

  return jsonb_build_object('erro', 'Ferramenta desconhecida.');
end$$;

revoke all on function public.whatsapp_survey(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.whatsapp_survey(uuid, text, jsonb) to service_role;
