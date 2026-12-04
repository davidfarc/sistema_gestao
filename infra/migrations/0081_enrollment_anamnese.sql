-- 0081: anamnese ligada à matrícula e "Nova matrícula" no pipeline (pedido do David, 04/12).
-- Aplicar DEPOIS da 0080. Aditiva e idempotente.
--
--  - enrollment_process.appointment_id: o agendamento da Central de Anamneses
--    (id do agendamento, texto; fica em outro esquema, por isso sem chave estrangeira).
--    Ligar marca "Anamnese agendada"; realizada/cancelada atualizam o card (pelo app).
--  - O "+ Novo card" do pipeline Matrículas abre a Nova matrícula (formulário
--    personalizado "matricula"), em vez de criar um card vazio.

alter table enrollment_process add column if not exists appointment_id text;
create unique index if not exists enrollment_process_appointment_uq
  on enrollment_process (appointment_id) where appointment_id is not null;

update board set creation_form = 'custom:matricula'
 where system_kind = 'matriculas' and creation_form <> 'custom:matricula';

-- Pipelines criados daqui em diante já nascem com o formulário da matrícula.
create or replace function public.enrollment_board_form()
returns trigger
language plpgsql
as $$
begin
  if new.system_kind = 'matriculas' then
    new.creation_form := 'custom:matricula';
  end if;
  return new;
end$$;

drop trigger if exists enrollment_board_form on board;
create trigger enrollment_board_form before insert on board
  for each row execute function public.enrollment_board_form();
