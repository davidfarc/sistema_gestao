"use client";

import { PictureInPicture2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { LastTimer, RunningTimer } from "@/lib/time/actions";
import { fmtClock } from "@/lib/time/format";

/**
 * Mini cronômetro flutuante (como o do Google Meet): uma janelinha sempre por
 * cima das outras, com o tempo e o botão play/pausa, para a pessoa trabalhar em
 * outros programas sem perder o cronômetro de vista. Usa a "janela flutuante de
 * documento" do Chrome e do Edge no computador; nos outros navegadores o botão
 * não aparece. A janela só abre com um clique e fecha junto com a aba do sistema.
 */

type PipApi = { requestWindow(opts: { width: number; height: number }): Promise<Window> };
const pipApi = (): PipApi | null =>
  typeof window !== "undefined" && "documentPictureInPicture" in window
    ? ((window as unknown as { documentPictureInPicture: PipApi }).documentPictureInPicture ?? null)
    : null;

const C = { brand: "#0f5c3a", ink: "#12261d", muted: "#55665d", line: "#d3ddd7", warn: "#8a5a00", warnBg: "#fff6e0" };

export function MiniTimer({
  running,
  last,
  seconds,
  busy,
  onPause,
  onResume,
}: {
  running: RunningTimer | null;
  last: LastTimer | null;
  seconds: number;
  busy: boolean;
  onPause: () => void;
  onResume: (cardId: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [win, setWin] = useState<Window | null>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);

  useEffect(() => setSupported(!!pipApi()), []);

  // Os cliques na janelinha (outro documento) são lidos por um ouvinte nativo:
  // eventos do React não atravessam para fora do documento principal.
  const actions = useRef({ onPause, onResume, last, busy });
  actions.current = { onPause, onResume, last, busy };

  async function open() {
    const api = pipApi();
    if (!api || win) return;
    try {
      const w = await api.requestWindow({ width: 320, height: 150 });
      w.document.title = "Cronômetro · Eccoprime";
      Object.assign(w.document.body.style, {
        margin: "0",
        fontFamily: "Inter, 'Segoe UI', system-ui, sans-serif",
        background: "#ffffff",
        color: C.ink,
      });
      const el = w.document.createElement("div");
      w.document.body.appendChild(el);
      el.addEventListener("click", (e) => {
        const act = (e.target as Element | null)?.closest?.("[data-act]")?.getAttribute("data-act");
        const a = actions.current;
        if (!act || a.busy) return;
        if (act === "pause") a.onPause();
        if (act === "resume" && a.last) a.onResume(a.last.cardId);
      });
      w.addEventListener("pagehide", () => {
        setWin(null);
        setRoot(null);
      });
      setWin(w);
      setRoot(el);
    } catch {
      // O navegador recusou (sem clique, ou recurso desligado): fica tudo como está.
    }
  }

  // Fecha a janelinha se o componente sair da tela.
  useEffect(() => () => win?.close(), [win]);

  if (!supported) return null;

  const btn = (bg: string): React.CSSProperties => ({
    border: "none",
    borderRadius: 999,
    background: bg,
    color: "#fff",
    width: 48,
    height: 48,
    fontSize: 20,
    cursor: busy ? "default" : "pointer",
    opacity: busy ? 0.6 : 1,
    flexShrink: 0,
  });

  const panel = (
    <div style={{ display: "grid", gap: 8, padding: 14, boxSizing: "border-box", height: "100vh", alignContent: "center" }}>
      {running ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button type="button" data-act="pause" aria-label="Pausar" title="Pausar" disabled={busy} style={btn(C.brand)}>
            ❚❚
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: C.brand }}>
              {fmtClock(seconds)}
            </div>
            <div style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              #{running.cardNumber} · {running.cardTitle}
            </div>
          </div>
        </div>
      ) : last ? (
        <>
          {last.autoStopped && (
            <div style={{ fontSize: 12, color: C.warn, background: C.warnBg, borderRadius: 8, padding: "6px 8px" }}>
              Pausado automaticamente às 17h. Ainda está trabalhando? Toque em continuar.
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              aria-label="Continuar"
              title="Continuar"
              data-act="resume"
              disabled={busy}
              style={btn("#6f9a17")}
            >
              ▶
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>Pausado</div>
              <div style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                #{last.cardNumber} · {last.cardTitle}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 13, color: C.muted }}>Nenhum cronômetro ligado. Ligue um card em Minhas demandas.</div>
      )}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={open}
        disabled={!!win}
        title="Abre uma janelinha que fica por cima dos outros programas"
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
      >
        <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
        {win ? "Mini cronômetro aberto" : "Mini cronômetro"}
      </button>
      {root && createPortal(panel, root)}
    </>
  );
}
