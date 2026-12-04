"use client";

import { useEffect, useState } from "react";

import { ProcessPanel } from "@/components/enrollment/ProcessPanel";
import {
  enrollmentBoardId,
  processForCard,
} from "@/lib/enrollment/process-actions";

// Um pedido por sessão: os demais pipelines nem consultam a matrícula.
let boardOnce: Promise<string | null> | null = null;

/** Só aparece nos cards do pipeline "Matrículas" ligados a uma matrícula. */
export function EnrollmentSlot({
  cardId,
  boardId,
  onChanged,
}: {
  cardId: string;
  boardId: string;
  onChanged: () => void;
}) {
  const [processId, setProcessId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    boardOnce ??= enrollmentBoardId().catch(() => null);
    boardOnce
      .then((b) => (b && b === boardId ? processForCard(cardId) : null))
      .then((id) => alive && setProcessId(id))
      .catch(() => alive && setProcessId(null));
    return () => {
      alive = false;
    };
  }, [cardId, boardId]);
  return processId ? (
    <ProcessPanel id={processId} onChanged={onChanged} />
  ) : null;
}
