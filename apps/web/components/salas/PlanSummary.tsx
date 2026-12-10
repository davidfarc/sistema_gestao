"use client";

import clsx from "clsx";
import Link from "next/link";
import { useMemo } from "react";

import { planSummary } from "@/lib/salas/scenario";
import type { Adult, EscolaSimState } from "@/lib/salas/types";

// Resumo do cenário de planejamento contra o Real: quantas turmas e quantas
// pessoas a mais ou a menos, quem ficou sem sala e quem saiu do quadro. É o
// que a gestão precisa enxergar para decidir a equipe do ano seguinte.

function Diff({ plan, real }: { plan: number; real: number }) {
  const d = plan - real;
  if (d === 0) return <span className="text-xs text-secondary">igual ao Real</span>;
  return (
    <span className={clsx("text-xs font-bold", d < 0 ? "text-danger" : "text-success")}>
      {d > 0 ? `+${d}` : d} em relação ao Real ({real})
    </span>
  );
}

function People({ title, hint, list, tone }: { title: string; hint: string; list: Adult[]; tone: "warning" | "danger" | "success" }) {
  if (list.length === 0) return null;
  const cls = { warning: "bg-warning/10 text-warning", danger: "bg-danger/10 text-danger", success: "bg-success/10 text-success" }[tone];
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-secondary">
        {title} ({list.length})
      </p>
      <p className="text-xs text-secondary">{hint}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {list.map((a) => (
          <span key={String(a.id)} className={clsx("rounded-md px-2 py-0.5 text-xs font-semibold", cls)}>
            {a.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function PlanSummary({ plan, real, year }: { plan: EscolaSimState; real: EscolaSimState; year: string }) {
  const s = useMemo(() => planSummary(plan, real), [plan, real]);
  return (
    <section className="rounded-2xl border border-warning/30 bg-surface-lowest p-5 shadow-premium-soft" aria-label="Resumo do planejamento">
      <h3 className="font-headline text-lg font-bold text-primary">Resumo do planejamento {year}</h3>
      <p className="text-xs text-secondary">Este cenário comparado com o Real de hoje. Vale para as duas Vilas.</p>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-secondary">Turmas</p>
          <p className="font-headline text-2xl font-bold text-primary">{s.rooms}</p>
          <Diff plan={s.rooms} real={s.roomsReal} />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-secondary">Alunos de {year}</p>
          <p className="font-headline text-2xl font-bold text-primary">{s.students}</p>
          {s.studentsNoRoom > 0 ? (
            <Link href="/salas/alunos" className="text-xs font-bold text-danger underline">
              {s.studentsNoRoom} sem sala: alocar na aba Alunos
            </Link>
          ) : (
            <span className="text-xs text-secondary">todos com sala</span>
          )}
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-secondary">Equipe</p>
          <p className="font-headline text-2xl font-bold text-primary">{s.staff}</p>
          <Diff plan={s.staff} real={s.staffReal} />
        </div>
      </div>

      {(s.roomsRemoved.length > 0 || s.roomsAdded.length > 0) && (
        <p className="mt-3 text-sm text-secondary">
          {s.roomsRemoved.length > 0 && (
            <>
              Turmas que deixam de existir: <strong className="text-primary">{s.roomsRemoved.join(", ")}</strong>.{" "}
            </>
          )}
          {s.roomsAdded.length > 0 && (
            <>
              Turmas novas: <strong className="text-primary">{s.roomsAdded.join(", ")}</strong>.
            </>
          )}
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full max-w-lg text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-secondary">
              <th className="py-1 pr-4 font-semibold">Função</th>
              <th className="py-1 pr-4 text-right font-semibold">Cenário</th>
              <th className="py-1 pr-4 text-right font-semibold">Real</th>
              <th className="py-1 text-right font-semibold">Diferença</th>
            </tr>
          </thead>
          <tbody>
            {s.byType.map((t) => {
              const d = t.count - t.real;
              return (
                <tr key={t.id || "sem"} className="border-t border-surface-medium">
                  <td className="py-1.5 pr-4 text-primary">{t.label}</td>
                  <td className="py-1.5 pr-4 text-right font-semibold tabular-nums text-primary">{t.count}</td>
                  <td className="py-1.5 pr-4 text-right tabular-nums text-secondary">{t.real}</td>
                  <td className={clsx("py-1.5 text-right font-bold tabular-nums", d < 0 ? "text-danger" : d > 0 ? "text-success" : "text-secondary")}>
                    {d > 0 ? `+${d}` : d}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 space-y-3">
        <People
          title="Sem sala neste cenário"
          hint="Continuam no quadro, mas não estão em nenhuma sala. Aloque ou exclua na aba Equipe."
          list={s.unallocated}
          tone="warning"
        />
        <People title="Saem do quadro" hint="Estão no Real e foram excluídas neste cenário." list={s.removed} tone="danger" />
        <People title="Contratações" hint="Existem só neste cenário." list={s.added} tone="success" />
      </div>
    </section>
  );
}
