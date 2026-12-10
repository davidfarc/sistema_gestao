-- 0092: cenários salvos da Gestão de Vila (planejamento de salas e equipe).
-- Aplicar DEPOIS da 0091. Aditiva e idempotente.
--
-- Até aqui o "Simulado" vivia só na tela de quem montava: recarregou a página,
-- perdeu. Para planejar o ano seguinte com a gestão (juntar turmas, mover ou
-- tirar gente da equipe) o cenário precisa ficar gravado e ser o mesmo para
-- todos os gestores.
--
-- Cada cenário é uma CÓPIA completa do estado da Vila (salas, equipe, alunos de
-- um ano letivo), no mesmo formato de `sala_state.state`. O Real não é tocado.
-- Só o servidor lê e grava (service_role); a regra de quem pode — Gestor,
-- Gestor de área ou Gestor Master — fica no servidor do site.

create table if not exists sala_scenario (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id) on delete cascade,
  name            text not null,
  year            text not null,
  state           jsonb not null default '{}'::jsonb,
  created_by      uuid,
  updated_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists sala_scenario_org_idx on sala_scenario (organization_id, year);

-- RLS ligada e SEM política: ninguém lê direto pelo navegador.
alter table sala_scenario enable row level security;
alter table sala_scenario force row level security;
revoke all on sala_scenario from anon, authenticated;

-- Grava (ou remove, quando p_value é null) um caminho do cenário. Mesmo
-- comportamento de `sala_state_set`: escrita granular, sem sobrescrever o
-- documento inteiro.
create or replace function public.sala_scenario_set(p_id uuid, p_org uuid, p_path text[], p_value jsonb, p_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if p_value is null then
    update sala_scenario
      set state = state #- p_path, updated_at = now(), updated_by = p_user
      where id = p_id and organization_id = p_org;
  else
    update sala_scenario
      set state = public.jsonb_set_deep(state, p_path, p_value), updated_at = now(), updated_by = p_user
      where id = p_id and organization_id = p_org;
  end if;
  get diagnostics n = row_count;
  return n > 0;
end$$;

revoke all on function public.sala_scenario_set(uuid, uuid, text[], jsonb, uuid) from public;
revoke all on function public.sala_scenario_set(uuid, uuid, text[], jsonb, uuid) from anon;
revoke all on function public.sala_scenario_set(uuid, uuid, text[], jsonb, uuid) from authenticated;
grant execute on function public.sala_scenario_set(uuid, uuid, text[], jsonb, uuid) to service_role;

-- Conferência: deve listar a tabela com RLS ligada e 0 cenários na primeira vez.
select relname as tabela, relrowsecurity as rls, (select count(*) from sala_scenario) as cenarios
from pg_class where relname = 'sala_scenario';
