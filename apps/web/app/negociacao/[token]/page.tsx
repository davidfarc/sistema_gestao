import type { Metadata } from "next";

import { loadNegotiation } from "@/lib/enrollment/negotiation-public";

import { AcceptForm } from "./AcceptForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Ficha de negociação · Eccoprime",
  robots: { index: false, follow: false },
};

export default async function NegotiationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const n = await loadNegotiation(token);
  return (
    <main className="min-h-dvh bg-background px-4 py-8">
      <div className="mx-auto max-w-2xl">
        {!n ? (
          <p className="mt-16 text-center text-neutral-700">
            Link inválido. Peça à escola o link da sua ficha de negociação.
          </p>
        ) : (
          <>
            {n.html && (
              <article
                className="rounded-2xl border border-black/5 bg-white p-5 shadow-sm"
                dangerouslySetInnerHTML={{ __html: n.html }}
              />
            )}
            <div className="mt-6">
              {n.status === "aceita" ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p className="font-semibold">Aceite registrado. Obrigado!</p>
                  {n.hasPdf ? (
                    <a
                      href={`/negociacao/${token}/pdf`}
                      className="mt-2 inline-block font-semibold underline"
                    >
                      Baixar a minha cópia em PDF
                    </a>
                  ) : (
                    <p className="mt-1">
                      A sua cópia em PDF fica disponível aqui em alguns minutos.
                    </p>
                  )}
                </div>
              ) : n.status === "enviada" ? (
                <AcceptForm
                  token={token}
                  terms={n.terms}
                  respName={n.respName}
                />
              ) : (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  Esta ficha foi substituída por uma versão nova. Peça o link
                  atualizado à escola.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
