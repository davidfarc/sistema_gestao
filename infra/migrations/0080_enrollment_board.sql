-- 0080: o Quadro de Matrículas vira um pipeline em Quadros (pedido do David, 04/12).
-- Aplicar DEPOIS da 0079. Aditiva e idempotente.
--
-- Cada matrícula (enrollment_process) ganha um card comum no pipeline
-- "Matrículas" (um por organização, criado aqui). O card traz tudo o que os
-- outros cards têm (responsável, comentários, prazo, histórico) e, dentro dele,
-- o painel da matrícula (negociação, documentos, fichas, tarefas).
--  - stage.system_key liga cada coluna à etapa da matrícula (negociacao…concluido).
--    Essas colunas não podem ser removidas (o app bloqueia); renomear pode.
--  - Mover o card muda a etapa da matrícula, e o contrário também (gatilhos abaixo).
--  - Arquivar um arquiva o outro.
--  - O título do card acompanha o nome do aluno enquanto ninguém o renomear à mão.
-- Membros iniciais do pipeline: quem tem acesso a "Novos alunos".

alter table board add column if not exists system_kind text;
create unique index if not exists board_system_kind_uq on board (organization_id, system_kind) where system_kind is not null;
alter table stage add column if not exists system_key text;
create unique index if not exists stage_system_key_uq on stage (board_id, system_key) where system_key is not null;
alter table enrollment_process add column if not exists card_id uuid references card(id) on delete set null;
create unique index if not exists enrollment_process_card_uq on enrollment_process (card_id) where card_id is not null;

-- O pipeline "Matrículas" da organização (cria na primeira vez).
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
    ('pagamento',  'Pagamento',  4, 'in_progress'),
    ('anamnese',   'Anamnese',   5, 'in_progress'),
    ('sondagem',   'Sondagem',   6, 'in_progress'),
    ('devolutiva', 'Devolutiva', 7, 'review'),
    ('concluido',  'Concluído',  8, 'done')
  ) as s(key, name, pos, cat);

  -- Quem já trabalha com Novos alunos passa a ver o pipeline.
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

-- Nome que vai no card.
create or replace function public.enrollment_card_title(p_child jsonb, p_family_label text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(btrim(p_child #>> '{cadastro_matricula,aluno_nome}'), ''),
    nullif(btrim(p_child #>> '{ficha_estudante,aluno_nome}'), ''),
    '(aluno sem nome)' || coalesce(' · ' || nullif(btrim(p_family_label), ''), '')
  )
$$;

-- Cada matrícula nova ganha o seu card (antes de gravar, já com o card_id).
create or replace function public.enrollment_process_card()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_board uuid;
  v_stage uuid;
  v_title text;
begin
  if new.card_id is not null then return new; end if;
  v_board := public.enrollment_board(new.organization_id);
  select id into v_stage from stage where board_id = v_board and system_key = new.stage;
  if v_stage is null then
    select id into v_stage from stage where board_id = v_board order by position limit 1;
  end if;
  select public.enrollment_card_title(c.data, f.label) into v_title
  from enrollment_child c join enrollment_family f on f.id = c.family_id
  where c.id = new.child_id;
  insert into card (organization_id, board_id, title, stage_id, position, archived_at)
  values (new.organization_id, v_board, coalesce(v_title, '(aluno sem nome)'), v_stage,
          coalesce((select min(position) from card where stage_id = v_stage), 2000) - 1000,
          new.archived_at)
  returning id into new.card_id;
  return new;
end$$;
revoke all on function public.enrollment_process_card() from public, anon, authenticated;

drop trigger if exists enrollment_process_card on enrollment_process;
create trigger enrollment_process_card before insert on enrollment_process
  for each row execute function public.enrollment_process_card();

-- Matrícula mudou de etapa ou foi arquivada → o card acompanha.
create or replace function public.enrollment_process_sync_card()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stage uuid;
begin
  if new.card_id is null then return new; end if;
  if new.stage is distinct from old.stage then
    select s.id into v_stage from stage s join card c on c.board_id = s.board_id
    where c.id = new.card_id and s.system_key = new.stage;
    if v_stage is not null then
      update card
         set stage_id = v_stage,
             stage_entered_at = now(),
             position = coalesce((select min(position) from card where stage_id = v_stage), 2000) - 1000
       where id = new.card_id and stage_id <> v_stage;
    end if;
  end if;
  if (new.archived_at is null) <> (old.archived_at is null) then
    update card set archived_at = new.archived_at
     where id = new.card_id and (archived_at is null) <> (new.archived_at is null);
  end if;
  return new;
end$$;
revoke all on function public.enrollment_process_sync_card() from public, anon, authenticated;

drop trigger if exists enrollment_process_sync_card on enrollment_process;
create trigger enrollment_process_sync_card after update of stage, archived_at on enrollment_process
  for each row execute function public.enrollment_process_sync_card();

-- Card movido (arrastado no pipeline) ou arquivado → a matrícula acompanha.
create or replace function public.enrollment_card_sync_process()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  if new.stage_id is distinct from old.stage_id then
    select system_key into v_key from stage where id = new.stage_id;
    if v_key is not null then
      update enrollment_process set stage = v_key, moved_at = now(), updated_at = now()
       where card_id = new.id and stage <> v_key;
    end if;
  end if;
  if (new.archived_at is null) <> (old.archived_at is null) then
    update enrollment_process set archived_at = new.archived_at, updated_at = now()
     where card_id = new.id and (archived_at is null) <> (new.archived_at is null);
  end if;
  return new;
end$$;
revoke all on function public.enrollment_card_sync_process() from public, anon, authenticated;

drop trigger if exists enrollment_card_sync_process on card;
create trigger enrollment_card_sync_process after update of stage_id, archived_at on card
  for each row execute function public.enrollment_card_sync_process();

-- O nome do aluno chegou ou mudou → título do card (se ninguém o renomeou à mão).
create or replace function public.enrollment_child_sync_title()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_label text;
  v_old text;
  v_new text;
begin
  select label into v_label from enrollment_family where id = new.family_id;
  v_old := public.enrollment_card_title(old.data, v_label);
  v_new := public.enrollment_card_title(new.data, v_label);
  if v_old is distinct from v_new then
    update card c set title = v_new
      from enrollment_process p
     where p.child_id = new.id and c.id = p.card_id and c.title = v_old;
  end if;
  return new;
end$$;
revoke all on function public.enrollment_child_sync_title() from public, anon, authenticated;

drop trigger if exists enrollment_child_sync_title on enrollment_child;
create trigger enrollment_child_sync_title after update of data on enrollment_child
  for each row execute function public.enrollment_child_sync_title();

-- O pipeline de cada organização e os cards das matrículas que já existem.
select public.enrollment_board(o.id) from organization o;

do $$
declare
  r record;
  v_board uuid;
  v_stage uuid;
  v_card uuid;
begin
  for r in
    select p.id, p.organization_id, p.stage, p.archived_at,
           public.enrollment_card_title(c.data, f.label) as title
    from enrollment_process p
    join enrollment_child c on c.id = p.child_id
    join enrollment_family f on f.id = p.family_id
    where p.card_id is null
    order by p.created_at
  loop
    v_board := public.enrollment_board(r.organization_id);
    select id into v_stage from stage where board_id = v_board and system_key = r.stage;
    if v_stage is null then
      select id into v_stage from stage where board_id = v_board order by position limit 1;
    end if;
    insert into card (organization_id, board_id, title, stage_id, position, archived_at)
    values (r.organization_id, v_board, r.title, v_stage,
            coalesce((select max(position) from card where stage_id = v_stage), 0) + 1000,
            r.archived_at)
    returning id into v_card;
    update enrollment_process set card_id = v_card where id = r.id;
  end loop;
end$$;
