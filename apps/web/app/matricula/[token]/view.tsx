import { provisionAndGetActor } from "@/lib/actor";
import { canManageEnrollment } from "@/lib/enrollment/access";
import { loadFamily } from "@/lib/enrollment/public";

import { EnrollmentApp } from "./EnrollmentApp";

/** Página pública de uma ficha (1: /matricula/<token>; 2: /matricula/<token>/estudante). */
export async function EnrollmentView({
  token,
  equipe,
  formId,
}: {
  token: string;
  equipe?: string;
  formId: string;
}) {
  const res = await loadFamily(token);
  // ?equipe=1 só vale para quem está logado e cuida das matrículas.
  const staff =
    equipe === "1"
      ? canManageEnrollment(await provisionAndGetActor().catch(() => null))
      : false;
  return (
    <main className="min-h-dvh bg-background">
      {res.ok ? (
        <EnrollmentApp
          token={token}
          initial={res.view}
          staff={staff}
          formId={formId}
        />
      ) : (
        <div className="mx-auto max-w-lg px-4 py-16 text-center">
          <h1 className="text-2xl text-primary">Matrícula Eccoprime</h1>
          <p className="mt-4 text-neutral-700">{res.error}</p>
        </div>
      )}
    </main>
  );
}
