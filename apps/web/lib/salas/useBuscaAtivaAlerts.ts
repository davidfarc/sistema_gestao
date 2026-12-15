"use client";

import { useEffect, useState } from "react";

import { buscaAtivaAlerts } from "@/lib/salas/presencaActions";
import type { BuscaAtivaAlert } from "@/lib/salas/types";

/**
 * Alertas da Busca Ativa: faltas seguidas contadas pelas marcações da catraca
 * no ActiveSoft (migration 0095, lib/salas/presenca.ts).
 */
export function useBuscaAtivaAlerts(): { alerts: BuscaAtivaAlert[]; loading: boolean; missing: boolean } {
  const [state, setState] = useState<{ alerts: BuscaAtivaAlert[]; loading: boolean; missing: boolean }>({
    alerts: [],
    loading: true,
    missing: false,
  });
  useEffect(() => {
    let alive = true;
    buscaAtivaAlerts()
      .then((r) => alive && setState({ alerts: r.alerts, loading: false, missing: !!r.missing }))
      .catch(() => alive && setState({ alerts: [], loading: false, missing: false }));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export default useBuscaAtivaAlerts;
