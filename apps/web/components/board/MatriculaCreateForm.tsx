"use client";

import { useRouter } from "next/navigation";

import { NewEnrollmentForm } from "@/components/enrollment/NewEnrollmentForm";
import type { CustomFormProps } from "./customForms";

/** "+ Novo card" do pipeline Matrículas: abre a Nova matrícula (nunca um card vazio). */
export function MatriculaCreateForm({ onClose, onCreated }: CustomFormProps) {
  const router = useRouter();
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Nova matrícula" onClick={(e) => e.stopPropagation()} className="mt-10 w-full max-w-2xl">
        <NewEnrollmentForm
          onCancel={onClose}
          onCreated={(r) => {
            if (r.cardId) {
              onCreated(r.cardId);
              router.push(`/card/${r.cardId}`);
            } else onClose();
          }}
        />
      </div>
    </div>
  );
}
