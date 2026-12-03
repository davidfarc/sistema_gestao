-- 0076: histórico de edições das fichas de matrícula (pedido do David, 03/12).
-- Aplicar DEPOIS da 0072. Aditiva e idempotente.
--
-- Cada linha diz QUEM mexeu (a família pelo link, ou um usuário da equipe com
-- nome), QUANDO e QUAIS CAMPOS. Mudanças seguidas da mesma pessoa na mesma
-- ficha (até 30 minutos de intervalo) viram uma linha só, com a soma dos campos.
-- Guarda só os NOMES dos campos, nunca os valores (dados de saúde ficam fora do log).
-- Só o servidor grava; a equipe com acesso à Gestão de Vila lê.

create table if not exists enrollment_edit_log (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  family_id       uuid not null references enrollment_family(id) on delete cascade,
  child_id        uuid references enrollment_child(id) on delete cascade,
  form_id         text not null,                         -- cadastro_matricula | ficha_estudante
  action          text not null check (action in ('criacao', 'edicao', 'envio', 'novo_filho')),
  editor_kind     text not null check (editor_kind in ('familia', 'equipe', 'sistema')),
  editor_user_id  uuid references app_user(id) on delete set null,
  editor_name     text not null default '',              -- nome na hora da edição (fica mesmo se o usuário sair)
  fields          text[] not null default '{}',
  started_at      timestamptz not null default now(),
  at              timestamptz not null default now()
);
create index if not exists enrollment_edit_log_family_idx on enrollment_edit_log (family_id, at desc);

alter table enrollment_edit_log enable row level security;
alter table enrollment_edit_log force row level security;
revoke all on enrollment_edit_log from anon;
revoke insert, update, delete on enrollment_edit_log from authenticated;
grant select on enrollment_edit_log to authenticated;

drop policy if exists enrollment_edit_log_read on enrollment_edit_log;
create policy enrollment_edit_log_read on enrollment_edit_log for select to authenticated
  using (public.has_access('salas'));
