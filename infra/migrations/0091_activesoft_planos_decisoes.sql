-- 0091: decisões da matrícula antes do ActiveSoft (OpenSpec `decisoes-no-inicio-matricula`, 09/12).
-- Aplicar DEPOIS da 0090. Aditiva e idempotente.
--
--  - activesoft_payment_plan: catálogo dos planos de pagamento do ActiveSoft por ano
--    letivo, importado do arquivo .planopagamento exportado do próprio ActiveSoft.
--    A classificação (tipo, segmento, prime, variante, especial) é feita pelo nome.
--  - activesoft_year: dados por ano letivo (1º dia letivo = "Data da primeira presença"
--    do passo 2 da Nova matrícula) e o resumo da última importação.
--  - enrollment_process.decisoes: turma, plano e contrato confirmados pela secretaria
--    na etapa Contrato (com quem e quando).
-- Os dias de Prime, o 12x/13x e o "aluno especial" ficam em enrollment_negotiation.data
-- (jsonb): não precisam de coluna.
-- Só o servidor grava; leem quem acessa Novos alunos ou a Gestão de Vila.

create table if not exists activesoft_payment_plan (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  ano             text not null,
  nome            text not null,
  ativo           boolean not null default true,
  parcelas        integer not null default 0,
  total           numeric(12,2) not null default 0,
  valor_parcela   numeric(12,2) not null default 0,
  tipo            text not null default 'outro' check (tipo in ('anual', 'rematricula', 'oficina', 'outro')),
  segmento        text not null default '' check (segmento in ('', 'infantil', 'fundamental', 'medio')),
  prime           integer check (prime between 0 and 5),
  antecipada      boolean not null default false,
  especial        boolean not null default false,
  created_at      timestamptz not null default now()
);
create unique index if not exists activesoft_payment_plan_uq on activesoft_payment_plan (organization_id, ano, nome);

create table if not exists activesoft_year (
  organization_id uuid not null references organization(id),
  ano             text not null,
  primeiro_dia    date,
  resumo          jsonb not null default '{}'::jsonb,
  importado_em    timestamptz,
  importado_por   text not null default '',
  updated_at      timestamptz not null default now(),
  primary key (organization_id, ano)
);

alter table enrollment_process add column if not exists decisoes jsonb;
alter table enrollment_process add column if not exists decisoes_por text not null default '';
alter table enrollment_process add column if not exists decisoes_em timestamptz;

do $$
declare t text;
begin
  foreach t in array array['activesoft_payment_plan', 'activesoft_year'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke insert, update, delete on %I from authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format(
      'create policy %I on %I for select to authenticated using (organization_id = public.current_org() and (public.has_access(''novos'') or public.has_access(''salas'')))',
      t || '_read', t);
  end loop;
end $$;

-- Troca o catálogo de um ano inteiro numa transação só.
create or replace function public.activesoft_plans_replace(
  p_org uuid, p_ano text, p_plans jsonb, p_resumo jsonb, p_por text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  delete from activesoft_payment_plan where organization_id = p_org and ano = p_ano;
  insert into activesoft_payment_plan
    (organization_id, ano, nome, ativo, parcelas, total, valor_parcela, tipo, segmento, prime, antecipada, especial)
  select p_org, p_ano, x.nome, x.ativo, x.parcelas, x.total, x.valor_parcela, x.tipo, x.segmento, x.prime, x.antecipada, x.especial
  from jsonb_to_recordset(p_plans) as x(
    nome text, ativo boolean, parcelas integer, total numeric, valor_parcela numeric,
    tipo text, segmento text, prime integer, antecipada boolean, especial boolean)
  on conflict (organization_id, ano, nome) do nothing;
  get diagnostics n = row_count;
  insert into activesoft_year (organization_id, ano, resumo, importado_em, importado_por, updated_at)
  values (p_org, p_ano, p_resumo, now(), p_por, now())
  on conflict (organization_id, ano) do update
    set resumo = excluded.resumo, importado_em = excluded.importado_em,
        importado_por = excluded.importado_por, updated_at = now();
  return n;
end $$;
revoke all on function public.activesoft_plans_replace(uuid, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.activesoft_plans_replace(uuid, text, jsonb, jsonb, text) to service_role;
