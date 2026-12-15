-- 0095_presenca_catraca.sql — Presença pela catraca (ActiveSoft). Aditiva e idempotente.
--
-- O cron do Worker consulta, aos poucos, as marcações de cada aluno ativo da
-- Gestão de Vila no ActiveSoft (/listar_frequencia_aluno/) e guarda aqui SÓ os
-- dias em que houve alguma marcação (sem hora, sem coletor). A Busca Ativa
-- conta as faltas seguidas a partir disso.
--
-- Sem leitura pela sessão: tudo passa pelo servidor.

create table if not exists presenca_aluno (
  organization_id uuid not null references organization(id),
  student_id      text not null,             -- id do aluno no ActiveSoft
  days            date[] not null default '{}', -- dias com marcação (últimos 60)
  checked_at      timestamptz,
  primary key (organization_id, student_id)
);
create index if not exists presenca_aluno_checked_idx on presenca_aluno (organization_id, checked_at nulls first);

alter table presenca_aluno enable row level security;
alter table presenca_aluno force row level security;
revoke all on presenca_aluno from anon, authenticated;

-- Conferência.
select count(*) as alunos_com_presenca from presenca_aluno;
