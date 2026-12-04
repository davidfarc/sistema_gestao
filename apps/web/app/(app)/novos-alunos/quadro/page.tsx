import Link from "next/link";
import { redirect } from "next/navigation";

import { enrollmentBoardId } from "@/lib/enrollment/process-actions";

/** Atalho: o Quadro de Matrículas agora é o pipeline "Matrículas" em Quadros. */
export default async function QuadroMatriculas() {
  let id: string | null = null;
  let allowed = true;
  try {
    id = await enrollmentBoardId();
  } catch {
    allowed = false;
  }
  if (id) redirect(`/board?board=${id}`);
  return (
    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
      {allowed ? (
        <>
          O pipeline Matrículas ainda não existe (falta aplicar a migration
          0080). Depois disso, este atalho abre o quadro em{" "}
          <Link href="/board" className="underline">
            Quadros
          </Link>
          .
        </>
      ) : (
        "Você não tem acesso às matrículas. Peça a um Gestor a permissão de Novos alunos."
      )}
    </p>
  );
}
