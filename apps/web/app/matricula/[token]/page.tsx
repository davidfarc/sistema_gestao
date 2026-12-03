import { EnrollmentView } from "./view";

export const metadata = {
  title: "Matrícula Eccoprime",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/** Ficha 1: Cadastro de Matrícula. */
export default async function EnrollmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ equipe?: string }>;
}) {
  const [{ token }, { equipe }] = await Promise.all([params, searchParams]);
  return (
    <EnrollmentView token={token} equipe={equipe} formId="cadastro_matricula" />
  );
}
