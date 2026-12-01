"use server";

import { surveyMove } from "@/lib/board/cardOps";
import { createAdminClient } from "@/lib/supabase/admin";

const RESOLVIDO = ["Sim", "Em parte", "Não"] as const;

export interface SurveyAnswers {
  resolvido: string;
  justificativa: string;
  notaEncaminhamento: number;
  notaAtendimento: number;
  recomendacao: number;
  porque: string;
}

const score = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10;

/**
 * Resposta da pesquisa de satisfação (página pública, sem login). Quem prova o
 * direito de responder é o link único (64 caracteres); o banco grava uma vez só,
 * comenta no card e o card segue para "Feedback recebido".
 */
export async function answerSurvey(token: string, a: SurveyAnswers): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { ok: false, error: "Link inválido." };
  if (!(RESOLVIDO as readonly string[]).includes(a.resolvido)) return { ok: false, error: "Diga se a sua demanda foi resolvida." };
  if (!score(a.notaEncaminhamento) || !score(a.notaAtendimento) || !score(a.recomendacao)) {
    return { ok: false, error: "Responda as três notas, de 0 a 10." };
  }

  const db = createAdminClient();
  const { data, error } = await db.rpc("meeting_survey_answer" as never, {
    p_token: token,
    p_answers: {
      resolvido: a.resolvido,
      justificativa: a.justificativa.trim().slice(0, 2000),
      nota_encaminhamento: a.notaEncaminhamento,
      nota_atendimento: a.notaAtendimento,
      recomendacao: a.recomendacao,
      porque: a.porque.trim().slice(0, 2000),
    },
  } as never);
  if (error) return { ok: false, error: "Não foi possível registrar agora. Tente de novo em instantes." };
  const res = data as { ok?: boolean; erro?: string; card_id?: string; confirmed_by?: string } | null;
  if (!res?.ok) {
    return { ok: false, error: res?.erro === "já respondida" ? "Esta pesquisa já foi respondida. Obrigado!" : "Esta pesquisa não está mais aberta." };
  }
  if (res.card_id && res.confirmed_by) await surveyMove(res.confirmed_by, res.card_id, "respondida").catch(() => null);
  return { ok: true };
}
