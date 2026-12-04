-- 0086_devolutiva.sql — Matrícula, Fase 2: anamnese e devolutiva. Aditiva e idempotente.
-- Aplicar ANTES de publicar a Fase 2 (o app novo lê as colunas novas).
--
-- Central de Agendamentos (schema anamnese; o mesmo SQL está em
-- apps/web/prisma/migrations/20261204120000_appointment_kind):
--  - Cada agendamento tem tipo (anamnese ou devolutiva); os antigos ficam anamnese.
--  - Link do Google Meet da devolutiva (online) e a marca "prova de sondagem feita".
--  - Horários e regras de disponibilidade têm tipo: a devolutiva tem horários próprios.
-- Matrícula:
--  - enrollment_process.devolutiva_appointment_id: o segundo agendamento (devolutiva).

DO $$ BEGIN
  CREATE TYPE anamnese."AppointmentKind" AS ENUM ('ANAMNESE', 'DEVOLUTIVA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE anamnese."Appointment" ADD COLUMN IF NOT EXISTS "kind" anamnese."AppointmentKind" NOT NULL DEFAULT 'ANAMNESE';
ALTER TABLE anamnese."Appointment" ADD COLUMN IF NOT EXISTS "meetUrl" TEXT;
ALTER TABLE anamnese."Appointment" ADD COLUMN IF NOT EXISTS "sondagemAt" TIMESTAMPTZ(3);
ALTER TABLE anamnese."AvailabilitySlot" ADD COLUMN IF NOT EXISTS "kind" anamnese."AppointmentKind" NOT NULL DEFAULT 'ANAMNESE';
ALTER TABLE anamnese."AvailabilityRule" ADD COLUMN IF NOT EXISTS "kind" anamnese."AppointmentKind" NOT NULL DEFAULT 'ANAMNESE';
CREATE INDEX IF NOT EXISTS "AvailabilitySlot_kind_segmentId_status_startsAt_idx"
  ON anamnese."AvailabilitySlot" ("kind", "segmentId", "status", "startsAt");

alter table enrollment_process add column if not exists devolutiva_appointment_id text;
create unique index if not exists enrollment_process_devolutiva_uq
  on enrollment_process (devolutiva_appointment_id) where devolutiva_appointment_id is not null;
