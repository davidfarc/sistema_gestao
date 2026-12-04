"use client";

import { useEffect, useState } from "react";

import { ProcessPanel } from "@/components/enrollment/ProcessPanel";
import { processForCard } from "@/lib/enrollment/process-actions";

/** Só aparece nos cards do pipeline "Matrículas" ligados a uma matrícula. */
export function EnrollmentSlot({
  cardId,
  onChanged,
}: {
  cardId: string;
  onChanged: () => void;
}) {
  const [processId, setProcessId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    processForCard(cardId)
      .then((id) => alive && setProcessId(id))
      .catch(() => alive && setProcessId(null));
    return () => {
      alive = false;
    };
  }, [cardId]);
  return processId ? (
    <ProcessPanel id={processId} onChanged={onChanged} />
  ) : null;
}
