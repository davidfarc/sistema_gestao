-- 0078: Quadro de Matrículas (pedido do David, 03/12).
-- Aplicar DEPOIS da 0077. Aditiva e idempotente.
--
-- Um processo (card) por aluno em matrícula: cada filho de uma família
-- (enrollment_child) ganha o seu, automaticamente.
--  - stage: a coluna do quadro (fichas, documentos, pagamento, anamnese,
--    devolutiva, concluido). A ordem e as tarefas de cada etapa ficam no código.
--  - tasks: situação de cada tarefa, {"pagamento": {"s": "feito", "at": …, "by": "Nome"}}.
--    Sem chave = pendente; "na" = não se aplica. As fichas vêm de enrollment_child.submitted.
-- As etapas não são lineares: a equipe move o card à mão para qualquer coluna;
-- a automação só marca tarefas e empurra o card para frente.
-- Só o servidor grava; leem quem acessa Novos alunos ou a Gestão de Vila.

create table if not exists enrollment_process (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  family_id       uuid not null references enrollment_family(id) on delete cascade,
  child_id        uuid not null unique references enrollment_child(id) on delete cascade,
  stage           text not null default 'fichas',
  tasks           jsonb not null default '{}'::jsonb,
  drive_folder_id text not null default '',          -- pasta do aluno no Google Drive
  moved_at        timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz
);
create index if not exists enrollment_process_org_idx on enrollment_process (organization_id, stage) where archived_at is null;

alter table enrollment_process enable row level security;
alter table enrollment_process force row level security;
revoke all on enrollment_process from anon;
revoke insert, update, delete on enrollment_process from authenticated;
grant select on enrollment_process to authenticated;
drop policy if exists enrollment_process_read on enrollment_process;
create policy enrollment_process_read on enrollment_process for select to authenticated
  using (organization_id = public.current_org() and (public.has_access('novos') or public.has_access('salas')));

-- Equipe das matrículas também lê fichas e histórico (antes só Gestão de Vila).
drop policy if exists enrollment_family_read on enrollment_family;
create policy enrollment_family_read on enrollment_family for select to authenticated
  using (public.has_access('salas') or public.has_access('novos'));
drop policy if exists enrollment_child_read on enrollment_child;
create policy enrollment_child_read on enrollment_child for select to authenticated
  using (public.has_access('salas') or public.has_access('novos'));
drop policy if exists enrollment_edit_log_read on enrollment_edit_log;
create policy enrollment_edit_log_read on enrollment_edit_log for select to authenticated
  using (public.has_access('salas') or public.has_access('novos'));

-- Cada filho novo ganha o seu card.
create or replace function public.enrollment_process_on_child()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into enrollment_process (organization_id, family_id, child_id)
  values (new.organization_id, new.family_id, new.id)
  on conflict (child_id) do nothing;
  return new;
end$$;
revoke all on function public.enrollment_process_on_child() from public, anon, authenticated;

drop trigger if exists enrollment_process_on_child on enrollment_child;
create trigger enrollment_process_on_child after insert on enrollment_child
  for each row execute function public.enrollment_process_on_child();

-- Os filhos que já existem.
insert into enrollment_process (organization_id, family_id, child_id)
select c.organization_id, c.family_id, c.id from enrollment_child c
on conflict (child_id) do nothing;
