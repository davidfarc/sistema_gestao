/**
 * Envios do sistema pela API oficial do WhatsApp (Meta) e as variáveis que cada
 * um oferece aos templates. O link único vai sempre no BOTÃO do template.
 */

export type Purpose = "ficha_cadastro" | "ficha_estudante" | "pesquisa_reuniao";
export type Source = "responsavel" | "aluno" | "quem_atendeu" | "escola";

export const SOURCES: Record<Source, { label: string; example: string }> = {
  responsavel: { label: "Nome do responsável", example: "Maria" },
  aluno: { label: "Nome do aluno", example: "Pedro" },
  quem_atendeu: { label: "Quem atendeu a reunião", example: "Rebeca" },
  escola: { label: "Nome da escola", example: "Eccoprime" },
};

export const PURPOSES: Record<
  Purpose,
  { label: string; path: string; sources: Source[]; suggestion: { body: string; variables: Source[]; button: string } }
> = {
  ficha_cadastro: {
    label: "Ficha 1 · Ficha do Estudante",
    path: "matricula",
    sources: ["responsavel", "aluno", "escola"],
    suggestion: {
      body: "Olá, {{1}}! Seja bem-vindo(a) à {{2}}. Para concluir a matrícula de {{3}}, preencha o cadastro pelo botão abaixo. O link é só da sua família; o que você preencher fica salvo.",
      variables: ["responsavel", "escola", "aluno"],
      button: "Preencher cadastro",
    },
  },
  ficha_estudante: {
    label: "Ficha 2 · Ficha de Saúde e Rotina",
    path: "matricula",
    sources: ["responsavel", "aluno", "escola"],
    suggestion: {
      body: "Olá, {{1}}! Para cuidarmos bem de {{2}}, preencha a Ficha de Saúde e Rotina pelo botão abaixo: saúde, quem pode buscar e rotina.",
      variables: ["responsavel", "aluno"],
      button: "Preencher ficha",
    },
  },
  pesquisa_reuniao: {
    label: "Pesquisa de satisfação pós-reunião",
    path: "pesquisa",
    sources: ["responsavel", "quem_atendeu", "escola"],
    suggestion: {
      body: "Olá, {{1}}! Obrigado pela reunião com {{2}}. Sua opinião nos ajuda a melhorar: pode responder a uma pesquisa rápida, de 1 minuto?",
      variables: ["responsavel", "quem_atendeu"],
      button: "Responder pesquisa",
    },
  },
};

/** Quantas variáveis {{n}} o texto usa (e se estão em sequência 1..n). */
export function countVars(body: string): number | null {
  const nums = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  if (!nums.length) return 0;
  const max = Math.max(...nums);
  for (let i = 1; i <= max; i++) if (!nums.includes(i)) return null;
  return max;
}
