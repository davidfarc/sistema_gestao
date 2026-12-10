"use client";

import clsx from "clsx";
import { useState } from "react";
import { Users, UserCheck, Clock, Gauge, Sun, Moon, RotateCcw, FlaskConical, Database, Plus, Trash2 } from "lucide-react";
import Modal, { fieldInput, fieldLabel } from "./Modal";
import { useSalasControls, useSalasData } from "@/lib/salas/SalasContext";
import { DAYS, DAY_LABELS, todayISO, weekdayFromISO } from "@/lib/salas/logic";
import type { Day, Vila } from "@/lib/salas/types";

interface Stats {
  students: number;
  totalAdults: number;
  onShift: number;
  ratio: string;
}

const vilas: { id: Vila; label: string }[] = [
  { id: "vila1", label: "Vila 1" },
  { id: "vila2", label: "Vila 2" },
];

function StatCard({
  Icon,
  label,
  value,
  primary = false,
}: {
  Icon: typeof Users;
  label: string;
  value: string | number;
  primary?: boolean;
}) {
  return (
    <div
      className={clsx(
        "rounded-2xl p-4 border shadow-premium-soft flex flex-col gap-1",
        primary ? "border-transparent" : "bg-surface-lowest border-black/5"
      )}
      // Destaque: degradê do verde do menu para o verde dos botões.
      style={primary ? { backgroundImage: "linear-gradient(135deg, var(--color-brand), var(--color-primary))" } : undefined}
    >
      <div className="flex items-center gap-2">
        <Icon className={clsx("w-4 h-4", primary ? "text-white/70" : "text-secondary")} aria-hidden="true" />
        <span
          className={clsx(
            "text-[11px] font-semibold uppercase tracking-wide",
            primary ? "text-[color:var(--color-lime)]" : "text-secondary"
          )}
        >
          {label}
        </span>
      </div>
      <span className={clsx("text-2xl font-headline font-bold", primary ? "text-white" : "text-primary")}>
        {value}
      </span>
    </div>
  );
}

export default function SalasHeader({ stats }: { stats: Stats }) {
  const {
    vila,
    day,
    shift,
    scenario,
    year,
    currentYear,
    years,
    setYear,
    setVila,
    setDay,
    setShift,
    setScenario,
    resetSim,
    canPlan,
    scenarios,
    scenarioMeta,
    openScenario,
    createScenario,
    removeScenario,
  } = useSalasControls();
  const { realData } = useSalasData();
  const sim = scenario === "simulated";
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newYear, setNewYear] = useState("");
  const [busy, setBusy] = useState(false);

  // Anos para um cenário novo: o corrente do Real, o seguinte e os que já têm alunos.
  const realYear = realData?.activeYear ?? String(new Date().getFullYear());
  const planYears = [...new Set([realYear, String(Number(realYear) + 1), ...Object.keys(realData?.yearStudents ?? {})])]
    .filter((y) => /^\d{4}$/.test(y))
    .sort();
  const studentsOf = (y: string) =>
    (y === realYear ? (realData?.students ?? []) : (realData?.yearStudents?.[y] ?? [])).filter((x) => !x.left).length;

  const openNew = () => {
    const y = String(Number(realYear) + 1);
    setNewYear(y);
    setNewName(scenarios.some((x) => x.year === y) ? "" : `Planejamento ${y}`);
    setNewOpen(true);
  };
  const enterSim = async () => {
    setBusy(true);
    try {
      if ((await setScenario("simulated")) === "empty") openNew();
    } finally {
      setBusy(false);
    }
  };
  const submitNew = async () => {
    const err = await createScenario(newName, newYear);
    if (err) throw new Error(err);
  };
  const reset = async () => {
    if (
      scenarioMeta &&
      !confirm(
        `Recomeçar o cenário "${scenarioMeta.name}"?\n\n` +
          `Ele volta a ser uma cópia do Real: salas e equipe de hoje e os alunos de ${scenarioMeta.year}. ` +
          `Tudo o que foi remanejado neste cenário se perde, para toda a gestão.`
      )
    )
      return;
    setBusy(true);
    try {
      await resetSim();
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!scenarioMeta) return;
    if (!confirm(`Excluir o cenário "${scenarioMeta.name}" (${scenarioMeta.year})? Não dá para desfazer.`)) return;
    const err = await removeScenario(scenarioMeta.id);
    if (err) alert(err);
  };
  // Fim de semana: a escala só tem dias úteis, então a tela abre na segunda (SalasContext).
  const weekend = weekdayFromISO(todayISO()) === null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-headline font-bold text-primary">Gestão de Vila</h2>
          <p className="text-sm text-secondary mt-0.5">
            <span
              className={clsx(
                "inline-block px-2 py-0.5 rounded-md text-xs font-bold",
                sim ? "bg-warning/15 text-warning" : "bg-success/10 text-success"
              )}
            >
              {scenarioMeta ? `Planejamento ${scenarioMeta.year}: ${scenarioMeta.name}` : sim ? "Cenário Simulado" : "Cenário Real"}
            </span>{" "}
            <span className="ml-1">{DAY_LABELS[day]}</span>
            {weekend && day === "segunda" && (
              <span className="ml-1 text-xs">(hoje é fim de semana: mostrando a próxima segunda-feira)</span>
            )}
            {!scenarioMeta && year !== currentYear && (
              <span className="ml-2 inline-block px-2 py-0.5 rounded-md text-xs font-bold bg-warning/15 text-warning">
                Previsão {year}: inclui pré-matrículas
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {scenarioMeta ? (
            <select
              value={scenarioMeta.id}
              onChange={(e) => void openScenario(e.target.value)}
              aria-label="Cenário de planejamento"
              title="Cenário de planejamento"
              className="border rounded-lg px-3 py-1.5 text-sm font-semibold cursor-pointer bg-warning/15 border-warning/40 text-warning max-w-[16rem]"
            >
              {scenarios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.year} · {x.name}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              aria-label="Ano letivo"
              title="Ano letivo"
              className={clsx(
                "border rounded-lg px-3 py-1.5 text-sm font-semibold cursor-pointer",
                year === currentYear
                  ? "bg-surface-lowest border-surface-medium text-primary"
                  : "bg-warning/15 border-warning/40 text-warning"
              )}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y === currentYear ? y : `${y} (previsão)`}
                </option>
              ))}
            </select>
          )}
          <select
            value={day}
            onChange={(e) => setDay(e.target.value as Day)}
            aria-label="Dia da semana"
            className="bg-surface-lowest border border-surface-medium text-primary rounded-lg px-3 py-1.5 text-sm font-semibold cursor-pointer"
          >
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {DAY_LABELS[d]}
              </option>
            ))}
          </select>

          <div className="flex bg-surface-lowest border border-surface-medium rounded-lg p-0.5">
            <button
              onClick={() => setShift("morning")}
              className={clsx(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold transition-colors",
                shift === "morning" ? "bg-primary text-white" : "text-secondary hover:text-primary"
              )}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" /> Manhã
            </button>
            <button
              onClick={() => setShift("afternoon")}
              className={clsx(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold transition-colors",
                shift === "afternoon" ? "bg-primary text-white" : "text-secondary hover:text-primary"
              )}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" /> Tarde
            </button>
          </div>

          <div className="flex bg-surface-lowest border border-surface-medium rounded-lg p-0.5">
            <button
              onClick={() => void setScenario("real")}
              title="Cenário Real (grava no banco)"
              className={clsx(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold transition-colors",
                !sim ? "bg-primary text-white" : "text-secondary hover:text-primary"
              )}
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" /> Real
            </button>
            <button
              onClick={() => void enterSim()}
              disabled={busy}
              title={
                canPlan
                  ? "Cenários de planejamento (salvos, não mexem no Real)"
                  : "Cenário Simulado (edições ficam locais, não gravam)"
              }
              className={clsx(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold transition-colors",
                sim ? "bg-warning text-white" : "text-secondary hover:text-primary"
              )}
            >
              <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" /> Simulado
            </button>
          </div>

          {scenarioMeta && (
            <>
              <button
                onClick={openNew}
                title="Criar outro cenário (por exemplo, um otimista e um pessimista)"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold text-warning bg-warning/10 border border-warning/30 hover:bg-warning/20 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Novo cenário
              </button>
              <button
                onClick={() => void remove()}
                title="Excluir este cenário"
                aria-label="Excluir este cenário"
                className="flex items-center px-2 py-1.5 rounded-md text-sm text-danger bg-danger/5 border border-danger/20 hover:bg-danger/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </>
          )}

          {sim && (
            <button
              onClick={() => void reset()}
              disabled={busy}
              title="Recopiar o Real para o Simulado (descarta as alterações do 'e se…')"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold text-warning bg-warning/10 border border-warning/30 hover:bg-warning/20 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Resetar
            </button>
          )}
        </div>
      </div>

      {scenarioMeta && (
        <div className="bg-warning/10 border border-warning/30 rounded-lg px-3 py-2 text-xs text-warning">
          Você está no cenário <strong>{scenarioMeta.name}</strong>, de <strong>{scenarioMeta.year}</strong>. O que você mudar aqui{" "}
          <strong>fica salvo neste cenário</strong> e aparece para toda a gestão. O <strong>Real não muda</strong>.
        </div>
      )}

      {sim && !scenarioMeta && (
        <div className="bg-warning/10 border border-warning/30 rounded-lg px-3 py-2 text-xs text-warning">
          Você está em <strong>Cenário Simulado</strong>. Todas as alterações ficam apenas na sua tela — <strong>não gravam no banco</strong>. Use "Resetar" para voltar aos dados reais atuais.
        </div>
      )}

      <Modal open={newOpen} title="Novo cenário de planejamento" onClose={() => setNewOpen(false)} onSubmit={submitNew} submitLabel="Criar cenário">
        <p className="text-sm text-secondary">
          O cenário começa como uma cópia do Real: as salas e a equipe de hoje, com os alunos do ano escolhido. Depois
          você junta turmas e mexe na equipe à vontade, sem alterar o Real.
        </p>
        <div>
          <label className={fieldLabel}>Nome</label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ex.: Otimista, Pessimista…"
            maxLength={60}
            autoFocus
            className={fieldInput}
          />
        </div>
        <div>
          <label className={fieldLabel}>Ano letivo</label>
          <select value={newYear} onChange={(e) => setNewYear(e.target.value)} className={fieldInput}>
            {planYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-secondary">
            {studentsOf(newYear) > 0
              ? `Hoje há ${studentsOf(newYear)} aluno(s) de ${newYear} no cadastro. Dentro do cenário dá para atualizar pelo ActiveSoft.`
              : `Ainda não há alunos de ${newYear} no cadastro: o cenário começa sem alunos. Depois de criar, use o botão ActiveSoft, na aba Alunos, para trazê-los.`}
          </p>
        </div>
      </Modal>

      {/* Abas de vila */}
      <div className="flex gap-2 border-b border-surface-medium">
        {vilas.map((v) => (
          <button
            key={v.id}
            onClick={() => setVila(v.id)}
            className={clsx(
              "px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors",
              vila === v.id
                ? "border-primary text-primary"
                : "border-transparent text-secondary hover:text-primary"
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard Icon={Users} label="Alunos" value={stats.students} />
        <StatCard Icon={UserCheck} label="Equipe Total" value={stats.totalAdults} />
        <StatCard Icon={Clock} label="Disponíveis" value={stats.onShift} />
        <StatCard Icon={Gauge} label="Média Alunos/Adulto" value={stats.ratio} primary />
      </div>
    </div>
  );
}
