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
  /** A família pode dizer que "não se aplica" (ex.: documentos da escola anterior). */
  familyNA?: boolean;
  /** Não segura o card: fica como selo até ser marcada (ex.: 1ª mensalidade). */
  nonBlocking?: boolean;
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
  {
    key: "doc_quitacao",
    label: "Declaração de quitação",
    familyNA: true,
    hint: "Da escola anterior.",
  },
  {
    key: "doc_vinculo",
    label: "Declaração de vínculo escolar",
    familyNA: true,
    hint: "Da escola anterior.",
  },
  {
    key: "doc_historico",
    label: "Transferência / histórico escolar",
    familyNA: true,
    hint: "Da escola anterior.",
  },
  {
    key: "doc_pastor",
    label: "Declaração de Pastor e Missionário",
    hint: "Para o desconto de 50%.",
    familyNA: true,
  },
].map((d) => ({ ...d, doc: true, optional: true }));

export const STAGES: StageDef[] = [
  {
    id: "negociacao",
    label: "Negociação",
    tasks: [
      {
        key: "negociacao",
        label: "Ficha de negociação aceita",
        doc: true,
        optional: true,
        hint: 'Aceite eletrônico pelo link, ou anexe a ficha assinada à mão. Sem desconto: "não se aplica".',
      },
    ],
  },
  { id: "documentos", label: "Documentos", tasks: DOCS },
  {
    id: "fichas",
    label: "Fichas",
    tasks: [
      {
        key: "ficha1",
        label: "Ficha 1 (Ficha do Estudante) enviada",
        auto: true,
      },
      {
        key: "ficha2",
        label: "Ficha 2 (Ficha de Saúde e Rotina) enviada",
        auto: true,
      },
    ],
  },
  {
    id: "contrato",
    label: "Contrato",
    tasks: [
      {
        key: "contrato",
        label: "Contrato emitido no ActiveSoft e enviado à família",
        hint: "Ao marcar, o agendamento da anamnese abre no link da família.",
      },
      {
        key: "pagamento",
        label: "1ª mensalidade paga",
        nonBlocking: true,
        hint: 'Não segura o card: até ser marcada, o card mostra o selo "1ª mensalidade pendente".',
      },
    ],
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
    id: "sondagem",
    label: "Sondagem",
    tasks: [
      {
        key: "sondagem",
        label: "Sondagem (prova) realizada",
        optional: true,
        hint: 'Só a partir do Fundamental. Na Educação Infantil fica "não se aplica" sozinha.',
      },
    ],
  },
  {
    id: "devolutiva",
    label: "Devolutiva",
    tasks: [
      {
        key: "devolutiva_agendada",
        label: "Devolutiva agendada",
        nonBlocking: true,
        hint: "A família agenda pelo link depois da prova de sondagem (30 min, online pelo Google Meet).",
      },
      {
        key: "devolutiva",
        label: "Devolutiva feita à família",
        hint: 'Na Educação Infantil não há devolutiva: fica "não se aplica" sozinha.',
      },
    ],
  },
  { id: "concluido", label: "Concluído", tasks: [] },
];

/** Envios das fichas + a turma (da Ficha 1 ou, antes dela, da negociação). */
export function factsOf(
  submitted: Record<string, string> | null | undefined,
  ...turmas: unknown[]
): Record<string, string> {
  const turma = turmas.find((t) => typeof t === "string" && t.trim()) as
    | string
    | undefined;
  return { ...(submitted ?? {}), ...(turma ? { turma } : {}) };
}

export const STAGE_IDS = STAGES.map((s) => s.id);
export const ALL_TASKS = STAGES.flatMap((s) => s.tasks);

export type TaskMap = Record<
  string,
  {
    /** Sem `s`: pendente (guarda só os arquivos já anexados). */
    s?: "feito" | "na";
    at?: string;
    by?: string;
    files?: { id: string; name: string }[];
  }
>;

/**
 * Situação de uma tarefa. `submitted` traz os envios das fichas
 * (cadastro_matricula, ficha_estudante) e a turma ("turma"), quando se sabe.
 * As fichas vêm do envio; a sondagem não se aplica na Educação Infantil; o
 * resto, do que a equipe (ou o aceite da família) marcou.
 */
export function taskState(
  key: string,
  tasks: TaskMap,
  submitted: Record<string, string>,
): TaskState {
  if (key === "ficha1")
    return submitted.cadastro_matricula ? "feito" : "pendente";
  if (key === "ficha2") return submitted.ficha_estudante ? "feito" : "pendente";
  if (
    (key === "sondagem" ||
      key === "devolutiva" ||
      key === "devolutiva_agendada") &&
    !tasks[key] &&
    submitted.turma &&
    !/^Junior\b/.test(submitted.turma)
  )
    return "na";
  return tasks[key]?.s ?? "pendente";
}

export function stageDone(
  stage: StageDef,
  tasks: TaskMap,
  submitted: Record<string, string>,
): boolean {
  // Fichas liberadas pela equipe: a coluna Documentos não segura o card.
  if (stage.id === "documentos" && tasks.fichas_liberadas) return true;
  return stage.tasks.every(
    (t) => t.nonBlocking || taskState(t.key, tasks, submitted) !== "pendente",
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

/**
 * Fichas liberadas para a família: todos os documentos resolvidos (enviados
 * ou "não se aplica"), ou a equipe liberou sem esperar (para não travar).
 */
export function fichasReleased(tasks: TaskMap): boolean {
  return Boolean(tasks.fichas_liberadas) || DOCS.every((d) => tasks[d.key]?.s);
}
