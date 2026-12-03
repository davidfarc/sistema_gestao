/**
 * Quadro de Matrículas (migration 0078): etapas e tarefas. A ordem das etapas
 * é a ordem deste array (dá para mudar depois). Usado no servidor e na tela.
 */

export type TaskState = "feito" | "na" | "pendente";
export interface TaskDef {
  key: string;
  label: string;
  /** Marcada pelo sistema (as fichas); a equipe não marca à mão. */
  auto?: boolean;
  /** Pode ser "não se aplica". */
  optional?: boolean;
  /** Documento (vai para a pasta do aluno no Drive). */
  doc?: boolean;
  hint?: string;
}
export interface StageDef {
  id: string;
  label: string;
  tasks: TaskDef[];
}

export const DOCS: TaskDef[] = [
  { key: "doc_certidao", label: "Certidão de nascimento" },
  { key: "doc_sus", label: "Cópia da carteira do SUS ou do plano de saúde" },
  { key: "doc_resp_financeiro", label: "Documento do responsável financeiro" },
  { key: "doc_residencia", label: "Comprovante de residência" },
  { key: "doc_vacina", label: "Cópia do cartão de vacinação" },
  {
    key: "doc_foto",
    label: "Foto 3x4",
    hint: "Pode ser uma foto do rosto tirada no celular.",
  },
  {
    key: "doc_parecer",
    label: "Parecer oftalmológico e pediátrico (com avaliação dermatológica)",
  },
  { key: "doc_quitacao", label: "Declaração de quitação" },
  { key: "doc_vinculo", label: "Declaração de vínculo escolar" },
  { key: "doc_historico", label: "Transferência / histórico escolar" },
  {
    key: "doc_pastor",
    label: "Declaração de Pastor e Missionário",
    hint: "Para o desconto de 50%.",
  },
].map((d) => ({ ...d, doc: true, optional: true }));

export const STAGES: StageDef[] = [
  {
    id: "fichas",
    label: "Fichas",
    tasks: [
      {
        key: "ficha1",
        label: "Ficha 1 (Cadastro de Matrícula) enviada",
        auto: true,
      },
      {
        key: "ficha2",
        label: "Ficha 2 (Ficha do Estudante) enviada",
        auto: true,
      },
    ],
  },
  { id: "documentos", label: "Documentos", tasks: DOCS },
  {
    id: "pagamento",
    label: "Pagamento",
    tasks: [{ key: "pagamento", label: "Pagamento da matrícula confirmado" }],
  },
  {
    id: "anamnese",
    label: "Anamnese",
    tasks: [
      { key: "anamnese_agendada", label: "Anamnese agendada" },
      { key: "anamnese_realizada", label: "Anamnese realizada" },
    ],
  },
  {
    id: "devolutiva",
    label: "Devolutiva",
    tasks: [{ key: "devolutiva", label: "Devolutiva feita à família" }],
  },
  { id: "concluido", label: "Concluído", tasks: [] },
];

export const STAGE_IDS = STAGES.map((s) => s.id);
export const ALL_TASKS = STAGES.flatMap((s) => s.tasks);

export type TaskMap = Record<
  string,
  {
    s: "feito" | "na";
    at?: string;
    by?: string;
    files?: { id: string; name: string }[];
  }
>;

/** Situação de uma tarefa: as fichas vêm do envio; o resto, do que a equipe marcou. */
export function taskState(
  key: string,
  tasks: TaskMap,
  submitted: Record<string, string>,
): TaskState {
  if (key === "ficha1")
    return submitted.cadastro_matricula ? "feito" : "pendente";
  if (key === "ficha2") return submitted.ficha_estudante ? "feito" : "pendente";
  return tasks[key]?.s ?? "pendente";
}

export function stageDone(
  stage: StageDef,
  tasks: TaskMap,
  submitted: Record<string, string>,
): boolean {
  return stage.tasks.every(
    (t) => taskState(t.key, tasks, submitted) !== "pendente",
  );
}

/** Tarefas pendentes das etapas ANTES da atual (o card avançou sem elas). */
export function pendingBehind(
  stage: string,
  tasks: TaskMap,
  submitted: Record<string, string>,
): TaskDef[] {
  const i = STAGE_IDS.indexOf(stage);
  return STAGES.slice(0, Math.max(0, i)).flatMap((s) =>
    s.tasks.filter((t) => taskState(t.key, tasks, submitted) === "pendente"),
  );
}

/**
 * Automação: a partir da etapa atual, enquanto ela estiver completa, vai para
 * a próxima. Nunca volta. Devolve a etapa final (igual à atual = não mexe).
 */
export function autoAdvance(
  stage: string,
  tasks: TaskMap,
  submitted: Record<string, string>,
): string {
  let i = STAGE_IDS.indexOf(stage);
  if (i < 0) return stage;
  while (i < STAGES.length - 1 && stageDone(STAGES[i]!, tasks, submitted)) i++;
  return STAGE_IDS[i] ?? stage;
}
