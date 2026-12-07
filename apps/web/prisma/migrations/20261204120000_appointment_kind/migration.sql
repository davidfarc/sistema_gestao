-- Tipo do agendamento (anamnese ou devolutiva), link do Google Meet (devolutiva
-- online) e prova de sondagem. Horários e regras também têm tipo: a devolutiva
-- tem horários próprios (30 min). Os antigos ficam como anamnese.
DO $$ BEGIN
  CREATE TYPE "AppointmentKind" AS ENUM ('ANAMNESE', 'DEVOLUTIVA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "kind" "AppointmentKind" NOT NULL DEFAULT 'ANAMNESE';
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "meetUrl" TEXT;
ALTER TABLE "Appointment" ADD COLUMN IF NOT EXISTS "sondagemAt" TIMESTAMPTZ(3);
ALTER TABLE "AvailabilitySlot" ADD COLUMN IF NOT EXISTS "kind" "AppointmentKind" NOT NULL DEFAULT 'ANAMNESE';
ALTER TABLE "AvailabilityRule" ADD COLUMN IF NOT EXISTS "kind" "AppointmentKind" NOT NULL DEFAULT 'ANAMNESE';
CREATE INDEX IF NOT EXISTS "AvailabilitySlot_kind_segmentId_status_startsAt_idx" ON "AvailabilitySlot" ("kind", "segmentId", "status", "startsAt");
