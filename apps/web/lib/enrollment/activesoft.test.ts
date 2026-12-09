import { test } from "node:test";
import assert from "node:assert/strict";

import {
  cursoSerie,
  dateBR,
  modeloContrato,
  parentescoAS,
  periodoDesconto,
  toActiveSoft,
  type AsEntrada,
} from "./activesoft.ts";
import type { NegotiationData } from "./negotiation";

const NEG: NegotiationData = {
  ano: "2027",
  resp_nome: "Carlos Souza",
  resp_cpf: "529.982.247-25",
  resp_email: "carlos@exemplo.com",
  resp_celular: "81999998888",
  aluno: "Ana Souza",
  turma: "Junior 2A",
  filhos: "1",
  prime: "Prime 2",
  prime_valor: 500,
  valor_12x: null,
  valor_13x: 3500,
  valor_outro: "",
  primeira_parcela: "Isenta",
  desconto_mensalidade: 40,
  desconto_periodo: "",
  forma_pagamento: "Boleto",
  valor_pagamento: null,
  vencimento: "10",
  oficinas: [],
  autorizado_por: "Direção",
  observacoes: "",
};

const FAMILIA = {
  fam_cep: "50.050-000",
  fam_endereco: "Rua das Flores",
  fam_numero: "123",
  fam_complemento: "Apto 201",
  fam_bairro: "Boa Vista",
  fam_cidade: "Recife",
  fam_uf: "PE",
  fam_email: "familia@exemplo.com",
  pai_nome: "Carlos Souza",
  pai_cpf: "529.982.247-25",
  pai_nascimento: "1985-05-10",
  pai_email: "Carlos@Exemplo.com",
  pai_celular: "(81) 99999-8888",
  pai_estado_civil: "Casado(a)",
  mae_nome: "Beatriz Souza",
  mae_cpf: "111.444.777-35",
  mae_nascimento: "1987-02-01",
  mae_email: "bia@exemplo.com",
  fin_quem: "Pai",
};

const FICHA1 = {
  ano_letivo: "2027",
  turma: "Junior 2A",
  aluno_nome: "Ana Souza",
  aluno_nascimento: "2019-03-09",
  aluno_sexo: "Feminino",
  aluno_cor_raca: "Parda",
  aluno_naturalidade: "Recife/PE",
  aluno_nacionalidade: "Brasileira",
  aluno_email: "ana@exemplo.com",
  registro_nascimento: "123456 01 55 2019 1 00012 345 0012345 67",
  registro_cartorio: "Cartório do 1º Ofício",
};

const base = (over: Partial<AsEntrada> = {}): AsEntrada => ({
  processo: "p1",
  familia: FAMILIA,
  ficha1: FICHA1,
  turma: "Junior 2A",
  negociacao: NEG,
  tasks: {
    doc_vacina: { s: "feito" },
    doc_sus: { s: "feito" },
    doc_residencia: { s: "feito" },
    doc_resp_financeiro: { s: "feito" },
    doc_foto: { s: "feito" },
    doc_parecer: { s: "feito" },
    doc_quitacao: { s: "na" },
  },
  facts: { cadastro_matricula: "2026-12-01T10:00:00Z", turma: "Junior 2A" },
  ...over,
});

test("aluno sem e-mail, datas dd/mm/aaaa e endereço pelo CEP", () => {
  const p = toActiveSoft(base());
  assert.equal(JSON.stringify(p).includes("ana@exemplo.com"), false);
  assert.equal(p.aluno.nascimento, "09/03/2019");
  assert.equal(p.aluno.sexo, "Feminino");
  assert.equal(p.aluno.corRaca, "Parda");
  assert.equal(p.aluno.naturalidade, "Recife");
  assert.equal(p.aluno.naturalidadeUf, "PE");
  assert.equal(p.endereco.cep, "50050000");
  assert.equal(p.endereco.logradouro, "Rua das Flores, 123");
  assert.equal(p.certidao.livro, "");
});

test("aluno sem CPF ainda: sai sem CPF, sem erro", () => {
  const p = toActiveSoft(base());
  assert.equal(p.aluno.cpf, "");
});

test("Filiação 1 = pai e Filiação 2 = mãe, com o CPF para conferir na busca", () => {
  const p = toActiveSoft(base());
  assert.equal(p.filiacao1?.nome, "Carlos Souza");
  assert.equal(p.filiacao1?.parentesco, "Pai");
  assert.equal(p.filiacao1?.cpf, "529.982.247-25");
  assert.equal(p.filiacao1?.cpfInicio, "529");
  assert.equal(p.filiacao1?.cpfFim, "25");
  assert.equal(p.filiacao1?.email, "carlos@exemplo.com");
  assert.equal(p.filiacao1?.celular, "81999998888");
  assert.equal(p.filiacao2?.nome, "Beatriz Souza");
  assert.equal(p.filiacao2?.parentesco, "Mãe");
  assert.equal(p.financeiro.quem, "pai");
  assert.deepEqual(p.pendencias, []);
});

test("responsável financeiro sem e-mail e sem nascimento vira pendência", () => {
  const p = toActiveSoft(
    base({
      familia: {
        ...FAMILIA,
        fin_quem: "Outra pessoa",
        fin_nome: "Maria Avó",
        fin_parentesco: "Avó materna",
      },
    }),
  );
  assert.equal(p.financeiro.quem, "outro");
  assert.equal(p.financeiro.pessoa?.parentesco, "Avó");
  assert.deepEqual(p.pendencias, [
    "E-mail do responsável financeiro",
    "Data de nascimento do responsável financeiro",
  ]);
});

test("plano: 13x com Prime 2, desconto de 40% no ano todo, vencimento e não aglutinar", () => {
  const m = toActiveSoft(base()).matricula;
  assert.equal(m.periodo, "2027");
  assert.equal(m.curso, "Ensino Fundamental I");
  assert.equal(m.serie, "Ensino Fundamental I / 2° ano");
  // Sem decisões confirmadas: nada de plano, e a extensão não segue sozinha.
  assert.deepEqual(m.plano, { nome: "", negociado: "" });
  assert.equal(m.decisoes.ok, false);
  assert.match(m.decisoes.pendencias[0]!, /Confirme as decisões/);
  assert.equal(m.situacao, "Cursando (Ativo)");
  assert.equal(m.primeiraPresenca, "");
  assert.equal(m.modeloContrato, "Só o contrato de descontos especiais (desconto de 40%, acima de 30%)");
  assert.equal(m.contratoEspecial, true);
  assert.deepEqual(m.desconto, {
    nome: "Migração / não condicionado",
    percentual: 40,
    inicio: "01/01/2027",
    fim: "31/12/2027",
    digitos: "4000",
  });
  assert.equal(m.vencimentoDia, 10);
  assert.equal(m.naoAglutinar, true);
});

test("plano 12x sem Prime e sem desconto", () => {
  const m = toActiveSoft(
    base({
      negociacao: {
        ...NEG,
        valor_12x: 3800,
        valor_13x: null,
        prime: "",
        desconto_mensalidade: null,
      },
    }),
  ).matricula;
  assert.equal(m.modeloContrato, "Contrato principal (sem desconto na mensalidade)");
  assert.equal(m.contratoEspecial, false);
  assert.equal(m.desconto, null);
});

test("decisões confirmadas: turma, plano, 1ª presença e contrato", () => {
  const conf = {
    turma: "Junior 2A",
    turmaSugerida: "Junior 2A",
    plano: "Ens. Fundamental I e II - Prime 2 - 2027 c/ Rematr Antec",
    contratoEspecial: true,
    contrato: "Só o contrato de descontos especiais",
    primeN: 2,
    opcao: "13x" as const,
    especial: false,
    negociacaoVersao: 3,
  };
  const m = toActiveSoft(
    base({
      decisoes: { confirmadas: conf, diferencas: [], negociado: "Prime 2 (terça e quinta), 13x" },
      primeiroDia: "2027-01-20",
    }),
  ).matricula;
  assert.equal(m.turma, "Junior 2A");
  assert.deepEqual(m.plano, { nome: conf.plano, negociado: "Prime 2 (terça e quinta), 13x" });
  assert.deepEqual(m.decisoes, { ok: true, pendencias: [] });
  assert.equal(m.primeiraPresenca, "20/01/2027");
  assert.equal(m.contratoEspecial, true);

  const mudou = toActiveSoft(
    base({ decisoes: { confirmadas: conf, diferencas: ["Prime mudou de 2 para 3"], negociado: "" } }),
  ).matricula.decisoes;
  assert.equal(mudou.ok, false);
  assert.match(mudou.pendencias[0]!, /Prime mudou de 2 para 3: confirme/);
});

test("documentos: entregue, dispensado e transferência pendente aguardando", () => {
  const docs = Object.fromEntries(
    toActiveSoft(
      base({ tasks: { ...base().tasks, transferencia_prazo: { s: "feito" } } }),
    ).matricula.documentos.map((d) => [d.procedimento, d.situacao]),
  );
  assert.equal(docs["Cartão de vacinação"], "Entregue");
  assert.equal(docs["Declaração de Quitação"], "Dispensado");
  assert.equal(docs["Ficha de Matrícula"], "Entregue");
  assert.equal(docs["Histórico Escolar / Transferência definitiva"], "Aguardando");
});

test("curso e série do ActiveSoft pela turma", () => {
  assert.deepEqual(cursoSerie("Kids 2B"), {
    curso: "Educação Infantil",
    serie: "Educação Infantil / Kids 2",
  });
  assert.equal(cursoSerie("Little Kids C").serie, "Educação Infantil / Little Kids");
  assert.equal(cursoSerie("Junior 7").serie, "Ensino Fundamental II / 7° ano");
  assert.equal(cursoSerie("Junior 11").serie, "Ensino Médio / 2° ano");
});

test("período do desconto, datas e parentesco", () => {
  assert.deepEqual(periodoDesconto("outubro a dezembro", "2027"), {
    inicio: "01/10/2027",
    fim: "31/12/2027",
  });
  assert.deepEqual(periodoDesconto("Fevereiro", "2028"), {
    inicio: "01/02/2028",
    fim: "29/02/2028",
  });
  assert.equal(dateBR("9/3/2019"), "09/03/2019");
  assert.equal(dateBR(""), "");
  assert.equal(parentescoAS("Tio paterno"), "Tio");
  assert.equal(parentescoAS("Madrinha"), "Outros");
});

test("modelo de contrato pela % de desconto", () => {
  assert.equal(modeloContrato(40), "Só o contrato de descontos especiais (desconto de 40%, acima de 30%)");
  assert.equal(modeloContrato(30), "Contrato principal (desconto de 30%, até 30%)");
  assert.equal(modeloContrato(30.5), "Só o contrato de descontos especiais (desconto de 30,5%, acima de 30%)");
  assert.equal(modeloContrato(null), "Contrato principal (sem desconto na mensalidade)");
});
