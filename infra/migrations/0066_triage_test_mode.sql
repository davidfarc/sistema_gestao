-- ============================================================================
-- 0066_triage_test_mode.sql — Modo de teste da triagem
--
-- Enquanto ligado, todo aviso e resumo da triagem (fila do Luix) sai marcado
-- como TESTE, com um pedido de retorno. Liga por padrão.
-- Para desligar, quando a classificação estiver confiável:
--   update triage_setting set test_mode = false;
-- Idempotente. Aplicar DEPOIS da 0065.
-- ============================================================================

create table if not exists triage_setting (
  id        boolean primary key default true check (id),   -- uma linha só
  test_mode boolean not null default true
);
insert into triage_setting (id) values (true) on conflict do nothing;
alter table triage_setting enable row level security;
alter table triage_setting force row level security;
revoke all on triage_setting from anon, authenticated;

create or replace function public.triage_mark_test()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind like 'triagem%' and coalesce((select test_mode from triage_setting limit 1), true) then
    new.body := left(E'[TESTE DA TRIAGEM]\n' || new.body
      || E'\n\nEstamos testando a triagem automática. Se a classificação parecer errada, avise a gestão do sistema.', 1500);
  end if;
  return new;
end$$;

drop trigger if exists triage_mark_test on whatsapp_outbox;
create trigger triage_mark_test before insert on whatsapp_outbox
  for each row execute function public.triage_mark_test();

revoke all on function public.triage_mark_test() from public, anon, authenticated;
