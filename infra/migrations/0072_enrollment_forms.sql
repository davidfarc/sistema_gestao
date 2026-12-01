-- ============================================================================
-- 0072_enrollment_forms.sql — Fichas de matrícula (Ficha 1: Cadastro de Matrícula)
--
-- A família recebe UM link (código longo, com prazo) e preenche pelo celular.
--   - enrollment_family: o link e os dados da FAMÍLIA (endereço, mãe, pai,
--     responsável financeiro, guarda), preenchidos uma vez para todos os filhos;
--   - enrollment_child: um por filho, com os dados da CRIANÇA de cada ficha.
-- As respostas ficam em jsonb, na chave de cada ficha ("cadastro_matricula",
-- depois "ficha_estudante"); a definição das perguntas fica no código do site.
-- Quem vê dentro da escola: quem tem acesso à Gestão de Vila. Escrita só pelo
-- servidor (link da família ou equipe). Documentos num bucket PRIVADO.
-- Aditiva e idempotente.
-- ============================================================================

create table if not exists enrollment_family (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  label           text not null default '',          -- como a equipe identifica (ex.: "Família Arcoverde")
  token           text not null unique,               -- 64 caracteres, só no link
  expires_at      timestamptz not null,
  data            jsonb not null default '{}'::jsonb, -- respostas de nível família
  card_id         uuid references card(id) on delete set null,
  created_by      uuid references app_user(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists enrollment_child (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  family_id       uuid not null references enrollment_family(id) on delete cascade,
  position        integer not null default 0,
  data            jsonb not null default '{}'::jsonb, -- {"cadastro_matricula": {...}, "ficha_estudante": {...}}
  submitted       jsonb not null default '{}'::jsonb, -- {"cadastro_matricula": "2026-12-02T10:00:00Z", ...}
  card_id         uuid references card(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists enrollment_child_family_idx on enrollment_child (family_id, position);

do $$
declare t text;
begin
  foreach t in array array['enrollment_family', 'enrollment_child'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete on %I from authenticated', t);
    execute format('grant select on %I to authenticated', t);
  end loop;
end$$;

drop policy if exists enrollment_family_read on enrollment_family;
create policy enrollment_family_read on enrollment_family for select to authenticated
  using (public.has_access('salas'));
drop policy if exists enrollment_child_read on enrollment_child;
create policy enrollment_child_read on enrollment_child for select to authenticated
  using (public.has_access('salas'));

-- Documentos (ex.: decisão judicial): bucket PRIVADO. Upload e leitura só pelo
-- servidor (chave de serviço), com link temporário para a equipe.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('enrollment-docs', 'enrollment-docs', false, 10485760,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
