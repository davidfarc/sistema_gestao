/**
 * Envios do sistema pela API oficial do WhatsApp (Meta) e as variáveis que cada
 * um oferece aos templates. O link único vai sempre no BOTÃO do template.
 */

export type Purpose =
  | "ficha_cadastro"
  | "ficha_estudante"
  | "pesquisa_reuniao"
  | "matricula_inicio"
  | "anamnese_liberada"
  | "devolutiva_liberada"
  | "agendamento_confirmado"
  | "agendamento_lembrete"
  | "transferencia_pendente";
export type Source =
  | "responsavel"
  | "aluno"
  | "quem_atendeu"
  | "escola"
  | "tipo"
  | "dia_hora"
  | "quando"
  | "hora"
  | "psicologa"
  | "local"
  | "prazo";

export const SOURCES: Record<Source, { label: string; example: string }> = {
  responsavel: { label: "Nome do responsável", example: "Maria" },
  aluno: { label: "Nome do aluno", example: "Pedro" },
  quem_atendeu: { label: "Quem atendeu a reunião", example: "Rebeca" },
  escola: { label: "Nome da escola", example: "Eccoprime" },
  tipo: { label: "Tipo do agendamento", example: "anamnese" },
  dia_hora: { label: "Dia e hora do agendamento", example: "terça, 09/12, às 14:00" },
  quando: { label: "Quando (amanhã, hoje, daqui a 1 hora)", example: "amanhã" },
  hora: { label: "Hora do agendamento", example: "14:00" },
  psicologa: { label: "Psicóloga", example: "Ana" },
  local: { label: "Local ou link da reunião", example: "na escola" },
  prazo: { label: "Prazo da transferência definitiva", example: "15/02/2027" },
};

export const PURPOSES: Record<
  Purpose,
  {
    label: string;
    /** Começo do link do botão ("" = template sem botão). */
    path: string;
    sources: Source[];
    suggestion: { body: string; variables: Source[]; button: string };
  }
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
  matricula_inicio: {
    label: "Início da matrícula (link e lembrete dos documentos)",
    path: "matricula",
    sources: ["responsavel", "aluno", "escola"],
    suggestion: {
      body: "Olá, {{1}}! Que bom ter {{2}} com a gente. A matrícula é feita pelo link abaixo: comece enviando os documentos. O link é só da sua família e o que você enviar fica salvo.",
      variables: ["responsavel", "aluno"],
      button: "Abrir matrícula",
    },
  },
  anamnese_liberada: {
    label: "Anamnese liberada (agendar pelo link)",
    path: "matricula",
    sources: ["responsavel", "aluno", "escola"],
    suggestion: {
      body: "Olá, {{1}}! O contrato de {{2}} está assinado e o pagamento foi confirmado. Agora você já pode agendar a anamnese (conversa com a psicóloga da escola) pelo botão abaixo.",
      variables: ["responsavel", "aluno"],
      button: "Agendar anamnese",
    },
  },
  devolutiva_liberada: {
    label: "Devolutiva liberada (agendar pelo link)",
    path: "matricula",
    sources: ["responsavel", "aluno", "escola"],
    suggestion: {
      body: "Olá, {{1}}! A prova de sondagem de {{2}} foi feita. Agora agende a devolutiva com a psicóloga (30 minutos, online pelo Google Meet) pelo botão abaixo.",
      variables: ["responsavel", "aluno"],
      button: "Agendar devolutiva",
    },
  },
  agendamento_confirmado: {
    label: "Agendamento confirmado (anamnese ou devolutiva)",
    path: "",
    sources: ["responsavel", "tipo", "aluno", "dia_hora", "psicologa", "local", "escola"],
    suggestion: {
      body: "Olá, {{1}}! A {{2}} de {{3}} está confirmada para {{4}}, com {{5}}, {{6}}. Se precisar remarcar, fale com a secretaria.",
      variables: ["responsavel", "tipo", "aluno", "dia_hora", "psicologa", "local"],
      button: "",
    },
  },
  agendamento_lembrete: {
    label: "Lembrete do agendamento (véspera, dia e 1 hora antes)",
    path: "",
    sources: ["responsavel", "tipo", "aluno", "quando", "hora", "local", "escola"],
    suggestion: {
      body: "Olá, {{1}}! Lembrete: a {{2}} de {{3}} é {{4}}, às {{5}}, {{6}}. Até lá!",
      variables: ["responsavel", "tipo", "aluno", "quando", "hora", "local"],
      button: "",
    },
  },
  transferencia_pendente: {
    label: "Transferência definitiva pendente (cobrança em janeiro e fevereiro)",
    path: "matricula",
    sources: ["responsavel", "aluno", "prazo", "escola"],
    suggestion: {
      body: "Olá, {{1}}! Ainda não recebemos a transferência definitiva (histórico escolar) de {{2}}. O prazo de entrega é {{3}}. Se você já enviou por outro canal, desconsidere esta mensagem. Se ainda não enviou, envie pelo botão abaixo.",
      variables: ["responsavel", "aluno", "prazo"],
      button: "Enviar documento",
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
