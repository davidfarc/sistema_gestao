-- 0082: leitura das fichas de matrícula só dentro da própria escola.
-- As políticas de leitura de enrollment_family, enrollment_child e
-- enrollment_edit_log (0078) olhavam só a permissão, sem a organização.
-- Agora seguem o mesmo padrão de enrollment_process e enrollment_negotiation.
-- Idempotente: pode rodar mais de uma vez.

drop policy if exists enrollment_family_read on enrollment_family;
create policy enrollment_family_read on enrollment_family for select to authenticated
  using (organization_id = public.current_org() and (public.has_access('salas') or public.has_access('novos')));

drop policy if exists enrollment_child_read on enrollment_child;
create policy enrollment_child_read on enrollment_child for select to authenticated
  using (organization_id = public.current_org() and (public.has_access('salas') or public.has_access('novos')));

drop policy if exists enrollment_edit_log_read on enrollment_edit_log;
create policy enrollment_edit_log_read on enrollment_edit_log for select to authenticated
  using (organization_id = public.current_org() and (public.has_access('salas') or public.has_access('novos')));
