-- 0088_transferencia_definitiva.sql — Coluna "Aguardando transferência definitiva". Idempotente.
--
-- Do Junior 2 em diante a família pode dizer que a transferência definitiva
-- (histórico escolar) ainda não foi emitida pela escola anterior, aceitando o
-- prazo de entrega (15/02). A matrícula segue normalmente e, no fim, o card
-- espera nesta coluna, antes de Concluído, até o documento chegar.
--  1) Nova coluna em cada pipeline "Matrículas" (antes de Concluído).
--  2) enrollment_board() passa a criar o pipeline com essa coluna.
--  3) Novo uso de template: cobrança da transferência pendente (20/01 e 11/02).

-- 1) Coluna nova.
do $$
declare
  r record;
  v_pos integer;
begin
  for r in select b.id, b.organization_id from board b where b.system_kind = 'matriculas' loop
    if exists (select 1 from stage where board_id = r.id and system_key = 'transferencia') then
      continue;
    end if;
    select position into v_pos from stage where board_id = r.id and system_key = 'concluido';
    if v_pos is null then
      select coalesce(max(position), -1) + 1 into v_pos from stage where board_id = r.id;
    else
      update stage set position = position + 1, updated_at = now()
       where board_id = r.id and position >= v_pos;
    end if;
    insert into stage (organization_id, board_id, name, position, category, system_key)
    values (r.organization_id, r.id, 'Aguardando transferência definitiva', v_pos, 'review', 'transferencia');
  end loop;
end$$;

-- 2) Pipeline novo já com a coluna.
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
    ('transferencia', 'Aguardando transferência definitiva', 7, 'review'),
    ('concluido',  'Concluído',  8, 'done')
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

-- 3) Uso de template da cobrança.
alter table wa_template_use drop constraint if exists wa_template_use_purpose_check;
alter table wa_template_use add constraint wa_template_use_purpose_check check (purpose in (
  'ficha_cadastro', 'ficha_estudante', 'pesquisa_reuniao', 'matricula_inicio',
  'anamnese_liberada', 'devolutiva_liberada', 'agendamento_confirmado', 'agendamento_lembrete',
  'transferencia_pendente'));

-- Conferência: colunas do pipeline Matrículas, na ordem.
select s.position as posicao, s.name as coluna, s.system_key as chave
  from stage s join board b on b.id = s.board_id
 where b.system_kind = 'matriculas' and s.archived_at is null
 order by b.id, s.position;
