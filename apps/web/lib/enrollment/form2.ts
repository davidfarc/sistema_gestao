import { primeFixedDays, TURMAS } from "./form1";
import { opt, t, type Field, type FormDef, type Text } from "./schema";

/**
 * Formulário 2 v2: Ficha de Saúde e Rotina 2027 (antes "Ficha do Estudante") (documento aprovado pela escola).
 * Junta a Ficha de Saúde (todos os segmentos), a Ficha de Informação do
 * Estudante e a Ficha de Rotina. Donos internos: enfermaria (saúde),
 * coordenação e psicologia (desenvolvimento e família), secretaria e portaria
 * (retirada e rotina). Tudo é da criança; a identificação vem pré-preenchida
 * da Ficha 1 (mesmos campos: aluno_nome, aluno_nascimento, turma, prime).
 */

const YES_NO = [opt("Sim", "Yes"), opt("Não", "No")];
const DAYS = [
  opt("Segunda", "Monday"),
  opt("Terça", "Tuesday"),
  opt("Quarta", "Wednesday"),
  opt("Quinta", "Thursday"),
  opt("Sexta", "Friday"),
];
const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
  .map((x) => opt(x))
  .concat(opt("Não sei", "Don't know"));
const PROFISSIONAIS = [
  opt("Fonoaudiólogo", "Speech therapist"),
  opt("Psicólogo", "Psychologist"),
  opt("Terapeuta ocupacional", "Occupational therapist"),
  opt("Neuropediatra", "Pediatric neurologist"),
  opt("Psiquiatra", "Psychiatrist"),
  opt("Psicopedagogo", "Educational psychologist"),
  opt("Outro", "Other"),
];
const ALGUM_PROFISSIONAL = {
  field: "acompanhamento",
  in: PROFISSIONAIS.map((p) => p.value),
};

const RECEITA = t(
  "Sujeito à entrega prévia de receita médica válida à enfermaria.",
  "Subject to prior delivery of a valid medical prescription to the school nurse.",
);

/** Pergunta Sim/Não com a pergunta de detalhe que aparece no "Sim". */
function yesThen(
  id: string,
  label: Text,
  detail: Text,
  type: Field["type"] = "text",
  required = true,
): Field[] {
  return [
    { id, type: "radio", label, required: true, options: YES_NO },
    {
      id: `${id}_qual`,
      type,
      label: detail,
      required,
      showIf: { field: id, in: ["Sim"] },
    },
  ];
}

/** Termos da Ficha de Rotina (texto oficial da escola). */
export const TERMO_ATUALIZACAO: Text = t(
  "Estou ciente de que sou responsável pela atualização das informações a seguir e que qualquer alteração feita deverá ser informada ao gestor da vila e entrará em vigor após 48 horas úteis.",
  "I understand that I am responsible for keeping the following information up to date and that any change must be reported to the school unit manager and will take effect after 48 business hours.",
);
export const TERMO_RETIRADA: Text = t(
  "Estou ciente de que precisarei informar a gestão da vila, com antecedência, sobre qualquer eventual alteração no responsável pela retirada da criança. Tanto para autorização como para desautorização.",
  "I understand that I must inform the school unit management in advance of any change in who picks up the child, both to authorize and to withdraw authorization.",
);

export const FORM2: FormDef = {
  id: "ficha_estudante",
  version: "2027-v4",
  title: t("Ficha de Saúde e Rotina 2027", "Health and Routine Form 2027"),
  opening: t(
    "Esta ficha reúne o que a escola precisa para cuidar bem do(a) seu(sua) filho(a): saúde, quem pode buscá-lo(a), contatos de emergência, rotina e um pouco sobre a família. O que você preenche fica salvo: pode parar e continuar depois pelo mesmo link. Sua ficha só está validada quando você receber o comprovante de preenchimento no seu e-mail.",
    "This form gathers what the school needs to take good care of your child: health, who may pick them up, emergency contacts, routine and a little about the family. Everything you fill in is saved: you can stop and continue later using the same link. It is only validated once you receive the completion receipt by e-mail.",
  ),
  closing: t(
    "Obrigado! Você receberá o comprovante de preenchimento no e-mail informado. A ficha só está validada após o recebimento do comprovante.",
    "Thank you! You will receive a completion receipt by e-mail. The form is only validated once you receive it.",
  ),
  sections: [
    {
      id: "identificacao",
      level: "crianca",
      title: t("Identificação", "Identification"),
      intro: t(
        "Já vem preenchido do cadastro de matrícula. Confira e corrija se precisar.",
        "Already filled in from the enrollment form. Check and correct if needed.",
      ),
      fields: [
        {
          id: "aluno_nome",
          type: "text",
          label: t("Nome do aluno(a)", "Student's name"),
          required: true,
        },
        {
          id: "aluno_nascimento",
          type: "date",
          label: t("Data de nascimento", "Date of birth"),
          required: true,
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
            "Participa do Prime (turno da tarde)?",
            "Attends Prime (afternoon)?",
          ),
          required: true,
          options: [
            opt("Sim", "Yes"),
            opt("Não", "No"),
            opt("Ainda não sei", "Not sure yet"),
          ],
          fixed: (a) => (primeFixedDays(a.turma).length ? ["Sim"] : []),
        },
        {
          id: "resp_preenchimento",
          type: "text",
          label: t(
            "Nome do responsável que está preenchendo",
            "Name of the guardian filling in",
          ),
          required: true,
        },
      ],
    },
    {
      id: "retirada",
      level: "crianca",
      title: t("Retirada e emergência", "Pick-up and emergency"),
      fields: [
        {
          id: "termo_atualizacao_texto",
          type: "info",
          label: TERMO_ATUALIZACAO,
        },
        {
          id: "termo_atualizacao",
          type: "consent",
          label: t("Li e estou ciente", "I have read and understood"),
          required: true,
        },
        {
          id: "busca_principal",
          type: "text",
          label: t(
            "Quem será o principal responsável por buscar a criança na escola? (nome e parentesco)",
            "Who will usually pick up the child? (name and relationship)",
          ),
          required: true,
        },
        {
          id: "autorizado_1",
          type: "text",
          label: t(
            "Pessoa autorizada a buscar 1: nome, parentesco e celular",
            "Authorized person 1: name, relationship and mobile",
          ),
          required: true,
        },
        {
          id: "autorizado_2",
          type: "text",
          label: t("Pessoa autorizada a buscar 2", "Authorized person 2"),
        },
        {
          id: "autorizado_3",
          type: "text",
          label: t("Pessoa autorizada a buscar 3", "Authorized person 3"),
        },
        {
          id: "autorizado_4",
          type: "text",
          label: t("Pessoa autorizada a buscar 4", "Authorized person 4"),
        },
        ...yesThen(
          "transporte",
          t(
            "O estudante utiliza transporte escolar?",
            "Does the student use school transport?",
          ),
          t(
            "Nome e celular do motorista ou da empresa",
            "Driver's or company's name and phone",
          ),
        ),
        {
          id: "emergencia_1",
          type: "text",
          label: t(
            "Contato de emergência 1: nome (parentesco) e celular",
            "Emergency contact 1: name (relationship) and mobile",
          ),
          required: true,
        },
        {
          id: "emergencia_2",
          type: "text",
          label: t(
            "Contato de emergência 2: nome (parentesco) e celular",
            "Emergency contact 2: name (relationship) and mobile",
          ),
          required: true,
        },
        { id: "termo_retirada_texto", type: "info", label: TERMO_RETIRADA },
        {
          id: "termo_retirada",
          type: "consent",
          label: t("Li e estou ciente", "I have read and understood"),
          required: true,
        },
      ],
    },
    {
      id: "rotina",
      level: "crianca",
      title: t("Rotina", "Routine"),
      intro: t(
        "Marque os dias em que seu(sua) filho(a) estará na Eccoprime. Deixe em branco se não fica.",
        "Mark the days your child will be at Eccoprime. Leave blank if not applicable.",
      ),
      fields: [
        {
          id: "rotina_almoco",
          type: "checks",
          label: t("Almoço", "Lunch"),
          options: DAYS,
        },
        {
          id: "rotina_prime",
          type: "checks",
          label: t("Prime", "Prime"),
          options: DAYS,
        },
        {
          id: "rotina_obs",
          type: "text",
          label: t(
            "Alguma informação importante sobre a rotina?",
            "Any important information about the routine?",
          ),
        },
      ],
    },
    {
      id: "saude",
      level: "crianca",
      title: t("Saúde", "Health"),
      fields: [
        {
          id: "tipo_sanguineo",
          type: "select",
          label: t("Tipo sanguíneo", "Blood type"),
          required: true,
          options: BLOOD,
        },
        {
          id: "peso",
          type: "text",
          label: t("Peso atual", "Present weight"),
          required: true,
        },
        {
          id: "altura",
          type: "text",
          label: t("Altura atual", "Present height"),
          required: true,
        },
        {
          id: "parto",
          type: "radio",
          label: t("Parto", "Childbirth"),
          options: [
            opt("Normal"),
            opt("Cesárea", "C-section"),
            opt("Não sei", "Don't know"),
          ],
        },
        {
          id: "medico",
          type: "text",
          label: t(
            "Médico pediatra ou de referência (fone). Ex.: Paulo (81 99999-0000)",
            "Pediatrician or physician (phone)",
          ),
        },
        {
          id: "dentista",
          type: "text",
          label: t("Dentista (fone)", "Dentist (phone)"),
        },
        {
          id: "alergico",
          type: "radio",
          label: t("É alérgico?", "Is the child allergic?"),
          required: true,
          options: YES_NO,
        },
        {
          id: "alergia_qual",
          type: "long",
          label: t("A quê?", "To what?"),
          required: true,
          showIf: { field: "alergico", in: ["Sim"] },
        },
        {
          id: "alergia_medicamento",
          type: "text",
          label: t(
            "Em caso de crise alérgica, não sendo localizados os pais ou responsáveis, qual medicamento/dose deverá ser ministrado?",
            "In case of an allergic reaction, if parents cannot be reached, which medicine/dose should be given?",
          ),
          help: RECEITA,
          required: true,
          showIf: { field: "alergico", in: ["Sim"] },
        },
        ...yesThen(
          "restricao_alimentar",
          t(
            "Tem alguma restrição alimentar que não seja alergia (intolerância, opção da família, religião)?",
            "Any dietary restriction other than allergy (intolerance, family choice, religion)?",
          ),
          t(
            "Qual restrição e o que não pode ser servido?",
            "Which restriction, and what must not be served?",
          ),
          "long",
        ),
        ...yesThen(
          "problema_saude",
          t("Tem algum problema de saúde?", "Any health problem?"),
          t("Qual?", "Which one?"),
        ),
        ...yesThen(
          "medicamento",
          t("Toma algum medicamento?", "Does the child take any medicine?"),
          t("Qual?", "Which one?"),
        ),
        ...yesThen(
          "fratura",
          t("Já teve alguma fratura?", "Any fracture?"),
          t("Onde?", "Where?"),
        ),
        ...yesThen(
          "convulsoes",
          t("Já teve convulsões?", "Any seizures?"),
          t("Por quê?", "Why?"),
        ),
        ...yesThen(
          "cirurgia",
          t("Foi submetido a alguma cirurgia?", "Any surgery?"),
          t("Qual?", "Which one?"),
        ),
        ...yesThen(
          "restricao_fisica",
          t(
            "Tem alguma restrição a atividade física?",
            "Any restriction on physical activity?",
          ),
          t("Qual?", "Which one?"),
        ),
        {
          id: "febre_medicamento",
          type: "text",
          label: t(
            "Em caso de febre alta, não sendo localizados os pais ou responsáveis, qual medicamento/dose deverá ser ministrado?",
            "In case of high fever, if parents cannot be reached, which medicine/dose should be given?",
          ),
          help: RECEITA,
          required: true,
        },
        {
          id: "hospital",
          type: "text",
          label: t(
            "Encaminhar para qual hospital?",
            "Which hospital should we take the child to?",
          ),
          required: true,
        },
        ...yesThen(
          "convenio",
          t("Possui convênio médico?", "Health insurance?"),
          t("Qual?", "Which one?"),
        ),
        {
          id: "saude_outras",
          type: "long",
          label: t("Outras informações de saúde", "Other health information"),
        },
      ],
    },
    {
      id: "desenvolvimento",
      level: "crianca",
      title: t("Desenvolvimento e acompanhamento", "Development and support"),
      intro: t(
        "Estamos nos preparando para a anamnese e a sondagem do(a) estudante. As informações abaixo são importantes para que a escola esteja preparada com antecedência e possa acolher sua família com o máximo cuidado e atenção às suas necessidades.",
        "We are getting ready for the student's intake interview and placement assessment. The information below helps the school prepare in advance and welcome your family with the utmost care and attention to your needs.",
      ),
      fields: [
        {
          // Parecer jurídico de 07/12/2026: consentimento específico para dados sensíveis.
          id: "consentimento_dados_sensiveis",
          type: "consent",
          label: t(
            "Autorizo a escola a usar as informações de saúde e desenvolvimento desta seção somente para o acolhimento pedagógico do(a) estudante (LGPD, arts. 11 e 14).",
            "I authorize the school to use the health and development information in this section only for the student's educational support (LGPD, arts. 11 and 14).",
          ),
          link: {
            href: "/privacidade",
            text: t("Ler a Política de Privacidade", "Read the Privacy Policy"),
          },
          required: true,
        },
        {
          // O id fica o mesmo para não perder as respostas já dadas.
          id: "necessidade_especial",
          type: "radio",
          label: t(
            "Tem alguma necessidade específica?",
            "Does the student have any specific needs?",
          ),
          help: t(
            "Por exemplo: dislexia, discalculia, TDAH (déficit de atenção e hiperatividade), TEA (autismo), deficiência intelectual, deficiência visual ou auditiva, ou outra condição que peça adaptações ou recursos de apoio na aprendizagem.",
            "For example: dyslexia, dyscalculia, ADHD, autism (ASD), intellectual disability, visual or hearing impairment, or another condition that calls for adjustments or support resources in learning.",
          ),
          required: true,
          options: [
            opt("Sim", "Yes"),
            opt("Não", "No"),
            opt("Em investigação", "Under investigation"),
          ],
        },
        {
          id: "necessidade_qual",
          type: "text",
          label: t("Qual?", "Which one?"),
          help: t(
            "Opcional. Se preferir, conte pessoalmente na anamnese.",
            "Optional. If you prefer, tell us in person at the intake interview.",
          ),
          showIf: {
            field: "necessidade_especial",
            in: ["Sim", "Em investigação"],
          },
        },
        {
          id: "acompanhamento",
          type: "checks",
          label: t(
            "A criança faz algum tipo de acompanhamento?",
            "Is the child seeing any therapist?",
          ),
          required: true,
          options: [...PROFISSIONAIS, opt("Nenhum", "None")],
        },
        {
          id: "profissionais",
          type: "long",
          label: t(
            "Nome e telefone de cada profissional",
            "Name and phone of each professional",
          ),
          required: true,
          showIf: ALGUM_PROFISSIONAL,
        },
        {
          id: "tratamento",
          type: "long",
          label: t(
            "Que tipo de tratamento/acompanhamento já tem ou faz?",
            "What kind of treatment or support does the child have?",
          ),
          required: true,
          showIf: ALGUM_PROFISSIONAL,
        },
      ],
    },
    {
      id: "familia_estudante",
      level: "crianca",
      title: t("Família e estudante", "Family and student"),
      fields: [
        {
          id: "religiao",
          type: "radio",
          label: t(
            "A família tem religião?",
            "Does the family have a religion?",
          ),
          options: YES_NO,
        },
        {
          id: "religiao_qual",
          type: "text",
          label: t("Qual?", "Which one?"),
          showIf: { field: "religiao", in: ["Sim"] },
        },
        {
          id: "quem_cuida",
          type: "text",
          label: t(
            "Se os pais trabalham, com quem fica a criança? (fone)",
            "If parents work, who looks after the child? (phone)",
          ),
          required: true,
        },
        ...yesThen(
          "outro_participa",
          t(
            "Alguém mais participa da educação da criança?",
            "Does anybody else play an important role in the child's education?",
          ),
          t("Quem?", "Who?"),
        ),
        {
          id: "irmaos",
          type: "radio",
          label: t("A criança tem irmãos?", "Does the child have siblings?"),
          required: true,
          options: YES_NO,
        },
        {
          id: "irmao_1",
          type: "text",
          label: t(
            "Irmão 1: nome, idade e escola",
            "Sibling 1: name, age and school",
          ),
          required: true,
          showIf: { field: "irmaos", in: ["Sim"] },
        },
        {
          id: "irmao_2",
          type: "text",
          label: t(
            "Irmão 2: nome, idade e escola",
            "Sibling 2: name, age and school",
          ),
          showIf: { field: "irmaos", in: ["Sim"] },
        },
        {
          id: "irmao_3",
          type: "text",
          label: t(
            "Irmão 3: nome, idade e escola",
            "Sibling 3: name, age and school",
          ),
          showIf: { field: "irmaos", in: ["Sim"] },
        },
        {
          id: "irmaos_relacao",
          type: "long",
          label: t(
            "Como se relaciona com eles?",
            "How is the relationship with them?",
          ),
          showIf: { field: "irmaos", in: ["Sim"] },
        },
        {
          id: "tempo_livre",
          type: "long",
          label: t(
            "O que o(a) estudante mais gosta de fazer no tempo livre?",
            "What does the student like doing in free time?",
          ),
        },
        {
          id: "brincar",
          type: "text",
          label: t(
            "Tem preferência por brincar de quê?",
            "What does the child prefer to play?",
          ),
        },
        {
          id: "amigos_perto",
          type: "radio",
          label: t("Tem amigos perto de casa?", "Friends living nearby?"),
          options: YES_NO,
        },
        {
          id: "lazer",
          type: "text",
          label: t(
            "Quanto tempo é reservado por dia para lazer?",
            "How much time a day is reserved for fun?",
          ),
        },
        ...yesThen(
          "esporte",
          t("Pratica algum esporte?", "Does the student practice any sports?"),
          t("Qual(is)?", "Which?"),
        ),
        {
          id: "atividades_extras",
          type: "text",
          label: t(
            "Que atividades extras faz durante a semana?",
            "Any extra activities during the week?",
          ),
        },
      ],
    },
    {
      id: "fechamento",
      level: "crianca",
      title: t("Fechamento", "Closing"),
      fields: [
        {
          id: "entrada_facil",
          type: "long",
          label: t(
            "O que mais gostaria que soubéssemos para tornar mais fácil a entrada da criança na escola?",
            "What else would you like us to know to make the child's start at school smooth?",
          ),
        },
        {
          id: "info_relevante",
          type: "long",
          label: t(
            "Existe mais alguma informação que você ache relevante a escola estar ciente?",
            "Any other information you think the school should know?",
          ),
        },
        {
          id: "declaracao",
          type: "consent",
          label: t(
            "Declaro que as informações desta ficha são verdadeiras e que avisarei a escola caso alguma mude ao longo do ano.",
            "I declare that the information in this form is true and that I will inform the school if any of it changes during the year.",
          ),
          required: true,
        },
      ],
    },
  ],
};
