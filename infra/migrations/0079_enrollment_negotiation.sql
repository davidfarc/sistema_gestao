-- 0079: Ficha de negociação (pedido do David, 03/12).
-- Aplicar DEPOIS da 0078. Aditiva e idempotente.
--
-- A negociação passa a ser a PRIMEIRA etapa do Quadro de Matrículas:
-- Negociação → Documentos → Fichas → Contrato → Pagamento → Anamnese →
-- Sondagem → Devolutiva → Concluído (ordem no código).
--
-- enrollment_negotiation: a ficha de negociação de um aluno (card), com os
-- valores guardados como dados (não só no PDF). Mudou a negociação? Nova
-- versão; a anterior fica cancelada, nunca apagada. A família aceita pelo link
-- (aceite eletrônico: data, hora, CPF, endereço de internet e navegador), ou a
-- equipe anexa a ficha assinada à mão. O PDF fica na pasta do aluno no Drive.
-- Só o servidor grava; lê quem acessa as matrículas.

alter table enrollment_process add column if not exists turma text not null default '';
alter table enrollment_process alter column stage set default 'negociacao';

create table if not exists enrollment_negotiation (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization(id),
  process_id      uuid not null references enrollment_process(id) on delete cascade,
  version         integer not null default 1,
  status          text not null default 'rascunho'
                  check (status in ('rascunho', 'enviada', 'aceita', 'cancelada')),
  data            jsonb not null default '{}'::jsonb,  -- campos da ficha (valores, descontos, plano…)
  terms           jsonb not null default '[]'::jsonb,  -- texto exato dos termos que a família aceitou
  token           text unique,                          -- link do aceite (64 caracteres)
  sent_at         timestamptz,
  accepted_at     timestamptz,
  accepted_name   text not null default '',
  accepted_cpf    text not null default '',
  accepted_ip     text not null default '',
  accepted_ua     text not null default '',
  accepted_manual boolean not null default false,       -- ficha assinada à mão, anexada pela equipe
  pdf_file_id     text not null default '',             -- PDF no Google Drive
  created_by      uuid references app_user(id) on delete set null,
  created_by_name text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists enrollment_negotiation_process_idx on enrollment_negotiation (process_id, version desc);
-- Só uma negociação valendo (não cancelada) por card.
create unique index if not exists enrollment_negotiation_live_uq on enrollment_negotiation (process_id) where status <> 'cancelada';

alter table enrollment_negotiation enable row level security;
alter table enrollment_negotiation force row level security;
revoke all on enrollment_negotiation from anon;
revoke insert, update, delete on enrollment_negotiation from authenticated;
grant select on enrollment_negotiation to authenticated;
drop policy if exists enrollment_negotiation_read on enrollment_negotiation;
create policy enrollment_negotiation_read on enrollment_negotiation for select to authenticated
  using (organization_id = public.current_org() and (public.has_access('novos') or public.has_access('salas')));
