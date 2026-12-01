-- ============================================================================
-- 0070_time_auto_pause.sql — Pausa automática do cronômetro no fim do expediente
--
-- Esquecer o cronômetro ligado inflava o tempo das tarefas. Regra:
--  - cronômetro ligado ANTES do fim do expediente (padrão 17h, Recife) é pausado
--    automaticamente às 17h em ponto (a hora registrada é 17h, não a da rotina);
--  - quem religa DEPOIS das 17h está dizendo que ainda trabalha: esse não é
--    pausado às 17h, só no limite da noite (23h59), para não atravessar a madrugada.
-- O site chama `time_auto_pause()` a cada 5 minutos (cron do ecco-sistema).
-- Expediente ajustável:  update time_setting set workday_end = '18:00';
-- Aditiva e idempotente.
-- ============================================================================

create table if not exists time_setting (
  id            boolean primary key default true check (id),   -- uma linha só
  workday_start time not null default '07:00',
  workday_end   time not null default '17:00',
  night_limit   time not null default '23:59',
  timezone      text not null default 'America/Recife'
);
insert into time_setting (id) values (true) on conflict do nothing;
alter table time_setting enable row level security;
alter table time_setting force row level security;
revoke all on time_setting from anon, authenticated;

-- Marca o que a rotina pausou (para relatórios e para a pessoa entender).
alter table time_entry add column if not exists auto_stopped boolean not null default false;

create or replace function public.time_auto_pause()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare s time_setting; n integer;
begin
  select * into s from time_setting limit 1;
  if s.id is null then s.workday_end := '17:00'; s.night_limit := '23:59'; s.timezone := 'America/Recife'; end if;

  with run as (
    select t.id, t.started_at,
           -- Limite do dia em que o cronômetro foi ligado: o fim do expediente, ou
           -- o limite da noite para quem ligou depois do expediente.
           ((t.started_at at time zone s.timezone)::date
             + case when (t.started_at at time zone s.timezone)::time < s.workday_end
                    then s.workday_end else s.night_limit end) at time zone s.timezone as cutoff
      from time_entry t
     where t.ended_at is null
  )
  update time_entry t
     set ended_at = greatest(run.cutoff, t.started_at + interval '1 second'), auto_stopped = true
    from run
   where t.id = run.id and now() >= run.cutoff;
  get diagnostics n = row_count;
  return n;
end$$;

revoke all on function public.time_auto_pause() from public, anon, authenticated;
grant execute on function public.time_auto_pause() to service_role;
