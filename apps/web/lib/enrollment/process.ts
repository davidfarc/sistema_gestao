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
  /** Explicação extra, atrás de um botão (i) no link da família. */
  info?: string;
  /** Só do Junior 2 em diante; antes disso fica "não se aplica" sozinho. */
  junior2?: boolean;
  /** A família pode dizer que ainda não foi emitido (aceita o prazo de entrega). */
  later?: boolean;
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
    hint: "Da escola anterior.",
    info: "A mesma declaração pode valer como quitação e como vínculo escolar, desde que diga a turma do aluno. Nesse caso, envie o mesmo arquivo nos dois.",
    junior2: true,
  },
  {
    key: "doc_vinculo",
    label: "Declaração de vínculo escolar",
    hint: "Da escola anterior.",
    info: "A mesma declaração pode valer como quitação e como vínculo escolar, desde que diga a turma do aluno. Nesse caso, envie o mesmo arquivo nos dois.",
    junior2: true,
  },
  {
    key: "doc_historico",
    label: "Transferência definitiva (histórico escolar)",
    hint: "Da escola anterior.",
    junior2: true,
    later: true,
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
        hint: "Conferir, confirmar as decisões (turma, plano e contrato), preencher o ActiveSoft pela extensão e gerar o contrato indicado (acima de 30% de desconto, só o de descontos especiais).",
      },
      {
        key: "contrato_assinado",
        label: "Contrato assinado pela família",
        hint: 'Confira no ActiveSoft em "Situação das assinaturas". Com o contrato assinado e a 1ª mensalidade paga, o card vai para Anamnese e o agendamento abre no link da família.',
      },
      {
        key: "pagamento",
        label: "1ª mensalidade paga",
        hint: 'Marcada pelo financeiro. Até lá, o card mostra o selo "1ª mensalidade pendente" e fica em Contrato.',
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
  {
    id: "transferencia",
    label: "Aguardando transferência definitiva",
    tasks: [
      {
        key: "transferencia",
        label: "Transferência definitiva entregue",
        auto: true,
        hint: 'Do Junior 2 em diante. Anda sozinha quando o documento chega (pela família ou anexado em Documentos). Para dispensar, marque "não se aplica" no documento.',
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

const resolved = (t: TaskMap[string] | undefined) =>
  t?.s === "feito" || t?.s === "na";

/**
 * Contrato concluído: emitido, assinado e com a 1ª mensalidade paga ("não se
 * aplica" vale como resolvido). Só então o card vai para Anamnese e a família
 * pode agendar pelo link.
 */
export const contractCleared = (tasks: TaskMap): boolean =>
  tasks.contrato?.s === "feito" &&
  resolved(tasks.contrato_assinado) &&
  resolved(tasks.pagamento);

/** Quando o contrato ficou concluído (a última das três marcações). */
export function contractClearedAt(tasks: TaskMap): string | undefined {
  if (!contractCleared(tasks)) return undefined;
  const ats = [
    tasks.contrato?.at,
    tasks.contrato_assinado?.at,
    tasks.pagamento?.at,
  ].filter((x): x is string => Boolean(x));
  return ats.sort().at(-1);
}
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
  if (key === "transferencia") {
    const h = taskState("doc_historico", tasks, submitted);
    return h === "pendente" ? "pendente" : h;
  }
  if (
    DOC_JUNIOR2.has(key) &&
    !tasks[key]?.s &&
    submitted.turma &&
    !fromJunior2(submitted.turma)
  )
    return "na";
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
  if (stage.id === "documentos")
    return Boolean(tasks.fichas_liberadas) || docsResolved(tasks, submitted);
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
export function fichasReleased(
  tasks: TaskMap,
  facts: Record<string, string>,
): boolean {
  return Boolean(tasks.fichas_liberadas) || docsResolved(tasks, facts);
}

/** Turma do Junior 2 em diante ("Junior 2A", "Junior 10"). Sem turma: exige. */
export function fromJunior2(turma: string | undefined): boolean {
  if (!turma) return true;
  const m = /^Junior\s*(\d+)/i.exec(turma.trim());
  return Boolean(m && Number(m[1]) >= 2);
}

const DOC_JUNIOR2 = new Set(DOCS.filter((d) => d.junior2).map((d) => d.key));

/**
 * Documento resolvido: enviado, "não se aplica" (ou fora do Junior 2+), ou,
 * na transferência definitiva, a família aceitou o prazo de entrega.
 */
export function docResolved(
  key: string,
  tasks: TaskMap,
  facts: Record<string, string>,
): boolean {
  if (taskState(key, tasks, facts) !== "pendente") return true;
  return key === "doc_historico" && tasks.transferencia_prazo?.s === "feito";
}

export const docsResolved = (tasks: TaskMap, facts: Record<string, string>) =>
  DOCS.every((d) => docResolved(d.key, tasks, facts));

/**
 * Prazo da transferência definitiva: 15/02 do ano letivo; se a família só
 * aceitou depois disso, 60 dias a partir do aceite. Data "AAAA-MM-DD".
 */
export function transferDeadline(ano: string, acceptedAt?: string): string {
  const base = /^\d{4}$/.test(ano) ? `${ano}-02-15` : "";
  const from = (acceptedAt ?? new Date().toISOString()).slice(0, 10);
  if (base && from <= base) return base;
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 60);
  return d.toISOString().slice(0, 10);
}

/** Cobranças da transferência: 26 e 4 dias antes do prazo (20/01 e 11/02). */
export function transferReminders(deadline: string): string[] {
  return [26, 4].map((n) => {
    const d = new Date(`${deadline}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  });
}

export const fmtDateBR = (iso: string) =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
