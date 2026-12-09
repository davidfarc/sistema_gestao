/**
 * Lançamento no ActiveSoft (OpenSpec `lancamento-activesoft`): os dados de um
 * aluno já no formato das telas do ActiveSoft, para a extensão do Chrome
 * preencher (a secretaria confere e salva). Função pura, sem servidor.
 *
 * Telas conferidas em 09/12/2026 (siga03.activesoft.com.br):
 * - Novo aluno: Dados pessoais (Nome, Sexo, Cor ou raça, Data de nascimento,
 *   CPF, Celular, E-mail), Filiação e Responsáveis (Filiação 1/2, Responsável
 *   financeiro, cada um com Parentesco; a busca é pelo NOME e mostra o CPF
 *   mascarado, "060.XXX.XXX-33"), Endereço (CEP, Cidade, Logradouro, Bairro,
 *   UF, Telefone residencial, Complemento) e Dados complementares
 *   (Naturalidade, Naturalidade de Estado, Nacionalidade e a certidão:
 *   Número/Matrícula, Livro, Folha, Data do registro, Cartório).
 * - Novo responsável: Nome, Login, CPF ou CNPJ, Data de nascimento, Sexo,
 *   Estado civil, RG, RG orgão emissor, RG data emissão, Profissão, Local de
 *   trabalho, Telefone de trabalho, E-mail, Celular.
 * - Nova matrícula (7 passos): 1 Definir turma (Período, Curso, Série, Turma,
 *   Situação); 3 Procedimento de matrícula (situação de cada documento:
 *   Entregue, Aguardando, Dispensado); 4 Plano de pagamento (lista de planos,
 *   "Ens. Fundamental I e II - Prime 2 - 2027"); 5 Descontos (Novo desconto:
 *   nome, período, tipo Percentual, valor); 6 Simulação da cobrança
 *   (Operações → Alterar vencimento / Alterar aglutinação).
 */
import type { Decisoes } from "./decisoes";
import type { NegotiationData } from "./negotiation";
import { taskState, type TaskMap } from "./process.ts";
import type { Answers } from "./schema";

export interface AsPessoa {
  nome: string;
  /** Formatado (000.000.000-00) ou vazio. */
  cpf: string;
  /** Para conferir na busca do ActiveSoft, que mostra "060.XXX.XXX-33". */
  cpfInicio: string;
  cpfFim: string;
  nascimento: string;
  sexo: "Masculino" | "Feminino" | "";
  estadoCivil: string;
  rg: string;
  rgOrgao: string;
  rgData: string;
  email: string;
  /** Só dígitos (DDD + número). */
  celular: string;
  profissao: string;
  localTrabalho: string;
  telTrabalho: string;
  /** Opção do campo "Parentesco" do ActiveSoft. */
  parentesco: string;
}

export interface AsDocumento {
  /** Nome do procedimento no ActiveSoft (passo 3 da matrícula). */
  procedimento: string;
  situacao: "Entregue" | "Aguardando" | "Dispensado";
}

export interface AsPacote {
  versao: 2;
  processo: string;
  aluno: {
    nome: string;
    sexo: "Masculino" | "Feminino" | "";
    corRaca: string;
    nascimento: string;
    cpf: string;
    naturalidade: string;
    naturalidadeUf: string;
    nacionalidade: string;
  };
  endereco: {
    cep: string;
    logradouro: string;
    bairro: string;
    cidade: string;
    uf: string;
    complemento: string;
    telefone: string;
  };
  certidao: { numero: string; livro: string; folha: string; cartorio: string };
  /** Filiação 1 = pai; Filiação 2 = mãe (regra da secretaria). */
  filiacao1: AsPessoa | null;
  filiacao2: AsPessoa | null;
  financeiro: { quem: "pai" | "mae" | "outro" | ""; pessoa: AsPessoa | null };
  matricula: {
    periodo: string;
    curso: string;
    serie: string;
    /** Turma que o sistema conhece (Ficha 1 ou negociação). */
    turmaSistema: string;
    /** Turma confirmada pela secretaria (com A/B); vazia sem confirmação. */
    turma: string;
    /** Situação do aluno na turma: sempre "Cursando (Ativo)" (David, 09/12). */
    situacao: "Cursando (Ativo)";
    /** Passo 2: 1º dia letivo do ano ("20/01/2027"); vazio = não configurado. */
    primeiraPresenca: string;
    plano: {
      /** Nome exato do plano no ActiveSoft, confirmado no card; vazio sem confirmação. */
      nome: string;
      /** "Prime 2 (segunda e quarta), 13x": o que foi negociado. */
      negociado: string;
    };
    /**
     * Decisões confirmadas e sem mudança desde então: a extensão pode seguir
     * sozinha. Senão, preenche só o passo aberto e mostra as pendências.
     */
    decisoes: { ok: boolean; pendencias: string[] };
    /** Modelo de contrato pela % de desconto (regra da escola). */
    modeloContrato: string;
    /**
     * Desconto acima de 30%: só o contrato de descontos especiais, gerado em
     * "Gerar contrato avulso/aditivo" (sem o contrato principal).
     */
    contratoEspecial: boolean;
    desconto: {
      nome: string;
      percentual: number;
      inicio: string;
      fim: string;
      /** O campo Valor do ActiveSoft enche da direita: 40% → "4000". */
      digitos: string;
    } | null;
    vencimentoDia: number | null;
    naoAglutinar: true;
    documentos: AsDocumento[];
  };
  /** Faltas que impedem o contrato (o card mostra e leva a "Editar ficha"). */
  pendencias: string[];
}

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const digits = (v: unknown) => s(v).replace(/\D/g, "");

/** "2015-03-09" ou "09/03/2015" → "09/03/2015". */
export function dateBR(v: unknown): string {
  const t = s(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[1]!.padStart(2, "0")}/${m[2]!.padStart(2, "0")}/${m[3]}`;
  return "";
}

export function cpfBR(v: unknown): string {
  const d = digits(v);
  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
    : "";
}

const norm = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Parentesco livre da ficha → opção do ActiveSoft. */
export function parentescoAS(texto: string): string {
  const n = norm(texto);
  const table: [RegExp, string][] = [
    [/^(o )?pai\b/, "Pai"],
    [/^(a )?mae\b/, "Mãe"],
    [/^avo\b/, texto.includes("ô") ? "Avô" : "Avó"],
    [/^tia\b/, "Tia"],
    [/^tio\b/, "Tio"],
    [/^madrasta\b/, "Madrasta"],
    [/^padrasto\b/, "Padrasto"],
    [/proprio|o aluno|a aluna/, "O próprio"],
  ];
  for (const [re, v] of table) if (re.test(n)) return v;
  return n ? "Outros" : "";
}

const ESTADOS_CIVIS = [
  "Solteiro(a)",
  "Casado(a)",
  "Separado(a)",
  "Divorciado(a)",
  "Viúvo(a)",
  "União estável",
];

function pessoa(
  a: Answers,
  p: "pai" | "mae" | "fin",
  parentesco: string,
  sexo: AsPessoa["sexo"],
): AsPessoa | null {
  const nome = s(a[`${p}_nome`]);
  if (!nome) return null;
  const cpfD = digits(a[`${p}_cpf`]);
  const ec = s(a[`${p}_estado_civil`]);
  return {
    nome,
    cpf: cpfBR(cpfD),
    cpfInicio: cpfD.length === 11 ? cpfD.slice(0, 3) : "",
    cpfFim: cpfD.length === 11 ? cpfD.slice(9) : "",
    nascimento: dateBR(a[`${p}_nascimento`]),
    sexo,
    estadoCivil: ESTADOS_CIVIS.includes(ec) ? ec : "",
    rg: s(a[`${p}_rg`]),
    rgOrgao: s(a[`${p}_rg_orgao`]),
    rgData: dateBR(a[`${p}_rg_data`]),
    email: s(a[`${p}_email`]).toLowerCase(),
    celular: digits(a[`${p}_celular`]),
    profissao: s(a[`${p}_profissao`]),
    localTrabalho: s(a[`${p}_empresa`]),
    telTrabalho: digits(a[`${p}_tel_trabalho`]),
    parentesco,
  };
}

/** Turma do sistema → Curso e Série como aparecem no ActiveSoft. */
export function cursoSerie(turma: string): { curso: string; serie: string } {
  const t = turma.trim();
  const j = /^Junior\s*(\d+)/i.exec(t);
  if (j) {
    const n = Number(j[1]);
    if (n <= 5)
      return { curso: "Ensino Fundamental I", serie: `Ensino Fundamental I / ${n}° ano` };
    if (n <= 9)
      return { curso: "Ensino Fundamental II", serie: `Ensino Fundamental II / ${n}° ano` };
    return { curso: "Ensino Médio", serie: `Ensino Médio / ${n - 9}° ano` };
  }
  if (/^Little Kids/i.test(t))
    return { curso: "Educação Infantil", serie: "Educação Infantil / Little Kids" };
  const k = /^Kids\s*(\d)/i.exec(t);
  if (k) return { curso: "Educação Infantil", serie: `Educação Infantil / Kids ${k[1]}` };
  return { curso: "", serie: "" };
}

const MESES = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "outubro a dezembro" → 01/10 a 31/12 do ano; vazio → o ano todo. */
export function periodoDesconto(
  texto: string,
  ano: string,
): { inicio: string; fim: string } {
  const y = /^\d{4}$/.test(ano) ? Number(ano) : new Date().getFullYear();
  const found = norm(texto)
    .split(/[^a-z]+/)
    .map((w) => MESES.indexOf(w))
    .filter((i) => i >= 0);
  const a = found.length ? found[0]! : 0;
  const b = found.length ? found[found.length - 1]! : 11;
  const last = new Date(Date.UTC(y, b + 1, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, "0");
  return { inicio: `01/${p(a + 1)}/${y}`, fim: `${p(last)}/${p(b + 1)}/${y}` };
}

/**
 * Modelo de contrato pela % de desconto na mensalidade: até 30%, o contrato
 * principal ("Gerar contrato"); acima de 30%, só o de descontos especiais
 * ("Gerar contrato avulso/aditivo", modelo "(DESC. ESPECIAIS)").
 */
export function modeloContrato(pct: number | null | undefined): string {
  if (!pct || pct <= 0) return "Contrato principal (sem desconto na mensalidade)";
  const v = Number.isInteger(pct) ? String(pct) : String(pct).replace(".", ",");
  return pct > 30
    ? `Só o contrato de descontos especiais (desconto de ${v}%, acima de 30%)`
    : `Contrato principal (desconto de ${v}%, até 30%)`;
}

/**
 * Procedimentos do passo 3 da matrícula no ActiveSoft e de onde vem cada um.
 * "Contrato escolar" fica de fora: o contrato ainda vai ser emitido.
 */
export const PROCEDIMENTOS: { procedimento: string; key: string }[] = [
  { procedimento: "Cartão de vacinação", key: "doc_vacina" },
  { procedimento: "Carteira do plano de saúde", key: "doc_sus" },
  { procedimento: "Comprovante de residência", key: "doc_residencia" },
  { procedimento: "Cópia do RG e CPF do responsável", key: "doc_resp_financeiro" },
  { procedimento: "Declaração de Quitação", key: "doc_quitacao" },
  { procedimento: "Ficha de Matrícula", key: "ficha1" },
  { procedimento: "Foto 3x4", key: "doc_foto" },
  { procedimento: "Histórico Escolar / Transferência definitiva", key: "doc_historico" },
  { procedimento: "Parecer Pediátrico", key: "doc_parecer" },
];

export interface AsEntrada {
  processo: string;
  /** Dados da família (endereço, mãe, pai, financeiro). */
  familia: Answers;
  /** Ficha 1 da criança. */
  ficha1: Answers;
  turma: string;
  negociacao: NegotiationData | null;
  tasks: TaskMap;
  /** Envios das fichas e a turma (factsOf). */
  facts: Record<string, string>;
  /** Decisões confirmadas no card e o que mudou desde então. */
  decisoes?: { confirmadas: Decisoes | null; diferencas: string[]; negociado: string };
  /** 1º dia letivo do ano ("2027-01-20"); vazio = não configurado. */
  primeiroDia?: string;
}

/** O "pacote ActiveSoft" de um aluno. Nunca leva o e-mail do aluno. */
export function toActiveSoft(e: AsEntrada): AsPacote {
  const a: Answers = { ...e.familia, ...e.ficha1 };
  const pai = pessoa(a, "pai", "Pai", "Masculino");
  const mae = pessoa(a, "mae", "Mãe", "Feminino");
  const quem = s(a.fin_quem);
  const financeiro: AsPacote["financeiro"] =
    quem === "Pai"
      ? { quem: "pai", pessoa: pai }
      : quem === "Mãe"
        ? { quem: "mae", pessoa: mae }
        : quem === "Outra pessoa"
          ? {
              quem: "outro",
              pessoa: pessoa(a, "fin", parentescoAS(s(a.fin_parentesco)), ""),
            }
          : { quem: "", pessoa: null };

  const pendencias: string[] = [];
  if (!financeiro.pessoa)
    pendencias.push("Responsável financeiro não informado na Ficha 1");
  else {
    if (!financeiro.pessoa.email)
      pendencias.push("E-mail do responsável financeiro");
    if (!financeiro.pessoa.nascimento)
      pendencias.push("Data de nascimento do responsável financeiro");
  }

  const nat = s(a.aluno_naturalidade);
  const natUf = /[\s/,-]+([A-Za-z]{2})$/.exec(nat);
  const turma = s(a.turma) || e.turma;
  const n = e.negociacao;
  const ano = s(a.ano_letivo) || s(n?.ano);

  const conf = e.decisoes?.confirmadas ?? null;
  const decPend: string[] = [];
  if (!conf) decPend.push("Confirme as decisões (turma, plano e contrato) no card, na etapa Contrato.");
  else {
    for (const d of e.decisoes?.diferencas ?? []) decPend.push(`${d}: confirme as decisões de novo no card.`);
    if (!conf.plano) decPend.push("Plano de pagamento não definido no card.");
  }
  const pct = n?.desconto_mensalidade ?? null;
  const desconto =
    pct && pct > 0
      ? {
          nome: "Migração / não condicionado",
          percentual: pct,
          ...periodoDesconto(s(n?.desconto_periodo), ano),
          digitos: String(Math.round(pct * 100)),
        }
      : null;
  const dia = Number(digits(n?.vencimento));

  const documentos: AsDocumento[] = PROCEDIMENTOS.map(({ procedimento, key }) => {
    if (key === "ficha1")
      return {
        procedimento,
        situacao: e.facts.cadastro_matricula ? "Entregue" : "Aguardando",
      };
    const st = taskState(key, e.tasks, e.facts);
    return {
      procedimento,
      situacao:
        st === "feito"
          ? "Entregue"
          : st === "na"
            ? "Dispensado"
            : "Aguardando",
    };
  });

  return {
    versao: 2,
    processo: e.processo,
    aluno: {
      nome: s(a.aluno_nome),
      sexo: a.aluno_sexo === "Feminino" ? "Feminino" : a.aluno_sexo === "Masculino" ? "Masculino" : "",
      corRaca: s(a.aluno_cor_raca) || "Não declarada",
      nascimento: dateBR(a.aluno_nascimento),
      cpf: cpfBR(a.aluno_cpf),
      naturalidade: natUf ? nat.slice(0, natUf.index).trim() : nat,
      naturalidadeUf: natUf ? natUf[1]!.toUpperCase() : "",
      nacionalidade: s(a.aluno_nacionalidade),
    },
    endereco: {
      cep: digits(a.fam_cep),
      logradouro: [s(a.fam_endereco), s(a.fam_numero)].filter(Boolean).join(", "),
      bairro: s(a.fam_bairro),
      cidade: s(a.fam_cidade),
      uf: s(a.fam_uf),
      complemento: s(a.fam_complemento),
      telefone: digits(a.fam_tel_residencial),
    },
    certidao: {
      numero: s(a.registro_nascimento),
      livro: s(a.registro_livro),
      folha: s(a.registro_folha),
      cartorio: s(a.registro_cartorio),
    },
    filiacao1: pai,
    filiacao2: mae,
    financeiro,
    matricula: {
      periodo: ano,
      ...cursoSerie(turma),
      turmaSistema: turma,
      turma: conf?.turma ?? "",
      situacao: "Cursando (Ativo)",
      primeiraPresenca: dateBR(e.primeiroDia),
      plano: { nome: conf?.plano ?? "", negociado: e.decisoes?.negociado ?? "" },
      decisoes: { ok: decPend.length === 0, pendencias: decPend },
      modeloContrato: modeloContrato(desconto?.percentual),
      contratoEspecial: conf ? conf.contratoEspecial : (desconto?.percentual ?? 0) > 30,
      desconto,
      vencimentoDia: dia >= 1 && dia <= 31 ? dia : null,
      naoAglutinar: true,
      documentos,
    },
    pendencias,
  };
}
