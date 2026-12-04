import { ActionForm } from "@/components/anamnese/action-form";
import { SubmitButton } from "@/components/anamnese/submit-button";
import { quickAppointmentAction } from "@/lib/anamnese/server/appointment-actions";

type Kind = "ANAMNESE" | "DEVOLUTIVA";
type Status = "CONFIRMED" | "CANCELLED" | "COMPLETED" | "NO_SHOW";

/** Um grupo de botões grandes: o ativo fica cheio; clicar salva na hora. */
function Group({
  id,
  field,
  label,
  current,
  options,
  compact,
}: {
  id: string;
  field: string;
  label?: string;
  current: string;
  options: { value: string; label: string; tone?: "good" | "bad" }[];
  compact?: boolean;
}) {
  return (
    <ActionForm action={quickAppointmentAction} className={compact ? "" : "grid gap-1.5"}>
      {label && <span className="text-sm font-semibold">{label}</span>}
      <input type="hidden" name="appointmentId" value={id} />
      <input type="hidden" name="field" value={field} />
      <div className="flex flex-wrap gap-2" role="group" aria-label={label ?? field}>
        {options.map((o) => {
          const active = o.value === current;
          return (
            <SubmitButton
              key={o.value}
              name="value"
              value={o.value}
              size={compact ? "sm" : "lg"}
              variant={active ? (o.tone === "bad" ? "destructive" : o.tone === "good" ? "accent" : "default") : "outline"}
              aria-pressed={active}
              pendingText="…"
            >
              {o.label}
            </SubmitButton>
          );
        })}
      </div>
    </ActionForm>
  );
}

/**
 * Painel da psicóloga no agendamento: tipo, situação e prova de sondagem.
 * Infantil: só anamnese, sem sondagem. Sondagem: Fundamental, depois da
 * anamnese realizada.
 */
export function AppointmentQuickPanel({
  a,
  infantil,
}: {
  a: { id: string; kind: Kind; status: Status; sondagemAt: Date | null };
  infantil: boolean;
}) {
  return (
    <div className="grid gap-4 rounded-xl border border-primary/30 bg-surface-low p-4">
      {!infantil && (
        <Group
          id={a.id}
          field="kind"
          label="Tipo"
          current={a.kind}
          options={[
            { value: "ANAMNESE", label: "Anamnese" },
            { value: "DEVOLUTIVA", label: "Devolutiva" },
          ]}
        />
      )}
      <Group
        id={a.id}
        field="status"
        label="Situação"
        current={a.status}
        options={[
          { value: "CONFIRMED", label: "Confirmado" },
          { value: "COMPLETED", label: "Realizado", tone: "good" },
          { value: "NO_SHOW", label: "Não compareceu", tone: "bad" },
        ]}
      />
      {!infantil && a.kind === "ANAMNESE" && a.status === "COMPLETED" && (
        <Group
          id={a.id}
          field="sondagem"
          label="Prova de sondagem"
          current={a.sondagemAt ? "1" : "0"}
          options={[
            { value: "1", label: a.sondagemAt ? "✓ Prova de sondagem feita" : "Marcar prova de sondagem feita", tone: "good" },
            ...(a.sondagemAt ? [{ value: "0", label: "Desmarcar" }] : []),
          ]}
        />
      )}
      {!infantil && a.kind === "ANAMNESE" && a.status === "COMPLETED" && (
        <p className="text-xs text-secondary">
          Ao marcar a prova de sondagem, a devolutiva abre para a família agendar pelo link da matrícula (30 min, online
          pelo Google Meet).
        </p>
      )}
    </div>
  );
}

/** Botões rápidos na lista: Realizado / Não compareceu. */
export function AppointmentQuickStatus({ id, status }: { id: string; status: Status }) {
  if (status === "CANCELLED") return null;
  return (
    <Group
      id={id}
      field="status"
      current={status}
      compact
      options={[
        { value: "COMPLETED", label: "Realizado", tone: "good" },
        { value: "NO_SHOW", label: "Faltou", tone: "bad" },
      ]}
    />
  );
}
