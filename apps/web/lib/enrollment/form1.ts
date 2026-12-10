import { schoolYears } from "./negotiation";
import { primeFixedDays } from "./prime.ts";
import {
  opt,
  t,
  type Answers,
  type Field,
  type FormDef,
  type Text,
} from "./schema";

/**
 * Formulário 1 v2: Ficha do Estudante 2027 (antes "Cadastro de Matrícula") (documento aprovado pela escola).
 * Dono interno: secretaria. Endereço, mãe, pai, responsável financeiro e guarda
 * são da FAMÍLIA (preenchidos uma vez para todos os filhos); o resto é da criança.
 */

export const TURMAS = [
  "Little Kids A",
  "Little Kids B",
  "Little Kids C",
  "Kids 1A",
  "Kids 1B",
  "Kids 2A",
  "Kids 2B",
  "Kids 3A",
  "Kids 3B",
  "Junior 1A",
  "Junior 1B",
  "Junior 2A",
  "Junior 2B",
  "Junior 3A",
  "Junior 3B",
  "Junior 4",
  "Junior 5",
  "Junior 6",
  "Junior 7",
  "Junior 8",
  "Junior 9",
  "Junior 10",
  "Junior 11",
  "Junior 12",
];

/** Segmento pela turma: a família não precisa saber. */
export function segmentOf(turma: string): string {
  const m = /^Junior (\d+)/.exec(turma);
  if (!m) return turma ? "Educação Infantil" : "";
  const n = Number(m[1]);
  return n <= 5 ? "Fundamental I" : n <= 9 ? "Fundamental II" : "Ensino Médio";
}

// Regra dos dias obrigatórios: lib/enrollment/prime.ts (comum à negociação).
export { primeFixedDays };

/**
 * Dias de Prime da negociação aceita (gravados pelo sistema em
 * `prime_negociado`): a família não muda; para mudar, a escola faz uma nova
 * versão da negociação. null = sem negociação aceita com os dias.
 */
export function negotiatedPrime(a: Answers): string[] | null {
  const v = a.prime_negociado;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
}

/**
 * Aplica a regra do Prime nas respostas. Com negociação aceita: exatamente os
 * dias negociados. Sem: "Sim" e os dias obrigatórios da turma marcados.
 */
export function applyPrimeRule(a: Answers): Answers {
  const neg = negotiatedPrime(a);
  if (neg)
    return { ...a, prime: neg.length ? "Sim" : "Não", prime_dias: neg };
  const fixed = primeFixedDays(a.turma);
  if (!fixed.length) return a;
  const dias = Array.isArray(a.prime_dias) ? a.prime_dias : [];
  return {
    ...a,
    prime: "Sim",
    prime_dias: DAYS.map((d) => d.value).filter(
      (d) => fixed.includes(d) || dias.includes(d),
    ),
  };
}

const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];
const YES_NO = [opt("Sim", "Yes"), opt("Não", "No")];
const DAYS = [
  opt("Segunda", "Monday"),
  opt("Terça", "Tuesday"),
  opt("Quarta", "Wednesday"),
  opt("Quinta", "Thursday"),
  opt("Sexta", "Friday"),
];
const ESTADO_CIVIL = [
  opt("Solteiro(a)", "Single"),
  opt("Casado(a)", "Married"),
  opt("União estável", "Civil union"),
  opt("Divorciado(a)", "Divorced"),
  opt("Separado(a)", "Separated"),
  opt("Viúvo(a)", "Widowed"),
];

/** Bloco de endereço (família, mãe, pai, responsável financeiro). */
function address(
  prefix: string,
  required: boolean,
  showIf?: Field["showIf"],
): Field[] {
  const f = (
    id: string,
    label: Text,
    type: Field["type"] = "text",
    req = required,
  ): Field => ({
    id: `${prefix}${id}`,
    type,
    label,
    required: req,
    ...(showIf ? { showIf } : {}),
  });
  return [
    f("cep", t("CEP", "Zip code"), "cep"),
    f("endereco", t("Endereço", "Address")),
    f("numero", t("Número", "Number")),
    f("complemento", t("Complemento", "Complement"), "text", false),
    f("bairro", t("Bairro", "Neighborhood")),
    f("cidade", t("Cidade", "City")),
    {
      id: `${prefix}uf`,
      type: "select",
      label: t("UF", "State"),
      required,
      options: UFS.map((u) => opt(u)),
      ...(showIf ? { showIf } : {}),
    },
  ];
}

/** Dados de mãe ou pai (Seções 5 e 6, idênticas). */
function parent(p: "mae" | "pai", who: Text): Field[] {
  const same = `${p}_mesmo_endereco`;
  return [
    {
      id: `${p}_nome`,
      type: "text",
      label: t(`Nome completo ${who.pt}`, `${who.en} full name`),
      required: true,
    },
    {
      id: `${p}_nacionalidade`,
      type: "text",
      label: t("Nacionalidade", "Nationality"),
      required: true,
    },
    {
      id: `${p}_nascimento`,
      type: "date",
      label: t("Data de nascimento", "Date of birth"),
      required: true,
    },
    {
      id: `${p}_cpf`,
      type: "cpf",
      label: t(
        "CPF (ou passaporte/RNM, se estrangeiro)",
        "CPF (or passport/RNM, if foreign)",
      ),
      required: true,
    },
    {
      id: `${p}_rg`,
      type: "text",
      label: t("Identidade", "ID number"),
      required: true,
    },
    {
      id: `${p}_rg_orgao`,
      type: "text",
      label: t("Órgão expedidor", "Issuing body"),
    },
    {
      id: `${p}_rg_data`,
      type: "date",
      label: t("Data de expedição", "Issue date"),
    },
    {
      id: `${p}_estado_civil`,
      type: "select",
      label: t("Estado civil", "Marital status"),
      required: true,
      options: ESTADO_CIVIL,
    },
    {
      id: `${p}_tel_residencial`,
      type: "phone",
      label: t("Telefone residencial", "Home phone"),
    },
    {
      id: `${p}_celular`,
      type: "phone",
      label: t("Celular", "Mobile"),
      required: true,
    },
    {
      id: `${p}_email`,
      type: "email",
      label: t("E-mail", "E-mail"),
      required: true,
    },
    {
      id: `${p}_empresa`,
      type: "text",
      label: t("Empresa (local de trabalho)", "Company"),
    },
    {
      id: `${p}_profissao`,
      type: "text",
      label: t("Profissão/cargo", "Occupation"),
    },
    { id: `${p}_cnpj`, type: "text", label: t("CNPJ", "CNPJ") },
    {
      id: `${p}_tel_trabalho`,
      type: "phone",
      label: t("Telefone do trabalho", "Work phone"),
    },
    {
      id: same,
      type: "radio",
      label: t(
        "Mora no mesmo endereço do estudante?",
        "Same address as the student?",
      ),
      required: true,
      options: YES_NO,
    },
    ...address(`${p}_end_`, true, { field: same, in: ["Não"] }),
  ];
}

const OUTRO_FIN = { field: "fin_quem", in: ["Outra pessoa"] };
const UNILATERAL = {
  field: "guarda",
  in: [
    "Guarda unilateral da mãe",
    "Guarda unilateral do pai",
    "Outro responsável legal",
  ],
};

/** Texto oficial do termo do Requerimento (do formulário atual da escola). */
export const TERMO_REQUERIMENTO: Text = t(
  "Requeiro minha matrícula nesta unidade de ensino educacional, declarando aceitar as disposições expressas no regimento e me responsabilizando pela autenticidade dos documentos entregues no ato!",
  "I request enrollment at this educational institution, declaring that I accept the provisions set out in its bylaws and taking responsibility for the authenticity of the documents submitted.",
);

export const TERMO_LGPD: Text = t(
  "Na qualidade de responsável legal pelo(a) estudante, autorizo a Escola Eccoprime a coletar e tratar os dados pessoais informados nesta ficha e na Ficha de Saúde e Rotina, incluindo dados de saúde e de desenvolvimento, exclusivamente para fins de prestação dos serviços educacionais, cumprimento de obrigações legais, segurança e cuidado do(a) estudante. Os dados sensíveis serão acessados apenas pelas equipes que precisam deles para esses fins e não serão compartilhados com terceiros, salvo por obrigação legal ou em situação de emergência envolvendo a saúde do(a) estudante. Posso solicitar acesso, correção ou exclusão dos dados a qualquer momento junto à secretaria, nos termos da Lei nº 13.709/2018 (LGPD). Se a matrícula não for concluída, os dados desta ficha e os documentos enviados são apagados em até 12 meses.",
  "As the student's legal guardian, I authorize Escola Eccoprime to collect and process the personal data provided in this form and in the Health and Routine Form, including health and development data, exclusively to provide educational services, comply with legal obligations, and ensure the student's safety and care. Sensitive data will be accessed only by the teams that need it for these purposes and will not be shared with third parties, except by legal obligation or in a health emergency involving the student. I may request access, correction or deletion of the data at any time from the school office, under Law No. 13,709/2018 (LGPD). If the enrollment is not completed, the data in this form and the documents sent are deleted within 12 months.",
);

export const FORM1: FormDef = {
  id: "cadastro_matricula",
  version: "2027-v4",
  title: t("Ficha do Estudante 2027", "Student Form 2027"),
  opening: t(
    "Bem-vindos à Eccoprime! Este é o cadastro oficial de matrícula. Tenha em mãos a certidão de nascimento e o CPF do estudante e os documentos dos pais. O que você preenche fica salvo: pode parar e continuar depois pelo mesmo link. Sua ficha só está validada quando você receber o comprovante de preenchimento no seu e-mail.",
    "Welcome to Eccoprime! This is the official enrollment form. Have the student's birth certificate and CPF and the parents' documents at hand. Everything you fill in is saved: you can stop and continue later using the same link. Your form is only validated once you receive the completion receipt by e-mail.",
  ),
  closing: t(
    "Obrigado! Você receberá o comprovante de preenchimento no e-mail informado. Em seguida, a secretaria enviará o link da Ficha do Estudante.",
    "Thank you! You will receive a completion receipt by e-mail. The school office will then send you the Student Form link.",
  ),
  sections: [
    {
      id: "termos",
      level: "crianca",
      title: t("Termos", "Terms"),
      fields: [
        {
          id: "termo_requerimento_texto",
          type: "info",
          label: TERMO_REQUERIMENTO,
        },
        {
          id: "termo_requerimento",
          type: "consent",
          label: t(
            "Li e concordo com o requerimento acima",
            "I have read and agree to the request above",
          ),
          required: true,
        },
        { id: "termo_lgpd_texto", type: "info", label: TERMO_LGPD },
        {
          id: "termo_lgpd",
          type: "consent",
          label: t("Li e concordo", "I have read and agree"),
          required: true,
        },
        // Ficha de negociação (0079): o sistema põe "negociacao_status" e "negociacao_resumo" nas respostas.
        {
          id: "negociacao_resumo",
          type: "text",
          derived: true,
          label: t(
            "Negociação aceita pelo responsável financeiro",
            "Negotiation accepted by the financial guardian",
          ),
          showIf: { field: "negociacao_status", in: ["aceita"] },
        },
        {
          id: "ciencia_negociacao",
          type: "consent",
          label: t(
            "Declaro ciência da negociação acima, incluindo as condições de validade anual, pontualidade, comportamento e desempenho escolar.",
            "I acknowledge the negotiation above, including the conditions on annual validity, on-time payment, behavior and school performance.",
          ),
          required: true,
          showIf: { field: "negociacao_status", in: ["aceita"] },
        },
        {
          id: "aviso_negociacao",
          type: "info",
          label: t(
            "A ficha de negociação ainda aguarda o aceite do responsável financeiro (link enviado por e-mail). A ficha só pode ser enviada depois desse aceite.",
            "The negotiation form is still waiting for the financial guardian's acceptance (link sent by e-mail). This form can only be submitted after that.",
          ),
          showIf: { field: "negociacao_status", in: ["enviada", "rascunho"] },
        },
      ],
    },
    {
      id: "estudante",
      level: "crianca",
      title: t("Dados do estudante", "Student information"),
      fields: [
        {
          id: "ano_letivo",
          type: "select",
          label: t("Ano letivo da matrícula", "School year"),
          required: true,
          // O mesmo par de anos da Nova matrícula (ano atual e o próximo).
          options: schoolYears().options.map((y) => opt(y)),
        },
        {
          id: "turma",
          type: "select",
          label: t("Turma", "Grade"),
          required: true,
          options: TURMAS.map((x) => opt(x)),
        },
        {
          id: "segmento",
          type: "text",
          derived: true,
          label: t("Segmento (pela turma)", "Segment (from the grade)"),
        },
        {
          id: "prime",
          type: "radio",
          label: t(
            "O estudante pretende participar do Prime (turno da tarde)?",
            "Will the student attend Prime (afternoon)?",
          ),
          help: t(
            "No Fundamental e no Médio, o Prime é obrigatório em pelo menos um dia, conforme a turma.",
            "In Elementary, Middle and High School, Prime is required on at least one day, depending on the grade.",
          ),
          required: true,
          options: [
            opt("Sim", "Yes"),
            opt("Não", "No"),
            opt("Ainda não sei", "Not sure yet"),
          ],
          fixed: (a) => {
            const neg = negotiatedPrime(a);
            if (neg) return [neg.length ? "Sim" : "Não"];
            return primeFixedDays(a.turma).length ? ["Sim"] : [];
          },
        },
        {
          id: "prime_dias",
          type: "checks",
          label: t("Quais dias?", "Which days?"),
          help: t(
            "O dia obrigatório da turma já vem marcado. Se quiser, marque outros dias.",
            "The grade's required day is already marked. You may add other days.",
          ),
          options: DAYS,
          showIf: { field: "prime", in: ["Sim"] },
          fixed: (a) => negotiatedPrime(a) ?? primeFixedDays(a.turma),
          locked: (a) =>
            negotiatedPrime(a)
              ? t(
                  "Dias combinados na negociação. Para mudar os dias, fale com a escola.",
                  "Days agreed in the negotiation. To change them, talk to the school.",
                )
              : null,
        },
        {
          id: "aluno_nome",
          type: "text",
          label: t("Nome do aluno(a)", "Student's full name"),
          required: true,
        },
        {
          id: "aluno_nascimento",
          type: "date",
          label: t("Data de nascimento", "Date of birth"),
          required: true,
        },
        {
          id: "aluno_sexo",
          type: "radio",
          label: t("Sexo", "Sex"),
          required: true,
          options: [opt("Feminino", "Female"), opt("Masculino", "Male")],
        },
        {
          id: "aluno_cor_raca",
          type: "radio",
          label: t("Cor/raça", "Race/ethnicity"),
          help: t(
            "Autodeclaração do responsável, pedida pelo Censo Escolar (INEP). Já vem marcada como “Não declarada”; troque se quiser.",
            "Self-declared by the guardian, as required by the Brazilian School Census (INEP). It starts as “Not declared”; change it if you wish.",
          ),
          required: true,
          options: [
            opt("Branca", "White"),
            opt("Preta", "Black"),
            opt("Parda", "Brown (mixed)"),
            opt("Amarela", "Asian"),
            opt("Indígena", "Indigenous"),
            opt("Não declarada", "Not declared"),
          ],
        },
        {
          id: "aluno_naturalidade",
          type: "text",
          label: t("Naturalidade", "Place of birth"),
          required: true,
        },
        {
          id: "aluno_nacionalidade",
          type: "text",
          label: t("Nacionalidade", "Nationality"),
          required: true,
        },
        {
          id: "idiomas_casa",
          type: "checks",
          label: t(
            "Quais idiomas são falados em casa?",
            "Which languages are spoken at home?",
          ),
          required: true,
          options: [
            opt("Português", "Portuguese"),
            opt("English"),
            opt("Outro", "Other"),
          ],
        },
        {
          id: "idiomas_outro",
          type: "text",
          label: t("Qual outro idioma?", "Which other language?"),
          showIf: { field: "idiomas_casa", in: ["Outro"] },
        },
        {
          // Só para quem fala outro idioma em casa ("fluente" era lido como nota em Português).
          id: "portugues",
          type: "radio",
          label: t(
            "O estudante fala e entende português?",
            "Does the student speak and understand Portuguese?",
          ),
          required: true,
          options: [
            opt("Sim, com facilidade", "Yes, easily"),
            opt(
              "Entende, mas ainda fala pouco",
              "Understands, but speaks little",
            ),
            opt("Ainda não fala", "Does not speak it yet"),
          ],
          showIf: { field: "idiomas_casa", in: ["English", "Outro"] },
        },
        {
          id: "aluno_cpf",
          type: "cpf",
          label: t("CPF (ou passaporte, se estrangeiro)", "CPF or passport"),
          required: true,
        },
        {
          id: "registro_nascimento",
          type: "text",
          label: t(
            "Registro de nascimento (localizado na certidão de nascimento)",
            "Birth registration number (found on the birth certificate)",
          ),
          required: true,
        },
        { id: "registro_livro", type: "text", label: t("Livro", "Book") },
        { id: "registro_folha", type: "text", label: t("Folha", "Page") },
        {
          id: "registro_cartorio",
          type: "text",
          label: t("Cartório de registro", "Registry office"),
        },
      ],
    },
    {
      id: "escola_anterior",
      level: "crianca",
      title: t("Escola anterior", "Previous school"),
      fields: [
        {
          id: "ja_frequentou",
          type: "radio",
          label: t(
            "Já frequentou alguma escola?",
            "Has the child ever attended any school?",
          ),
          required: true,
          options: [
            opt("Sim", "Yes"),
            opt(
              "Não, é a primeira matrícula",
              "No, this is the first enrollment",
            ),
          ],
        },
        ...(
          [
            [
              "ultima_escola",
              "text",
              t("Nome da última escola", "Last school's name"),
            ],
            ["escola_municipio", "text", t("Município", "City")],
          ] as const
        ).map(
          ([id, type, label]): Field => ({
            id,
            type,
            label,
            required: true,
            showIf: { field: "ja_frequentou", in: ["Sim"] },
          }),
        ),
        {
          id: "escola_origem",
          type: "radio",
          label: t("Origem", "School type"),
          required: true,
          options: [
            opt("Pública", "Public"),
            opt("Particular", "Private"),
            opt("Exterior", "Abroad"),
          ],
          showIf: { field: "ja_frequentou", in: ["Sim"] },
        },
        {
          id: "escolas_tempo",
          type: "long",
          label: t(
            "Quais escolas já frequentou e por quanto tempo?",
            "Which schools and for how long?",
          ),
          required: true,
          allowNA: true,
          showIf: { field: "ja_frequentou", in: ["Sim"] },
        },
        {
          id: "motivo_mudanca",
          type: "long",
          label: t("Qual o motivo da mudança?", "Reason for the change"),
          required: true,
          allowNA: true,
          showIf: { field: "ja_frequentou", in: ["Sim"] },
        },
        {
          id: "adaptacao",
          type: "long",
          label: t("Como foi a adaptação?", "How was the adaptation?"),
          required: true,
          allowNA: true,
          showIf: { field: "ja_frequentou", in: ["Sim"] },
        },
      ],
    },
    {
      id: "endereco",
      level: "familia",
      title: t("Endereço e contato da família", "Family address and contact"),
      fields: [
        ...address("fam_", true),
        {
          id: "fam_tel_residencial",
          type: "phone",
          label: t("Telefone residencial", "Home phone"),
        },
        {
          id: "fam_celular",
          type: "phone",
          label: t("Celular principal da família", "Main family mobile"),
          required: true,
        },
        {
          id: "fam_email",
          type: "email",
          label: t(
            "E-mail principal da família (recebe o comprovante)",
            "Main family e-mail (receives the receipt)",
          ),
          required: true,
        },
      ],
    },
    {
      id: "mae",
      level: "familia",
      title: t("Dados da mãe", "Mother"),
      fields: parent("mae", t("da mãe", "Mother's")),
    },
    {
      id: "pai",
      level: "familia",
      title: t("Dados do pai", "Father"),
      intro: t(
        "Obrigatório também quando a guarda não é compartilhada.",
        "Required even when custody is not shared.",
      ),
      fields: parent("pai", t("do pai", "Father's")),
    },
    {
      id: "financeiro",
      level: "familia",
      title: t("Responsável financeiro", "Financial guardian"),
      intro: t(
        "Se for a mãe ou o pai, os dados já informados valem para o contrato.",
        "If it is the mother or the father, the data above is used for the contract.",
      ),
      fields: [
        {
          id: "fin_quem",
          type: "radio",
          label: t(
            "Quem é o responsável financeiro?",
            "Who is the financial guardian?",
          ),
          required: true,
          options: [
            opt("Mãe", "Mother"),
            opt("Pai", "Father"),
            opt("Outra pessoa", "Someone else"),
          ],
        },
        {
          id: "fin_nome",
          type: "text",
          label: t("Nome", "Name"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_parentesco",
          type: "text",
          label: t("Parentesco", "Relationship"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_nascimento",
          type: "date",
          label: t("Data de nascimento", "Date of birth"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_cpf",
          type: "cpf",
          label: t("CPF", "CPF"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_rg",
          type: "text",
          label: t("Identidade", "ID number"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_rg_orgao",
          type: "text",
          label: t("Órgão expedidor", "Issuing body"),
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_rg_data",
          type: "date",
          label: t("Data de expedição", "Issue date"),
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_tel_residencial",
          type: "phone",
          label: t("Telefone residencial", "Home phone"),
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_celular",
          type: "phone",
          label: t("Celular", "Mobile"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_email",
          type: "email",
          label: t("E-mail", "E-mail"),
          required: true,
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_empresa",
          type: "text",
          label: t("Empresa", "Company"),
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_profissao",
          type: "text",
          label: t("Profissão/cargo", "Occupation"),
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_cnpj",
          type: "text",
          label: t("CNPJ", "CNPJ"),
          showIf: OUTRO_FIN,
        },
        {
          id: "fin_tel_trabalho",
          type: "phone",
          label: t("Telefone do trabalho", "Work phone"),
          showIf: OUTRO_FIN,
        },
        ...address("fin_end_", true, OUTRO_FIN),
      ],
    },
    {
      id: "guarda",
      level: "familia",
      title: t("Convivência e guarda", "Living arrangement and custody"),
      fields: [
        {
          id: "mora_com",
          type: "radio",
          label: t("O(a) estudante mora com", "The student lives with"),
          required: true,
          options: [
            opt("Mãe e pai", "Mother and father"),
            opt("Mãe", "Mother"),
            opt("Pai", "Father"),
            opt("Alterna entre as casas", "Alternates between homes"),
            opt("Avós", "Grandparents"),
            opt("Outro", "Other"),
          ],
        },
        {
          id: "pais_juntos",
          type: "radio",
          label: t("Os pais moram juntos?", "Do the parents live together?"),
          required: true,
          options: YES_NO,
        },
        {
          id: "nova_uniao_pai",
          type: "radio",
          label: t(
            "Existe nova união do pai?",
            "Does the father have a new relationship?",
          ),
          options: YES_NO,
          showIf: { field: "pais_juntos", in: ["Não"] },
        },
        {
          id: "nova_uniao_mae",
          type: "radio",
          label: t(
            "Existe nova união da mãe?",
            "Does the mother have a new relationship?",
          ),
          options: YES_NO,
          showIf: { field: "pais_juntos", in: ["Não"] },
        },
        {
          id: "guarda",
          type: "radio",
          label: t("Como está definida a guarda?", "Custody arrangement"),
          required: true,
          options: [
            opt("Pais vivem juntos", "Parents live together"),
            opt("Guarda compartilhada", "Shared custody"),
            opt("Guarda unilateral da mãe", "Sole custody: mother"),
            opt("Guarda unilateral do pai", "Sole custody: father"),
            opt("Outro responsável legal", "Other legal guardian"),
          ],
        },
        {
          id: "aviso_guarda",
          type: "info",
          showIf: UNILATERAL,
          label: t(
            "Atenção: mesmo nos casos de guarda unilateral, a escola é obrigada por lei a informar pai e mãe, convivam ou não com o estudante, sobre frequência e rendimento escolar (LDB, art. 12, VII). Por isso, os dados dos dois responsáveis são obrigatórios. Qualquer restrição de contato ou de retirada do estudante só será aplicada pela escola mediante decisão judicial, que deve ser anexada na pergunta seguinte.",
            "Note: even with sole custody, the school is required by law to inform both parents, whether or not they live with the student, about attendance and performance (LDB, art. 12, VII). That is why both parents' details are required. Any restriction on contact or pick-up will only be applied by the school upon a court decision, which must be attached below.",
          ),
        },
        {
          id: "decisao_judicial",
          type: "radio",
          label: t(
            "Existe decisão judicial que restrinja o contato de alguém com o estudante ou a retirada dele da escola?",
            "Is there a court decision restricting anyone's contact with the student or picking the student up?",
          ),
          required: true,
          options: YES_NO,
        },
        {
          id: "restricao_quem",
          type: "long",
          label: t(
            "Quem é a pessoa e qual é a restrição?",
            "Who is the person and what is the restriction?",
          ),
          required: true,
          showIf: { field: "decisao_judicial", in: ["Sim"] },
        },
        {
          id: "decisao_arquivo",
          type: "file",
          label: t(
            "Anexe a decisão judicial (PDF ou foto)",
            "Attach the court decision (PDF or photo)",
          ),
          required: true,
          showIf: { field: "decisao_judicial", in: ["Sim"] },
        },
      ],
    },
  ],
};
