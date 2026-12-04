-- 0085_matricula_sem_pagamento.sql — Pipeline "Matrículas" sem a coluna Pagamento.
-- Aplicar junto com a publicação da Fase 1. Aditiva e idempotente.
--
-- A 1ª mensalidade deixou de ser uma etapa: ela vira um selo no card
-- ("1ª mensalidade pendente", calculado pelo app) e a anamnese abre quando a
-- tarefa "Contrato" é marcada.
--  - Matrículas na etapa 'pagamento' vão para 'anamnese' (o gatilho da 0080
--    move os cards junto).
--  - Cards que ainda estejam na coluna Pagamento vão para a coluna Anamnese.
--  - A coluna Pagamento é apagada; se algo ainda apontar para ela (histórico,
--    regra), ela é só arquivada e some do quadro.
--  - enrollment_board() passa a criar o pipeline sem Pagamento.

update enrollment_process set stage = 'anamnese', moved_at = now(), updated_at = now()
 where stage = 'pagamento';

do $$
declare
  r record;
  v_dest uuid;
begin
  for r in select s.id, s.board_id from stage s where s.system_key = 'pagamento' loop
    select id into v_dest from stage where board_id = r.board_id and system_key = 'anamnese';
    if v_dest is not null then
      update card set stage_id = v_dest, stage_entered_at = now() where stage_id = r.id;
    end if;
    begin
      delete from stage where id = r.id;
    exception when foreign_key_violation then
      update stage set archived_at = coalesce(archived_at, now()), system_key = null,
                       name = name || ' (antiga)'
       where id = r.id;
    end;
  end loop;
end$$;

create or replace function public.enrollment_board(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_board uuid;
begin
  select id into v_board from board where organization_id = p_org and system_kind = 'matriculas';
  if v_board is not null then return v_board; end if;

  insert into board (organization_id, name, system_kind, my_tasks)
  values (p_org, 'Matrículas', 'matriculas', true)
  on conflict do nothing
  returning id into v_board;
  if v_board is null then
    select id into v_board from board where organization_id = p_org and system_kind = 'matriculas';
    return v_board;
  end if;

  insert into stage (organization_id, board_id, name, position, category, system_key)
  select p_org, v_board, s.name, s.pos, s.cat, s.key
  from (values
    ('negociacao', 'Negociação', 0, 'backlog'),
    ('documentos', 'Documentos', 1, 'in_progress'),
    ('fichas',     'Fichas',     2, 'in_progress'),
    ('contrato',   'Contrato',   3, 'in_progress'),
    ('anamnese',   'Anamnese',   4, 'in_progress'),
    ('sondagem',   'Sondagem',   5, 'in_progress'),
    ('devolutiva', 'Devolutiva', 6, 'review'),
    ('concluido',  'Concluído',  7, 'done')
  ) as s(key, name, pos, cat);

  insert into board_member (board_id, user_id)
  select distinct v_board, u.id
  from app_user u
  where u.organization_id = p_org and u.archived_at is null
    and (exists (select 1 from user_role ur join role r on r.id = ur.role_id
                 where ur.user_id = u.id and (r.permissions ? 'novos:access' or r.permissions ? 'novos:manage'))
         or exists (select 1 from user_grant g where g.user_id = u.id and g.key = 'novos'))
  on conflict do nothing;

  return v_board;
end$$;
revoke all on function public.enrollment_board(uuid) from public, anon, authenticated;
