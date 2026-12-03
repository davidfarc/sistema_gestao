-- 0077: Banco de Responsáveis (pedido do David, 03/12).
-- Aplicar DEPOIS da 0076. Aditiva e idempotente.
--
-- Um cadastro único de pessoas responsáveis, ligado aos alunos:
--  - guardian: a pessoa (nome, CPF, celular, e-mail). Pode existir sem aluno.
--  - student: o aluno (do ActiveSoft ou de uma matrícula nova, pela Ficha 1).
--  - guardian_student: a ligação, com os papéis daquela pessoa para aquele
--    aluno (vários ao mesmo tempo): pai, mae, legal, financeiro, pedagogico.
--
-- Fontes: a importação do ActiveSoft (student_guardian, 0063) e a Ficha 1
-- enviada. Nada aqui apaga dados: quem sai do ActiveSoft continua no banco.
-- Só o servidor grava (com a checagem de duplicidade); a equipe da Gestão de
-- Vila lê. Quem não tem Gestão de Vila só vê o banco pela busca do servidor.

create table if not exists guardian (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  name            text not null,
  cpf             text not null default '',     -- só dígitos (ou passaporte, como veio)
  phone           text not null default '',     -- "+55DDDNÚMERO"
  email           text not null default '',
  birth           date,
  source          text not null default 'manual' check (source in ('activesoft', 'ficha', 'manual')),
  external_id     text not null default '',     -- id do responsável no ActiveSoft
  notes           text not null default '',
  created_by      uuid references app_user(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  archived_at     timestamptz
);
create unique index if not exists guardian_cpf_uq on guardian (organization_id, cpf) where cpf <> '' and archived_at is null;
create unique index if not exists guardian_ext_uq on guardian (organization_id, external_id) where external_id <> '';
create index if not exists guardian_phone_idx on guardian (organization_id, phone) where phone <> '';
create index if not exists guardian_name_idx on guardian (organization_id, (public.sala_plain(name)));

create table if not exists student (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organization(id),
  name                text not null,
  birth               date,
  room                text not null default '',  -- turma
  activesoft_key      text,                      -- id do aluno no ActiveSoft
  enrollment_child_id uuid references enrollment_child(id) on delete set null,
  status              text not null default 'ativo' check (status in ('ativo', 'matricula', 'inativo')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index if not exists student_activesoft_uq on student (organization_id, activesoft_key) where activesoft_key is not null;
create unique index if not exists student_enrollment_uq on student (enrollment_child_id) where enrollment_child_id is not null;
create index if not exists student_name_idx on student (organization_id, (public.sala_plain(name)));

create table if not exists guardian_student (
  guardian_id     uuid not null references guardian(id) on delete cascade,
  student_id      uuid not null references student(id) on delete cascade,
  organization_id uuid not null references organization(id),
  roles           text[] not null default '{}'
                  check (roles <@ array['pai', 'mae', 'legal', 'financeiro', 'pedagogico']::text[]),
  source_relation text not null default '',     -- como veio da origem ("Filiação 1"…)
  created_at      timestamptz not null default now(),
  primary key (guardian_id, student_id)
);
create index if not exists guardian_student_student_idx on guardian_student (student_id);

-- id do responsável no ActiveSoft, para não depender do nome na sincronização.
alter table student_guardian add column if not exists guardian_key text not null default '';

do $$
declare t text;
begin
  foreach t in array array['guardian', 'student', 'guardian_student'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete on %I from authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (organization_id = public.current_org() and public.has_access(''salas''))', t || '_read', t);
  end loop;
end$$;

-- ── Papéis a partir do texto da origem ──────────────────────────────────────
create or replace function public.guardian_roles_from(p_relation text)
returns text[] language sql immutable as $$
  select case
    when public.sala_plain(p_relation) ~ '^(pai|padrasto)\M' then array['pai']
    when public.sala_plain(p_relation) ~ '^(mae|madrasta)\M' then array['mae']
    when public.sala_plain(p_relation) like '%financ%' then array['financeiro']
    when public.sala_plain(p_relation) like '%pedag%' then array['pedagogico']
    when public.sala_plain(p_relation) like '%legal%' then array['legal']
    else '{}'::text[]
  end
$$;

-- ── Achar ou criar a pessoa ─────────────────────────────────────────────────
-- Ordem: id do ActiveSoft, CPF, e por fim celular + mesmo nome. Celular igual
-- com nome diferente NÃO junta (pode ser o telefone da casa): cria outra pessoa,
-- e a tela mostra como possível duplicidade. Completa o que estiver vazio.
create or replace function public.guardian_upsert(
  p_org uuid, p_name text, p_cpf text, p_phone text, p_email text,
  p_birth date, p_source text, p_external text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id   uuid;
  v_cpf  text := case when regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g') ~ '^\d{11}$'
                      then regexp_replace(p_cpf, '\D', '', 'g') else upper(trim(coalesce(p_cpf, ''))) end;
  v_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if v_name = '' then return null; end if;
  if coalesce(p_external, '') <> '' then
    select id into v_id from guardian where organization_id = p_org and external_id = p_external;
  end if;
  if v_id is null and v_cpf <> '' then
    select id into v_id from guardian where organization_id = p_org and cpf = v_cpf and archived_at is null;
  end if;
  if v_id is null and coalesce(p_phone, '') <> '' then
    select id into v_id from guardian
     where organization_id = p_org and phone = p_phone and archived_at is null
       and public.sala_plain(name) = public.sala_plain(v_name)
     order by created_at limit 1;
  end if;
  if v_id is null and coalesce(p_phone, '') = '' and coalesce(p_email, '') <> '' then
    select id into v_id from guardian
     where organization_id = p_org and lower(email) = lower(p_email) and archived_at is null
       and public.sala_plain(name) = public.sala_plain(v_name)
     order by created_at limit 1;
  end if;

  if v_id is null then
    insert into guardian (organization_id, name, cpf, phone, email, birth, source, external_id)
    values (p_org, v_name, v_cpf, coalesce(p_phone, ''), coalesce(p_email, ''), p_birth, p_source, coalesce(p_external, ''))
    returning id into v_id;
  else
    update guardian set
      cpf         = case when cpf = '' and not exists (select 1 from guardian g2 where g2.organization_id = p_org and g2.cpf = v_cpf and g2.archived_at is null and g2.id <> v_id) then v_cpf else cpf end,
      phone       = case when phone = '' then coalesce(p_phone, '') else phone end,
      email       = case when email = '' then coalesce(p_email, '') else email end,
      birth       = coalesce(birth, p_birth),
      external_id = case when external_id = '' and coalesce(p_external, '') <> '' and not exists (select 1 from guardian g3 where g3.organization_id = p_org and g3.external_id = p_external) then p_external else external_id end,
      updated_at  = now()
    where id = v_id;
  end if;
  return v_id;
end$$;

-- Liga pessoa e aluno somando os papéis (nunca tira papel).
create or replace function public.guardian_link(p_guardian uuid, p_student uuid, p_roles text[], p_relation text default '')
returns void
language sql
security definer
set search_path = public
as $$
  insert into guardian_student (guardian_id, student_id, organization_id, roles, source_relation)
  select p_guardian, p_student, s.organization_id, coalesce(p_roles, '{}'), coalesce(p_relation, '')
    from student s where s.id = p_student and p_guardian is not null
  on conflict (guardian_id, student_id) do update
    set roles = array(select distinct unnest(guardian_student.roles || excluded.roles) order by 1),
        source_relation = case when guardian_student.source_relation = '' then excluded.source_relation else guardian_student.source_relation end
$$;

-- ── Sincronização com o ActiveSoft (chamada depois de cada importação) ──────
create or replace function public.guardian_sync_activesoft(p_org uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare r record; v_student uuid; v_guardian uuid; n integer := 0;
begin
  for r in select * from student_guardian where organization_id = p_org and name <> '' order by student_key, slot loop
    insert into student (organization_id, name, room, activesoft_key, status)
    values (p_org, r.student_name, r.room, r.student_key, 'ativo')
    on conflict (organization_id, activesoft_key) where activesoft_key is not null
    do update set name = excluded.name, room = excluded.room, status = 'ativo', updated_at = now()
    returning id into v_student;

    v_guardian := public.guardian_upsert(p_org, r.name, '', r.phone, r.email, null, 'activesoft', r.guardian_key);
    perform public.guardian_link(v_guardian, v_student, public.guardian_roles_from(r.relation), r.relation);
    n := n + 1;
  end loop;
  -- Aluno do ActiveSoft que saiu da lista atual fica inativo (não some).
  update student set status = 'inativo', updated_at = now()
   where organization_id = p_org and activesoft_key is not null and status = 'ativo'
     and not exists (select 1 from student_guardian g where g.organization_id = p_org and g.student_key = student.activesoft_key);
  return n;
end$$;

-- ── Busca (tela e autocompletar) ────────────────────────────────────────────
-- Palavras do nome (sem acento) ou dígitos do celular/CPF (4 ou mais).
-- Devolve a pessoa com os alunos e papéis. O servidor decide o que mostrar.
create or replace function public.guardian_search(p_org uuid, p_q text, p_role text default '', p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select array(select w from unnest(regexp_split_to_array(public.sala_plain(trim(coalesce(p_q, ''))), '\s+')) w where length(w) > 1) as words,
           regexp_replace(coalesce(p_q, ''), '\D', '', 'g') as digits
  )
  select coalesce(jsonb_agg(x.j order by x.name), '[]'::jsonb) from (
    select g.name, jsonb_build_object(
             'id', g.id, 'name', g.name, 'cpf', g.cpf, 'phone', g.phone, 'email', g.email,
             'source', g.source, 'notes', g.notes,
             'students', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', s.id, 'name', s.name, 'room', s.room, 'status', s.status,
                 'roles', gs.roles, 'relation', gs.source_relation) order by s.name)
               from guardian_student gs join student s on s.id = gs.student_id
              where gs.guardian_id = g.id), '[]'::jsonb)) as j
      from guardian g, q
     where g.organization_id = p_org and g.archived_at is null
       and (coalesce(p_role, '') = '' or exists (select 1 from guardian_student gs where gs.guardian_id = g.id and p_role = any (gs.roles)))
       and (
         (coalesce(array_length(q.words, 1), 0) = 0 and length(q.digits) < 4)
         or (length(q.digits) >= 4 and (g.phone like '%' || q.digits || '%' or g.cpf like '%' || q.digits || '%'))
         or (coalesce(array_length(q.words, 1), 0) > 0
             and not exists (select 1 from unnest(q.words) w where public.sala_plain(g.name) not like '%' || w || '%'))
         or (coalesce(array_length(q.words, 1), 0) > 0
             and exists (select 1 from guardian_student gs join student s on s.id = gs.student_id where gs.guardian_id = g.id
                          and not exists (select 1 from unnest(q.words) w where public.sala_plain(s.name) not like '%' || w || '%')))
       )
     order by g.name
     limit greatest(1, least(coalesce(p_limit, 50), 500))
  ) x
$$;

-- Alunos (para ligar um responsável).
create or replace function public.student_search(p_org uuid, p_q text, p_limit integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select array(select w from unnest(regexp_split_to_array(public.sala_plain(trim(coalesce(p_q, ''))), '\s+')) w where length(w) > 1) as words
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'room', s.room, 'status', s.status) order by s.name), '[]'::jsonb)
    from (select s.* from student s, q
           where s.organization_id = p_org and coalesce(array_length(q.words, 1), 0) > 0
             and not exists (select 1 from unnest(q.words) w where public.sala_plain(s.name) not like '%' || w || '%')
           order by s.status <> 'ativo', s.name limit greatest(1, least(coalesce(p_limit, 20), 100))) s
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.guardian_search(uuid, text, text, integer)',
    'public.student_search(uuid, text, integer)',
    'public.guardian_upsert(uuid, text, text, text, text, date, text, text)',
    'public.guardian_link(uuid, uuid, text[], text)',
    'public.guardian_sync_activesoft(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end$$;

-- Carga inicial com o que já veio do ActiveSoft.
select public.guardian_sync_activesoft(o.id) from organization o
 where exists (select 1 from student_guardian g where g.organization_id = o.id);
