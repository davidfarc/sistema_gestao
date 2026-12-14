-- 0094_busca_ativa_psicologia.sql — Busca ativa da psicologia. Aditiva e idempotente.
--
-- Protocolo: a psicóloga ou a coordenação inicia a busca ativa de um aluno e
-- precisa conseguir 5 contatos com ele ou a família (idealmente em 5 dias
-- seguidos). Contato que não deu certo (ligação não atendida) fica registrado,
-- mas não conta. Fecha no 5º contato ou antes, com um motivo.
--
-- Dados sensíveis: só quem tem o acesso "psicologia" (Usuários → Acessos, ou a
-- permissão psicologia:access no papel). As tabelas não têm leitura pela
-- sessão: tudo passa pelo servidor, que confere o acesso.

-- Novo acesso pontual: 'psicologia'.
alter table user_grant drop constraint if exists user_grant_key_check;
alter table user_grant add constraint user_grant_key_check check (key in ('salas', 'novos', 'psicologia'));

create table if not exists psy_busca (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  student_id      text not null,            -- id do aluno na Gestão de Vila (ActiveSoft)
  student_name    text not null,
  room_name       text not null default '',
  started_by      uuid references app_user(id) on delete set null,
  started_at      timestamptz not null default now(),
  closed_at       timestamptz,
  closed_by       uuid references app_user(id) on delete set null,
  close_reason    text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- Uma busca aberta por aluno.
create unique index if not exists psy_busca_aberta_uq on psy_busca (organization_id, student_id) where closed_at is null;
create index if not exists psy_busca_org_idx on psy_busca (organization_id, started_at desc);

create table if not exists psy_busca_contato (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  busca_id        uuid not null references psy_busca(id) on delete cascade,
  contact_date    date not null,
  channel         text not null check (channel in ('ligacao', 'whatsapp', 'agenda_edu', 'presencial', 'outro')),
  with_whom       text not null default '',  -- aluno, mãe, pai…
  reached         boolean not null,          -- conseguiu falar? só estes contam
  note            text not null default '',
  created_by      uuid references app_user(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists psy_busca_contato_idx on psy_busca_contato (busca_id, contact_date);

alter table psy_busca enable row level security;
alter table psy_busca force row level security;
alter table psy_busca_contato enable row level security;
alter table psy_busca_contato force row level security;
revoke all on psy_busca, psy_busca_contato from anon, authenticated;

-- As psicólogas ativas da Central de Agendamentos já recebem o acesso.
insert into user_grant (user_id, organization_id, key)
select u.id, u.organization_id, 'psicologia'
  from anamnese."Psychologist" p
  join app_user u on lower(u.email) = lower(p.email)
 where p.active and p."deletedAt" is null and u.archived_at is null and u.is_internal
on conflict do nothing;

-- Conferência: quem tem o acesso pontual à psicologia.
select u.name, u.email
  from user_grant g join app_user u on u.id = g.user_id
 where g.key = 'psicologia'
 order by u.name;
