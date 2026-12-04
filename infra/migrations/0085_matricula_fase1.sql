-- 0085_matricula_fase1.sql — Matrícula, Fase 1. Aditiva e idempotente.
-- Aplicar junto com a publicação da Fase 1.
--
-- 1) Pipeline "Matrículas" sem a coluna Pagamento.
-- A 1ª mensalidade deixou de ser uma etapa: ela vira um selo no card
-- ("1ª mensalidade pendente", calculado pelo app) e a anamnese abre quando a
-- tarefa "Contrato" é marcada.
--  - Matrículas na etapa 'pagamento' vão para 'anamnese' (o gatilho da 0080
--    move os cards junto).
--  - Cards que ainda estejam na coluna Pagamento vão para a coluna Anamnese.
--  - A coluna Pagamento é apagada; se algo ainda apontar para ela (histórico,
--    regra), ela é só arquivada e some do quadro.
--  - enrollment_board() passa a criar o pipeline sem Pagamento.

update enrollment_process set stage = 'anamnese', moved_at = now(), updated_at = now()
 where stage = 'pagamento';

do $$
declare
  r record;
  v_dest uuid;
begin
  for r in select s.id, s.board_id from stage s where s.system_key = 'pagamento' loop
    select id into v_dest from stage where board_id = r.board_id and system_key = 'anamnese';
    if v_dest is not null then
      update card set stage_id = v_dest, stage_entered_at = now() where stage_id = r.id;
    end if;
    begin
      delete from stage where id = r.id;
    exception when foreign_key_violation then
      update stage set archived_at = coalesce(archived_at, now()), system_key = null,
                       name = name || ' (antiga)'
       where id = r.id;
    end;
  end loop;
end$$;

create or replace function public.enrollment_board(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_board uuid;
begin
  select id into v_board from board where organization_id = p_org and system_kind = 'matriculas';
  if v_board is not null then return v_board; end if;

  insert into board (organization_id, name, system_kind, my_tasks)
  values (p_org, 'Matrículas', 'matriculas', true)
  on conflict do nothing
  returning id into v_board;
  if v_board is null then
    select id into v_board from board where organization_id = p_org and system_kind = 'matriculas';
    return v_board;
  end if;

  insert into stage (organization_id, board_id, name, position, category, system_key)
  select p_org, v_board, s.name, s.pos, s.cat, s.key
  from (values
    ('negociacao', 'Negociação', 0, 'backlog'),
    ('documentos', 'Documentos', 1, 'in_progress'),
    ('fichas',     'Fichas',     2, 'in_progress'),
    ('contrato',   'Contrato',   3, 'in_progress'),
    ('anamnese',   'Anamnese',   4, 'in_progress'),
    ('sondagem',   'Sondagem',   5, 'in_progress'),
    ('devolutiva', 'Devolutiva', 6, 'review'),
    ('concluido',  'Concluído',  7, 'done')
  ) as s(key, name, pos, cat);

  insert into board_member (board_id, user_id)
  select distinct v_board, u.id
  from app_user u
  where u.organization_id = p_org and u.archived_at is null
    and (exists (select 1 from user_role ur join role r on r.id = ur.role_id
                 where ur.user_id = u.id and (r.permissions ? 'novos:access' or r.permissions ? 'novos:manage'))
         or exists (select 1 from user_grant g where g.user_id = u.id and g.key = 'novos'))
  on conflict do nothing;

  return v_board;
end$$;
revoke all on function public.enrollment_board(uuid) from public, anon, authenticated;

-- 2) WhatsApp automático para a família (fila da matrícula).
--  - Novos usos de template: início da matrícula, anamnese liberada,
--    devolutiva liberada, agendamento confirmado e lembrete do agendamento.
--  - enrollment_message: cada mensagem planejada para uma matrícula, com a hora
--    de sair. A rotina de 5 em 5 minutos planeja e envia; a "chave" impede repetir.
--  - enrollment_message_setting: liga e desliga a fila por organização. Começa
--    DESLIGADA; ao ligar, só valem etapas concluídas dali em diante (as
--    matrículas antigas não recebem uma enxurrada de mensagens).

alter table wa_template_use drop constraint if exists wa_template_use_purpose_check;
alter table wa_template_use add constraint wa_template_use_purpose_check check (purpose in (
  'ficha_cadastro', 'ficha_estudante', 'pesquisa_reuniao', 'matricula_inicio',
  'anamnese_liberada', 'devolutiva_liberada', 'agendamento_confirmado', 'agendamento_lembrete'));

create table if not exists enrollment_message (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  process_id      uuid not null references enrollment_process(id) on delete cascade,
  purpose         text not null,
  key             text not null unique,             -- impede mandar a mesma mensagem duas vezes
  due_at          timestamptz not null,
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'pendente'
                    check (status in ('pendente', 'enviada', 'cancelada', 'ignorada', 'erro')),
  note            text,                              -- motivo de ignorada, cancelada ou erro
  attempts        integer not null default 0,
  sent_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists enrollment_message_due_idx on enrollment_message (due_at) where status = 'pendente';
create index if not exists enrollment_message_process_idx on enrollment_message (process_id, created_at desc);

create table if not exists enrollment_message_setting (
  organization_id uuid primary key references organization(id),
  enabled         boolean not null default false,
  started_at      timestamptz,
  updated_at      timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['enrollment_message', 'enrollment_message_setting'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end$$;
