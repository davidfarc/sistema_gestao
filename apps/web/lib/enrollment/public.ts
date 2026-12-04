"use server";

import { headers } from "next/headers";

import { sendMail } from "@/lib/anamnese/mail";
import { publicDates, publicSlots } from "@/lib/anamnese/public-availability";
import { guardiansFromFicha1 } from "@/lib/guardians/bank";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  EMPTY_NEGOTIATION,
  negotiationSummary,
  type NegotiationData,
} from "./negotiation";
import {
  bookForProcess,
  familyMayBook,
  loadProc,
  segmentForTurma,
  turmaOf,
} from "./anamnese";
import { journeys, waitsNegotiation, type Journey } from "./journey";
import { fieldIds, formAnswers, FORMS, sanitize } from "./forms";
import { advanceAfterSubmit } from "./process-auto";
import { DOCS, type TaskMap } from "./process";
import { changedFields, currentEditor, logEdit } from "./log";
import { cleanAnswers, sectionErrors, type Answers, type Lang } from "./schema";

/**
 * Lado da FAMÍLIA das fichas de matrícula (página pública, sem login). Quem
 * prova o direito é o link: 64 caracteres aleatórios, com prazo. Nenhum dado
 * vai no endereço. Cada gravação aceita só os campos que existem na ficha.
 */

const TOKEN = /^[0-9a-f]{64}$/;
const MAX_CHILDREN = 6;

export interface FamilyView {
  label: string;
  family: Answers;
  children: {
    id: string;
    position: number;
    data: Record<string, Answers>;
    submitted: Record<string, string>;
    journey?: Journey;
  }[];
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function family(token: string) {
  if (!TOKEN.test(token)) return null;
  const { data } = await createAdminClient()
    .from("enrollment_family" as never)
    .select("id, organization_id, label, data, expires_at")
    .eq("token", token)
    .maybeSingle();
  const f = data as {
    id: string;
    organization_id: string;
    label: string;
    data: Answers;
    expires_at: string;
  } | null;
  if (!f || Date.parse(f.expires_at) < Date.now()) return null;
  return f;
}

/**
 * Negociação de cada filho (0079), para a ciência na Ficha 1: entra nas
 * respostas como "negociacao_status" e "negociacao_resumo" (não são salvas).
 */
async function negotiationAnswers(
  childIds: string[],
): Promise<Map<string, Answers>> {
  const out = new Map<string, Answers>();
  if (!childIds.length) return out;
  const { data, error } = await createAdminClient()
    .from("enrollment_process" as never)
    .select("child_id, enrollment_negotiation(status, data)")
    .in("child_id", childIds);
  if (error) return out; // sem a 0079: segue sem negociação
  for (const p of (data ?? []) as unknown as {
    child_id: string;
    enrollment_negotiation: { status: string; data: NegotiationData }[] | null;
  }[]) {
    const live = (p.enrollment_negotiation ?? []).find(
      (n) => n.status !== "cancelada",
    );
    if (live)
      out.set(p.child_id, {
        negociacao_status: live.status,
        negociacao_resumo: negotiationSummary({
          ...EMPTY_NEGOTIATION,
          ...live.data,
        }).join(" · "),
      });
  }
  return out;
}

export async function loadFamily(
  token: string,
): Promise<Result<{ view: FamilyView }>> {
  const f = await family(token);
  if (!f)
    return {
      ok: false,
      error: "Link inválido ou vencido. Peça um novo à secretaria.",
    };
  const { data } = await createAdminClient()
    .from("enrollment_child" as never)
    .select("id, position, data, submitted")
    .eq("family_id", f.id)
    .order("position");
  return {
    ok: true,
    view: {
      label: f.label,
      family: f.data ?? {},
      children: await (async () => {
        const kids = (data ?? []) as unknown as FamilyView["children"];
        const [neg, paths] = await Promise.all([
          negotiationAnswers(kids.map((c) => c.id)),
          journeys(kids.map((c) => c.id)),
        ]);
        return kids.map((c) => {
          const d = c.data ?? {};
          const n = neg.get(c.id);
          return {
            ...c,
            data: n
              ? {
                  ...d,
                  cadastro_matricula: { ...(d.cadastro_matricula ?? {}), ...n },
                }
              : d,
            submitted: c.submitted ?? {},
            journey: paths.get(c.id),
          };
        });
      })(),
    },
  };
}

function pick(patch: Record<string, unknown>, allowed: Set<string>): Answers {
  const out: Answers = {};
  for (const [k, v] of Object.entries(patch))
    if (allowed.has(k)) out[k] = sanitize(v);
  return out;
}

/** Salva sozinho, aos poucos: dados da família (valem para todos os filhos). */
export async function saveFamily(
  token: string,
  formId: string,
  patch: Record<string, unknown>,
): Promise<Result> {
  const form = FORMS[formId];
  const f = await family(token);
  if (!form || !f) return { ok: false, error: "Link inválido ou vencido." };
  const picked = pick(patch, fieldIds(form, "familia"));
  const data = { ...(f.data ?? {}), ...picked };
  const { error } = await createAdminClient()
    .from("enrollment_family" as never)
    .update({ data, updated_at: new Date().toISOString() } as never)
    .eq("id", f.id);
  if (error)
    return { ok: false, error: "Não foi possível salvar. Confira a internet." };
  await logEdit({
    organizationId: f.organization_id,
    familyId: f.id,
    formId,
    action: "edicao",
    fields: changedFields(f.data ?? {}, picked),
    editor: await currentEditor(),
  });
  return { ok: true };
}

async function child(familyId: string, childId: string) {
  const { data } = await createAdminClient()
    .from("enrollment_child" as never)
    .select("id, data, submitted")
    .eq("id", childId)
    .eq("family_id", familyId)
    .maybeSingle();
  return data as {
    id: string;
    data: Record<string, Answers>;
    submitted: Record<string, string>;
  } | null;
}

/** Salva sozinho, aos poucos: dados de um filho nesta ficha. */
export async function saveChild(
  token: string,
  formId: string,
  childId: string,
  patch: Record<string, unknown>,
): Promise<Result> {
  const form = FORMS[formId];
  const f = await family(token);
  if (!form || !f) return { ok: false, error: "Link inválido ou vencido." };
  const c = await child(f.id, childId);
  if (!c) return { ok: false, error: "Ficha não encontrada." };
  const current = c.data ?? {};
  const picked = pick(patch, fieldIds(form, "crianca"));
  const data = {
    ...current,
    [formId]: { ...(current[formId] ?? {}), ...picked },
  };
  const { error } = await createAdminClient()
    .from("enrollment_child" as never)
    .update({ data, updated_at: new Date().toISOString() } as never)
    .eq("id", c.id);
  if (error)
    return { ok: false, error: "Não foi possível salvar. Confira a internet." };
  // Compara com o que a pessoa via (inclui o que veio pré-preenchido da Ficha 1).
  const before = formAnswers(formId, {}, current);
  await logEdit({
    organizationId: f.organization_id,
    familyId: f.id,
    childId: c.id,
    formId,
    action: "edicao",
    fields: changedFields(before, picked),
    editor: await currentEditor(),
  });
  return { ok: true };
}

/** Mais um filho na mesma família: só a parte da criança começa em branco. */
export async function addChild(
  token: string,
): Promise<Result<{ id: string; journey?: Journey }>> {
  const f = await family(token);
  if (!f) return { ok: false, error: "Link inválido ou vencido." };
  const db = createAdminClient();
  const { count } = await db
    .from("enrollment_child" as never)
    .select("id", { count: "exact", head: true })
    .eq("family_id", f.id);
  if ((count ?? 0) >= MAX_CHILDREN)
    return {
      ok: false,
      error: "Limite de filhos nesta ficha. Fale com a secretaria.",
    };
  const { data, error } = await db
    .from("enrollment_child" as never)
    .insert({
      organization_id: f.organization_id,
      family_id: f.id,
      position: count ?? 0,
    } as never)
    .select("id")
    .single();
  if (error || !data)
    return { ok: false, error: "Não foi possível adicionar. Tente de novo." };
  const id = (data as { id: string }).id;
  await logEdit({
    organizationId: f.organization_id,
    familyId: f.id,
    childId: id,
    formId: "cadastro_matricula",
    action: "novo_filho",
    editor: await currentEditor(),
  });
  return { ok: true, id, journey: (await journeys([id])).get(id) };
}

const DOC_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

/** Documento anexado (ex.: decisão judicial): vai para o armazenamento PRIVADO. */
export async function uploadDoc(
  token: string,
  formData: FormData,
): Promise<Result<{ value: string }>> {
  const f = await family(token);
  if (!f) return { ok: false, error: "Link inválido ou vencido." };
  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Arquivo inválido." };
  const ext = DOC_TYPES[file.type];
  if (!ext) return { ok: false, error: "Envie PDF ou foto (JPG, PNG)." };
  if (file.size > 10 * 1024 * 1024)
    return { ok: false, error: "Arquivo muito grande (máximo 10 MB)." };
  const path = `${f.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await createAdminClient()
    .storage.from("enrollment-docs")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error)
    return {
      ok: false,
      error: "Não foi possível enviar o arquivo. Tente de novo.",
    };
  // O valor guardado é só o caminho interno e o nome original; o arquivo só abre por link temporário da equipe.
  return { ok: true, value: `${path}|${file.name.slice(0, 120)}` };
}

const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

/** Envia a ficha de um filho: confere tudo, registra e manda o comprovante. */
export async function submitChild(
  token: string,
  formId: string,
  childId: string,
  lang: Lang,
): Promise<
  | Result
  | { ok: false; error: string; sections: { id: string; fields: string[] }[] }
> {
  const form = FORMS[formId];
  const f = await family(token);
  if (!form || !f) return { ok: false, error: "Link inválido ou vencido." };
  const c = await child(f.id, childId);
  if (!c) return { ok: false, error: "Ficha não encontrada." };
  // Caminho da família: negociação aceita e documentos resolvidos antes das fichas (a equipe pode liberar).
  const path = (await journeys([c.id])).get(c.id);
  if (
    path &&
    (!path.released || waitsNegotiation(path)) &&
    (await currentEditor()).kind === "familia"
  ) {
    return {
      ok: false,
      error:
        lang === "pt"
          ? "Antes das fichas, conclua a negociação e o envio dos documentos."
          : "Before the forms, complete the negotiation and the documents.",
      sections: [],
    };
  }
  const neg =
    formId === "cadastro_matricula"
      ? (await negotiationAnswers([c.id])).get(c.id)
      : undefined;
  const answers = {
    ...formAnswers(formId, f.data ?? {}, c.data ?? {}),
    ...(neg ?? {}),
  };
  if (neg && neg.negociacao_status !== "aceita") {
    return {
      ok: false,
      error:
        lang === "pt"
          ? "A ficha de negociação ainda aguarda o aceite do responsável financeiro."
          : "The negotiation form is still waiting for the financial guardian's acceptance.",
      sections: [],
    };
  }

  const problems = form.sections
    .map((s) => ({
      id: s.id,
      fields: sectionErrors(s, answers, lang).map((e) => e.field),
    }))
    .filter((s) => s.fields.length > 0);
  if (problems.length > 0) {
    return {
      ok: false,
      error:
        lang === "pt"
          ? "Faltam respostas. As seções marcadas precisam de atenção."
          : "Some answers are missing. Check the highlighted sections.",
      sections: problems,
    };
  }

  const now = new Date().toISOString();
  const { error } = await createAdminClient()
    .from("enrollment_child" as never)
    .update({
      submitted: { ...(c.submitted ?? {}), [formId]: now },
      data: {
        ...(c.data ?? {}),
        [formId]: cleanAnswers(
          form.sections.filter((s) => s.level === "crianca"),
          answers,
        ),
      },
      updated_at: now,
    } as never)
    .eq("id", c.id);
  if (error)
    return { ok: false, error: "Não foi possível enviar. Tente de novo." };
  await logEdit({
    organizationId: f.organization_id,
    familyId: f.id,
    childId: c.id,
    formId,
    action: "envio",
    editor: await currentEditor(),
  });
  if (formId === "cadastro_matricula")
    await guardiansFromFicha1(f.organization_id, c.id, answers);
  await advanceAfterSubmit(
    c.id,
    { ...(c.submitted ?? {}), [formId]: now },
    answers.turma,
  );

  // Comprovante no e-mail principal da família. Falhar aqui não desfaz o envio.
  const to =
    typeof answers.fam_email === "string" ? answers.fam_email.trim() : "";
  if (to) {
    const aluno =
      typeof answers.aluno_nome === "string" ? answers.aluno_nome : "";
    const quando = new Date(now).toLocaleString("pt-BR", {
      timeZone: "America/Recife",
    });
    await sendMail(
      to,
      `Comprovante: ${form.title.pt}${aluno ? ` · ${aluno}` : ""}`,
      `<p>Olá!</p><p>Recebemos o <strong>${esc(form.title.pt)}</strong>${aluno ? ` de <strong>${esc(aluno)}</strong>` : ""} em ${esc(quando)}.</p><p>Este e-mail é o comprovante de preenchimento. A secretaria da Eccoprime entrará em contato com os próximos passos.</p><p>Escola Eccoprime</p>`,
    ).catch((e) =>
      console.error(
        "comprovante da ficha:",
        e instanceof Error ? e.message : e,
      ),
    );
  }
  return { ok: true };
}

/** A família diz que um documento "não se aplica" (só os documentos que permitem) ou desfaz. */
export async function setFamilyDocNA(
  token: string,
  childId: string,
  key: string,
  na: boolean,
): Promise<Result<{ journey: Journey | null }>> {
  const f = await family(token);
  if (!f) return { ok: false, error: "Link inválido ou vencido." };
  const c = await child(f.id, childId);
  if (!c) return { ok: false, error: "Ficha não encontrada." };
  const def = DOCS.find((d) => d.key === key);
  if (!def?.familyNA)
    return { ok: false, error: "Este documento é obrigatório." };
  const db = createAdminClient();
  const { data } = await db
    .from("enrollment_process" as never)
    .select("id, tasks")
    .eq("child_id", c.id)
    .maybeSingle();
  const p = data as { id: string; tasks: TaskMap } | null;
  if (!p) return { ok: false, error: "Não foi possível salvar." };
  const tasks: TaskMap = { ...(p.tasks ?? {}) };
  if (tasks[key]?.files?.length)
    return { ok: false, error: "Este documento já foi enviado." };
  if (na) tasks[key] = { s: "na", at: new Date().toISOString(), by: "família" };
  else delete tasks[key];
  const { error } = await db
    .from("enrollment_process" as never)
    .update({ tasks, updated_at: new Date().toISOString() } as never)
    .eq("id", p.id);
  if (error) return { ok: false, error: "Não foi possível salvar." };
  return { ok: true, journey: (await journeys([c.id])).get(c.id) ?? null };
}

/** Caminho atualizado de um filho (depois de enviar um documento). */
export async function childJourney(
  token: string,
  childId: string,
): Promise<Journey | null> {
  const f = await family(token);
  if (!f) return null;
  const c = await child(f.id, childId);
  return c ? ((await journeys([c.id])).get(c.id) ?? null) : null;
}

/* ── Anamnese pelo link (depois do pagamento ou quando a equipe libera) ── */

async function bookableProc(token: string, childId: string) {
  const f = await family(token);
  if (!f) return null;
  const c = await child(f.id, childId);
  if (!c) return null;
  const p = await loadProc({ child_id: c.id }).catch(() => null);
  if (!p || !familyMayBook(p.tasks ?? {})) return null;
  const seg = await segmentForTurma(turmaOf(p));
  return seg ? { p, seg } : null;
}

export async function familyAnamneseDates(
  token: string,
  childId: string,
  month: string,
): Promise<string[]> {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const b = await bookableProc(token, childId);
  return b ? publicDates(b.seg.id, month) : [];
}

export async function familyAnamneseSlots(
  token: string,
  childId: string,
  date: string,
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const b = await bookableProc(token, childId);
  return b ? publicSlots(b.seg.id, date) : [];
}

export async function familyBookAnamnese(
  token: string,
  childId: string,
  slotId: string,
): Promise<Result<{ journey: Journey | null }>> {
  const b = await bookableProc(token, childId);
  if (!b)
    return {
      ok: false,
      error: "O agendamento ainda não está liberado. Fale com a secretaria.",
    };
  const h = await headers();
  const r = await bookForProcess(b.p, slotId, {
    byStaff: false,
    by: "família (pelo link)",
    ip: h.get("cf-connecting-ip"),
  });
  if (!r.ok) return r;
  return {
    ok: true,
    journey: (await journeys([childId])).get(childId) ?? null,
  };
}
