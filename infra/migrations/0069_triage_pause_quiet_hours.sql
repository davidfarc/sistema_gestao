-- ============================================================================
-- 0069_triage_pause_quiet_hours.sql — Pausa da triagem e silêncio fora do horário
--
-- Caso real (30/11 → 01/12): avisos P2 chegaram às 21h, 23h, 2h e 3h. A
-- classificação roda o dia todo e o aviso saía na hora em que o caso virava P2.
--  1. PAUSA: ao aplicar esta migration os AVISOS NA HORA (P1/P2) ficam pausados
--     e os ainda não enviados são apagados. O resumo das 7h30, a leitura e a
--     classificação continuam. Para voltar com os avisos:
--        update triage_setting set paused = false;
--  2. HORÁRIO: avisos P1/P2 só saem em horário útil (seg–sex, 7h–17h). Fora
--     dele, esperam o início do próximo dia útil (7h).
-- Independe da 0066 (cria a configuração, se faltar). Idempotente.
-- ============================================================================

create table if not exists triage_setting (
  id        boolean primary key default true check (id),
  test_mode boolean not null default true
);
insert into triage_setting (id) values (true) on conflict do nothing;
alter table triage_setting enable row level security;
alter table triage_setting force row level security;
revoke all on triage_setting from anon, authenticated;
alter table triage_setting add column if not exists paused boolean not null default false;
update triage_setting set paused = true;

-- Nada pendente da triagem sai depois da pausa.
delete from whatsapp_outbox where kind in ('triagem_p1', 'triagem_p2') and sent_at is null;

-- ── Aviso com hora marcada ──────────────────────────────────────────────────
alter table whatsapp_outbox add column if not exists not_before timestamptz;

-- Início do próximo horário útil a partir de p (ou o próprio p, se já for útil).
create or replace function public.next_business_start(p timestamptz)
returns timestamptz
language plpgsql
stable
as $$
declare d date := (p at time zone 'America/Sao_Paulo')::date; t time := (p at time zone 'America/Sao_Paulo')::time;
begin
  if extract(isodow from d) between 1 and 5 and t >= time '07:00' and t < time '17:00' then return p; end if;
  if t >= time '07:00' or extract(isodow from d) > 5 then d := d + 1; end if;
  while extract(isodow from d) > 5 loop d := d + 1; end loop;
  return (d + time '07:00') at time zone 'America/Sao_Paulo';
end$$;

create or replace function public.triage_mark_test()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare s record;
begin
  if new.kind not like 'triagem%' then return new; end if;
  select test_mode, paused into s from triage_setting limit 1;
  if new.kind in ('triagem_p1', 'triagem_p2') then
    if coalesce(s.paused, false) then return null; end if;         -- avisos pausados: não enfileira
    new.not_before := public.next_business_start(now());           -- fora do horário: espera as 7h
  end if;
  if coalesce(s.test_mode, true) then
    new.body := left(E'[TESTE DA TRIAGEM]\n' || new.body
      || E'\n\nEstamos testando a triagem automática. Se a classificação parecer errada, avise a gestão do sistema.', 1500);
  end if;
  return new;
end$$;

drop trigger if exists triage_mark_test on whatsapp_outbox;
create trigger triage_mark_test before insert on whatsapp_outbox
  for each row execute function public.triage_mark_test();
revoke all on function public.triage_mark_test() from public, anon, authenticated;

-- A fila respeita a hora marcada; o prazo de 1 dia conta a partir dela.
create or replace function public.whatsapp_outbox_take(p_limit integer default 20)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with picked as (
    select id from whatsapp_outbox
     where sent_at is null and attempts < 3
       and (not_before is null or not_before <= now())
       and (taken_at is null or taken_at < now() - interval '5 minutes')
       and coalesce(not_before, created_at) > now() - interval '1 day'
     order by coalesce(not_before, created_at)
     limit least(greatest(p_limit, 1), 50)
     for update skip locked
  ), upd as (
    update whatsapp_outbox o set attempts = o.attempts + 1, taken_at = now()
      from picked where o.id = picked.id
    returning o.id, o.phone, o.body, o.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'phone', phone, 'body', body) order by created_at), '[]'::jsonb)
    from upd
$$;
revoke all on function public.whatsapp_outbox_take(integer) from public, anon, authenticated;
grant execute on function public.whatsapp_outbox_take(integer) to service_role;
