import { EnrollmentView } from "../view";

export const metadata = {
  title: "Ficha de Saúde e Rotina · Eccoprime",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/** Ficha 2: Ficha de Saúde e Rotina (mesmo link da família, com /estudante no fim). */
export default async function StudentFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ equipe?: string }>;
}) {
  const [{ token }, { equipe }] = await Promise.all([params, searchParams]);
  return (
    <EnrollmentView token={token} equipe={equipe} formId="ficha_estudante" />
  );
}
