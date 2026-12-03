import { provisionAndGetActor } from "@/lib/actor";
import { loadFamily } from "@/lib/enrollment/public";

import { EnrollmentApp } from "./EnrollmentApp";

export const metadata = { title: "Matrícula Eccoprime", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function EnrollmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ equipe?: string }>;
}) {
  const { token } = await params;
  const res = await loadFamily(token);
  // ?equipe=1 só vale para quem está logado com acesso à Gestão de Vila.
  const staff = (await searchParams).equipe === "1" ? Boolean((await provisionAndGetActor().catch(() => null))?.permissions.has("salas:manage")) : false;
  return (
    <main className="min-h-dvh bg-background">
      {res.ok ? (
        <EnrollmentApp token={token} initial={res.view} staff={staff} />
      ) : (
        <div className="mx-auto max-w-lg px-4 py-16 text-center">
          <h1 className="text-2xl text-primary">Matrícula Eccoprime</h1>
          <p className="mt-4 text-neutral-700">{res.error}</p>
        </div>
      )}
    </main>
  );
}
