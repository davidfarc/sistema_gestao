import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { isActiveStudent, todayISO } from "./logic";
import { absenceAlerts, marksToDays, mergeDays, type PresenceStudent } from "./presenca";
import type { BuscaAtivaAlert, Student } from "./types";

/**
 * Presença pela catraca (migration 0095). O cron do Worker chama
 * runPresenceSync a cada 5 minutos: a cada vez, consulta no ActiveSoft os
 * alunos ativos que estão há mais tempo sem consulta (BATCH por vez), e só
 * guarda os dias com marcação. Com ~500 alunos, cada um é revisto algumas
 * vezes por dia sem estourar o limite de chamadas do Worker.
 */

const DEFAULT_URL = "https://siga.activesoft.com.br/api/v0";
const BATCH = 25;
const STALE_MS = 3 * 60 * 60 * 1000; // revê cada aluno a cada 3 horas

type Db = ReturnType<typeof createAdminClient>;

function activeStudents(state: Record<string, unknown> | null): PresenceStudent[] {
  const raw = state?.students;
  const list: Student[] = Array.isArray(raw)
    ? (raw as Student[])
    : raw && typeof raw === "object"
      ? (Object.values(raw) as Student[])
      : [];
  return list
    .filter((s) => s && s.id !== undefined && s.id !== null && s.name && isActiveStudent(s))
    .filter((s) => /^\d+$/.test(String(s.id))) // só ids do ActiveSoft
    .map((s) => ({ id: String(s.id), name: s.name, roomKey: String(s.roomId ?? "sem-turma") }));
}

async function fetchDays(base: string, token: string, studentId: string): Promise<string[]> {
  const url = `${base.replace(/\/+$/, "")}/listar_frequencia_aluno/?aluno_id=${encodeURIComponent(studentId)}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      redirect: "manual",
    });
    if (res.status === 502 && attempt < 2) continue;
    if (!res.ok) throw new Error(`ActiveSoft respondeu ${res.status}`);
    const body = (await res.json()) as { resultados?: unknown[]; results?: unknown[] } | unknown[];
    const rows = Array.isArray(body) ? body : (body.resultados ?? body.results ?? []);
    return marksToDays(rows);
  }
}

async function syncOrg(db: Db, org: string, state: Record<string, unknown> | null, base: string, token: string) {
  const students = activeStudents(state);
  if (students.length === 0) return { checked: 0, failed: 0 };
  const { data: rows } = await db
    .from("presenca_aluno")
    .select("student_id, days, checked_at")
    .eq("organization_id", org);
  const known = new Map<string, { days: string[]; checked: number }>();
  for (const r of (rows ?? []) as { student_id: string; days: string[] | null; checked_at: string | null }[]) {
    known.set(r.student_id, { days: r.days ?? [], checked: r.checked_at ? Date.parse(r.checked_at) : 0 });
  }
  const now = Date.now();
  const due = students
    .map((s) => ({ id: s.id, checked: known.get(s.id)?.checked ?? 0 }))
    .filter((s) => now - s.checked > STALE_MS)
    .sort((a, b) => a.checked - b.checked)
    .slice(0, BATCH);

  const today = todayISO();
  let checked = 0;
  let failed = 0;
  for (const s of due) {
    try {
      const fresh = await fetchDays(base, token, s.id);
      const days = mergeDays(known.get(s.id)?.days ?? [], fresh, today);
      const { error } = await db
        .from("presenca_aluno")
        .upsert(
          { organization_id: org, student_id: s.id, days, checked_at: new Date().toISOString() },
          { onConflict: "organization_id,student_id" },
        );
      if (error) throw new Error(error.message);
      checked++;
    } catch (e) {
      failed++;
      if (failed === 1) console.error("Presença pela catraca:", s.id, e instanceof Error ? e.message : e);
      if (failed >= 3) break; // ActiveSoft fora do ar: tenta no próximo ciclo
    }
  }
  return { checked, failed };
}

export async function runPresenceSync(): Promise<{ checked: number; failed: number; skipped?: string }> {
  const token = process.env.ACTIVESOFT_API_TOKEN;
  if (!token) return { checked: 0, failed: 0, skipped: "sem ACTIVESOFT_API_TOKEN" };
  const base = process.env.ACTIVESOFT_API_URL || DEFAULT_URL;
  const db = createAdminClient();
  const { data, error } = await db.from("sala_state").select("organization_id, state");
  if (error) return { checked: 0, failed: 0, skipped: error.message };
  let checked = 0;
  let failed = 0;
  for (const row of (data ?? []) as { organization_id: string; state: Record<string, unknown> | null }[]) {
    const r = await syncOrg(db, row.organization_id, row.state, base, token);
    checked += r.checked;
    failed += r.failed;
  }
  return { checked, failed };
}

/** Alertas de faltas seguidas da organização (para a tela da Busca Ativa). */
export async function loadAbsenceAlerts(org: string): Promise<{ alerts: BuscaAtivaAlert[]; missing?: boolean }> {
  const db = createAdminClient();
  const [{ data: st }, pres] = await Promise.all([
    db.from("sala_state").select("state").eq("organization_id", org).maybeSingle(),
    db.from("presenca_aluno").select("student_id, days").eq("organization_id", org),
  ]);
  if (pres.error) return { alerts: [], missing: true };
  const presence = new Map<string, string[]>();
  for (const r of (pres.data ?? []) as { student_id: string; days: string[] | null }[]) {
    presence.set(r.student_id, r.days ?? []);
  }
  const students = activeStudents((st?.state as Record<string, unknown>) ?? null);
  return { alerts: absenceAlerts(students, presence, todayISO()) };
}
