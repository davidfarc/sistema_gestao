"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { loadSalasState, salasWrite } from "@/lib/salas/actions";
import { normalizeState as normalize, schoolHour, todayISO, weekdayFromISO } from "@/lib/salas/logic";
import type { ScenarioMeta } from "@/lib/salas/scenario";
import {
  createScenario as createScenarioAction,
  deleteScenario as deleteScenarioAction,
  listScenarios,
  loadScenario,
  resetScenario as resetScenarioAction,
  scenarioWrite,
} from "@/lib/salas/scenarioActions";
import type { Day, EscolaSimState, Scenario, Shift, Vila } from "@/lib/salas/types";

// Contexto central do módulo Vila.
//
//  - Real     → estado vem do Supabase; escritas gravam no banco E no estado
//               local (otimista), para a tela reagir na hora.
//  - Simulado → para a gestão (canPlan), é um CENÁRIO SALVO (migration 0092):
//               cópia da Vila para um ano letivo, gravada no banco e igual
//               para todos os gestores. O Real nunca é tocado.
//               Para os demais, segue sendo um rascunho LOCAL clonado do Real
//               na primeira troca: nada vai para o banco.

interface SalasCtx {
  vila: Vila;
  day: Day;
  shift: Shift;
  scenario: Scenario;
  /** Ano letivo em exibição, o ano corrente e os anos disponíveis. */
  year: string;
  currentYear: string;
  years: string[];
  setYear: (y: string) => void;
  setVila: (v: Vila) => void;
  setDay: (d: Day) => void;
  setShift: (s: Shift) => void;
  /** Entrar no Simulado devolve "empty" quando a gestão ainda não tem cenário salvo. */
  setScenario: (s: Scenario) => Promise<"ok" | "empty">;
  resetSim: () => Promise<void>;

  /** Cenários salvos (só gestão). */
  canPlan: boolean;
  scenarios: ScenarioMeta[];
  scenarioMeta: ScenarioMeta | null;
  openScenario: (id: string) => Promise<void>;
  createScenario: (name: string, year: string) => Promise<string | null>;
  removeScenario: (id: string) => Promise<string | null>;
  /** O Real (ano corrente), para comparar com o cenário. */
  realData: EscolaSimState | null;

  data: EscolaSimState | null;
  loading: boolean;
  error: string | null;

  /** Pode gravar no Real? Sem isso, o módulo é consulta + Simulado. */
  canEdit: boolean;
  write: (path: string, value: unknown) => Promise<void>;
}

const SalasContext = createContext<SalasCtx | null>(null);

/** Último cenário aberto neste navegador (só o id). */
const LAST_SCENARIO = "salas:ultimo-cenario";

/**
 * Aplica um patch imutável seguindo o caminho "a/b/c".
 * `value` nulo remove a chave — mesma semântica da gravação no servidor.
 */
function setByPath<T>(obj: T, path: string, value: unknown): T {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return (value ?? null) as T;

  const [head, ...rest] = parts;
  const source =
    obj && typeof obj === "object"
      ? Array.isArray(obj)
        ? [...(obj as unknown as unknown[])]
        : { ...(obj as Record<string, unknown>) }
      : {};

  if (rest.length === 0) {
    if (value === null || value === undefined) {
      if (Array.isArray(source)) source.splice(Number(head), 1);
      else delete (source as Record<string, unknown>)[head!];
    } else {
      (source as Record<string, unknown>)[head!] = value;
    }
    return source as T;
  }
  const child = (source as Record<string, unknown>)[head!] ?? {};
  (source as Record<string, unknown>)[head!] = setByPath(child, rest.join("/"), value);
  return source as T;
}

export function SalasProvider({
  children,
  canEdit = false,
  canPlan = false,
}: {
  children: ReactNode;
  canEdit?: boolean;
  /** Gestão: o Simulado é um cenário salvo, não um rascunho local. */
  canPlan?: boolean;
}) {
  const [vila, setVila] = useState<Vila>("vila1");
  // Abre no dia e no turno de agora, no horário da escola (fim de semana: segunda).
  const [day, setDay] = useState<Day>(() => weekdayFromISO(todayISO()) ?? "segunda");
  const [shift, setShift] = useState<Shift>(() => (schoolHour() >= 12 ? "afternoon" : "morning"));
  const [scenario, setScenarioState] = useState<Scenario>("real");
  // null = o ano corrente (o padrão); outro valor = matrículas de outro ano letivo.
  const [pickedYear, setYear] = useState<string | null>(null);

  const [real, setReal] = useState<EscolaSimState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<EscolaSimState | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioMeta[]>([]);
  const [scenarioId, setScenarioId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadSalasState()
      .then((raw) => {
        if (!active) return;
        setReal(normalize(raw));
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!active) return;
        setError(e instanceof Error ? e.message : "Falha ao carregar.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openScenario = useCallback(async (id: string) => {
    const raw = await loadScenario(id);
    if (!raw) {
      setError("Não foi possível abrir o cenário (ele pode ter sido excluído).");
      return;
    }
    setSnapshot(normalize(raw));
    setScenarioId(id);
    setScenarioState("simulated");
    try {
      localStorage.setItem(LAST_SCENARIO, id);
    } catch {
      // sem armazenamento local: só não lembra o último cenário
    }
  }, []);

  const setScenario = useCallback(
    async (s: Scenario): Promise<"ok" | "empty"> => {
      if (s === "real") {
        setScenarioState("real");
        return "ok";
      }
      if (!canPlan) {
        // Rascunho local: clona do Real na primeira vez; reentradas preservam
        // o "e se…" que a pessoa montou.
        setScenarioState("simulated");
        if (!snapshot && real) setSnapshot(structuredClone(real));
        return "ok";
      }
      const list = await listScenarios();
      setScenarios(list);
      if (list.length === 0) return "empty";
      let last: string | null = null;
      try {
        last = localStorage.getItem(LAST_SCENARIO);
      } catch {
        last = null;
      }
      const pick = list.find((x) => x.id === scenarioId) ?? list.find((x) => x.id === last) ?? list[0]!;
      await openScenario(pick.id);
      return "ok";
    },
    [canPlan, snapshot, real, scenarioId, openScenario],
  );

  const createScenario = useCallback(
    async (name: string, year: string): Promise<string | null> => {
      const res = await createScenarioAction(name, year);
      if (!res.ok) return res.error;
      setScenarios(await listScenarios());
      await openScenario(res.scenario.id);
      return null;
    },
    [openScenario],
  );

  const removeScenario = useCallback(
    async (id: string): Promise<string | null> => {
      const res = await deleteScenarioAction(id);
      if (!res.ok) return res.error;
      const list = await listScenarios();
      setScenarios(list);
      if (id === scenarioId) {
        setScenarioId(null);
        setSnapshot(null);
        setScenarioState("real");
      }
      return null;
    },
    [scenarioId],
  );

  const resetSim = useCallback(async () => {
    if (canPlan && scenarioId) {
      const res = await resetScenarioAction(scenarioId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      await openScenario(scenarioId);
      return;
    }
    if (real) setSnapshot(structuredClone(real));
  }, [canPlan, scenarioId, real, openScenario]);

  const saved = scenario === "simulated" && canPlan && scenarioId !== null;
  const base = scenario === "simulated" ? (snapshot ?? real) : real;
  const currentYear = base?.activeYear ?? String(new Date().getFullYear());
  // Num cenário salvo o ano é o do cenário: os alunos dele já são os daquele ano.
  const year = saved ? currentYear : (pickedYear ?? currentYear);
  const otherYear = year !== currentYear;

  const write = useCallback(
    async (rawPath: string, value: unknown) => {
      // Vendo outro ano letivo, a lista de alunos é a daquele ano: as gravações
      // em "students" vão para o lugar dela, sem tocar nos alunos do ano corrente.
      const path =
        otherYear && (rawPath === "students" || rawPath.startsWith("students/"))
          ? `yearStudents/${year}${rawPath.slice("students".length)}`
          : rawPath;
      if (scenario === "simulated") {
        setSnapshot((prev) => {
          const base = prev ?? (real ? structuredClone(real) : normalize(null));
          return setByPath(base, path, value);
        });
        if (saved && scenarioId) {
          const res = await scenarioWrite(scenarioId, path, value);
          if (!res.ok) setError(res.error);
        }
        return;
      }
      // Sem permissão de edição, não aplica nem local: aplicar e depois reverter
      // faria a tela piscar o valor novo, sugerindo que salvou.
      if (!canEdit) {
        setError("Você não tem permissão para editar a Gestão de Vila. Use o modo Simulado.");
        return;
      }
      // Real: aplica local (a tela reage na hora) e persiste.
      setReal((prev) => (prev ? setByPath(prev, path, value) : prev));
      const res = await salasWrite(path, value);
      if (!res.ok) setError(res.error);
    },
    [scenario, real, canEdit, otherYear, year, saved, scenarioId],
  );

  const data = useMemo(
    () => (base && otherYear ? { ...base, students: base.yearStudents?.[year] ?? [] } : base),
    [base, otherYear, year],
  );
  const years = useMemo(() => {
    const set = new Set<string>([currentYear, String(Number(currentYear) + 1), ...Object.keys(base?.yearStudents ?? {})]);
    return [...set].filter((y) => /^\d{4}$/.test(y)).sort();
  }, [currentYear, base?.yearStudents]);

  const scenarioMeta = useMemo(
    () => (saved ? (scenarios.find((x) => x.id === scenarioId) ?? null) : null),
    [saved, scenarios, scenarioId],
  );

  const value: SalasCtx = useMemo(
    () => ({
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
      realData: real,
      data,
      loading,
      error,
      canEdit,
      write,
    }),
    [vila, day, shift, scenario, year, currentYear, years, data, loading, error, canEdit, setScenario, resetSim, write, canPlan, scenarios, scenarioMeta, openScenario, createScenario, removeScenario, real],
  );

  return <SalasContext.Provider value={value}>{children}</SalasContext.Provider>;
}

export function useSalasControls() {
  const ctx = useContext(SalasContext);
  if (!ctx) throw new Error("useSalasControls deve ser usado dentro de <SalasProvider>");
  const { vila, day, shift, scenario, year, currentYear, years, setYear, setVila, setDay, setShift, setScenario, resetSim } = ctx;
  const { canPlan, scenarios, scenarioMeta, openScenario, createScenario, removeScenario } = ctx;
  return {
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
  };
}

export function useSalasScope() {
  const ctx = useContext(SalasContext);
  if (!ctx) throw new Error("useSalasScope deve ser usado dentro de <SalasProvider>");
  return {
    data: ctx.data,
    loading: ctx.loading,
    error: ctx.error,
    scenario: ctx.scenario,
    canEdit: ctx.canEdit,
    scenarioMeta: ctx.scenarioMeta,
    realData: ctx.realData,
  };
}

/** Pode gravar no Real? Para desabilitar controles em vez de deixar falhar. */
export function useSalasCanEdit(): boolean {
  return useContext(SalasContext)?.canEdit ?? false;
}

export function useSalasWrite() {
  const ctx = useContext(SalasContext);
  if (!ctx) throw new Error("useSalasWrite deve ser usado dentro de <SalasProvider>");
  return ctx.write;
}

/** Alias histórico de `useSalasScope` — as telas do módulo o utilizam. */
export const useSalasData = useSalasScope;
