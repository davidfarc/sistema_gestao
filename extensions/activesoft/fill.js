/* Preenchimento das telas do ActiveSoft (OpenSpec `lancamento-activesoft`).
 *
 * Regras:
 * - acha cada campo pelo rótulo visível, nunca pela posição;
 * - preenche e dispara os eventos da página (React);
 * - turma (com A/B) e plano de pagamento: os confirmados no card da matrícula
 *   (OpenSpec `decisoes-no-inicio-matricula`); sem confirmação, não escolhe;
 * - Nova matrícula em modo contínuo (decisões confirmadas e sem mudança): com
 *   o passo todo preenchido, clica em "Próximo"; nas janelas de desconto,
 *   vencimento e aglutinação, clica em "Salvar"/"Alterar" da própria janela
 *   depois de conferir os valores. Qualquer pendência: para ali;
 * - NUNCA clica em "Confirmar" (fim da matrícula), "Gerar contrato", nem em
 *   Salvar/Gravar dos cadastros de aluno e responsável;
 * - contrato: com desconto acima de 30%, abre "Gerar contrato avulso/aditivo"
 *   e escolhe o modelo "(DESC. ESPECIAIS)"; nunca gera;
 * - Novo aluno: pai, mãe ou responsável financeiro que não existe no
 *   ActiveSoft é cadastrado pela opção "Criar <nome>" da lista, que abre a
 *   janela "Cadastro de Responsável" (Login = CPF; Profissão pela ficha:
 *   a da lista, ou cadastrada com o texto da ficha, ou "Outros"); a secretaria confere e clica em Confirmar, e a extensão liga a
 *   pessoa ao aluno;
 * - campo que não achar fica como está e entra no resumo;
 * - nunca preenche o e-mail do aluno.
 *
 * Injetado pela janela da extensão; expõe window.__eccoFill(pacote, opts).
 */
(() => {
  if (window.__eccoFill) return;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (t) =>
    String(t || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[*:]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const visible = (el) => Boolean(el && el.offsetParent !== null);
  const digits = (t) => String(t || "").replace(/\D/g, "");
  const MARK = "2px solid #f59e0b";

  /** Botões que gravam ou avançam: a extensão nunca clica neles. */
  // Texto inteiro do botão ("Alterar vencimento" do menu só abre a janela; o
  // "Alterar" da janela grava).
  const FORBIDDEN =
    /^(salvar|gravar|proximo|confirmar|alterar|finalizar|gerar contrato|enviar|concluir)( (keyboard_arrow|chevron|arrow)_\w+)?$/;

  /** Único botão que a trava deixa passar (ver press). */
  let allowedButton = null;
  /** Botões que nunca, nem no modo contínuo. */
  const NEVER = /^(confirmar|finalizar|gerar contrato|gravar|enviar|concluir)\b/;

  /** Botão visível pelo texto (o ícone do Material pode vir junto). */
  function findButton(root, name) {
    const want = norm(name);
    return (
      [...root.querySelectorAll("button")].find((b) => {
        if (!visible(b)) return false;
        const t = norm(b.textContent);
        return t === want || t.startsWith(want + " ") || t.endsWith(" " + want);
      }) || null
    );
  }

  /**
   * Clica num botão que avança ou grava. Só "Próximo" na página e
   * "Salvar"/"Alterar" dentro de uma janela; nunca Confirmar/Gerar contrato.
   */
  function press(b) {
    const t = norm(b.textContent).replace(/ (keyboard_arrow|chevron|arrow)_\w+$/, "");
    const inDialog = scopeRoot() !== document && scopeRoot().contains(b);
    const ok =
      !NEVER.test(t) &&
      (/^proximo$/.test(t) ? !inDialog : /^(salvar|alterar)$/.test(t) && inDialog);
    if (!ok) throw new Error(`botão "${t}" fora do permitido`);
    allowedButton = b;
    try {
      b.click();
    } finally {
      allowedButton = null;
    }
  }

  /** Salva a janela aberta e espera ela fechar. */
  async function saveDialog(r, name, what) {
    const root = scopeRoot();
    if (root === document) return (r.no(`${what}: janela não está aberta`), false);
    const b = findButton(root, name);
    if (!b) return (r.no(`${what}: botão "${name}" da janela não encontrado`), false);
    press(b);
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      if (!root.isConnected || !visible(root) || scopeRoot() !== root) {
        r.ok(`${what}: salvo na janela ("${name}")`);
        await sleep(1000);
        return true;
      }
    }
    r.no(`${what}: a janela não fechou depois de "${name}"; veja o aviso na tela`);
    return false;
  }

  /** Interruptor ao lado de um texto (ex.: "Alterar também a data…"). */
  function switchNear(text) {
    const want = norm(text);
    const lab = [...scopeRoot().querySelectorAll("label, span, p, div")].find(
      (x) => visible(x) && x.children.length === 0 && norm(x.textContent).startsWith(want),
    );
    let n = lab;
    for (let i = 0; i < 4 && n; i++) {
      n = n.parentElement;
      const sw =
        n &&
        n.querySelector('[role="switch"], input[type="checkbox"], [data-testid], [class*="witch"]');
      if (sw && sw !== lab) return sw;
    }
    return null;
  }
  const switchOn = (sw) =>
    sw.type === "checkbox"
      ? sw.checked
      : sw.hasAttribute("aria-checked")
        ? sw.getAttribute("aria-checked") === "true"
        : getComputedStyle(sw).backgroundColor !== "rgb(196, 196, 196)";

  function labelOf(el) {
    let n = el;
    for (let i = 0; i < 6 && n; i++) {
      n = n.parentElement;
      const l = n && n.querySelector("label");
      if (l && l.textContent.trim()) return norm(l.textContent);
    }
    return "";
  }

  function scopeRoot() {
    // Janela aberta (Novo desconto, Alterar vencimento…) tem prioridade.
    // O calendário do campo de data também tem role="dialog": fica de fora.
    const dialogs = [...document.querySelectorAll('[role="dialog"], .modal.show, .modal-dialog')]
      .filter((d) => visible(d) && !d.closest(".react-datepicker, .react-datepicker-popper"));
    return dialogs[dialogs.length - 1] || document;
  }

  /** Campo visível pelo rótulo: igual primeiro, depois começando com. */
  function field(label, { root = scopeRoot(), select = false } = {}) {
    const want = norm(label);
    const all = [...root.querySelectorAll("input, textarea")].filter(
      (i) =>
        visible(i) &&
        i.type !== "hidden" &&
        i.id !== "input_busca_novo_menu_buscar" &&
        i.id.startsWith("react-select") === select,
    );
    return (
      all.find((i) => labelOf(i) === want) ||
      all.find((i) => labelOf(i).startsWith(want)) ||
      null
    );
  }

  const setter = (el) =>
    Object.getOwnPropertyDescriptor(
      el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
      "value",
    ).set;

  const accepted = (el, value) =>
    digits(value)
      ? digits(el.value) === digits(value)
      : norm(el.value) === norm(value);

  /**
   * Preenche um campo de texto. Primeiro o valor inteiro (as datas do
   * ActiveSoft, com máscara "__/__/____", só aceitam assim); se a tela não
   * aceitar, digita caractere a caractere (máscaras de CPF, celular e valor).
   */
  async function typeInto(el, value) {
    const set = setter(el);
    el.focus();
    set.call(el, String(value));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    await sleep(120);
    if (accepted(el, value) && !/_/.test(el.value)) return;
    el.focus();
    set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    for (const ch of String(value)) {
      set.call(el, el.value + ch);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: ch, inputType: "insertText" }));
      await sleep(15);
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    el.dispatchEvent(new Event("blur", { bubbles: true }));
    await sleep(80);
  }

  function fire(el) {
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, button: 0, view: window }));
  }

  function selectValue(input) {
    const c = input.closest('[class*="container"]');
    const v = c && c.querySelector('[class*="singleValue"]');
    return v ? v.textContent.trim() : "";
  }

  async function openMenu(input) {
    const ctl = input.closest('[class*="control"]');
    if (!ctl) return [];
    ctl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      const opts = [...document.querySelectorAll('[class*="option"]')].filter((o) => o.textContent.trim());
      if (opts.length && !/carregando/i.test(opts[0].textContent)) return opts;
    }
    return [];
  }

  function closeMenu(input) {
    input.blur();
    input.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  /** Escolhe uma opção de lista (react-select). `match`: igual, começa com, ou função. */
  async function choose(input, want, match = "igual") {
    const test =
      typeof match === "function"
        ? match
        : (t) => (match === "comeca" ? norm(t).startsWith(norm(want)) : norm(t) === norm(want));
    if (test(selectValue(input))) return true;
    await openMenu(input);
    const list = document.querySelector('[class*="menu-list"]');
    let opt = null;
    for (let k = 0; k < 25 && !opt; k++) {
      opt = [...document.querySelectorAll('[class*="option"]')].find((o) => test(o.textContent.trim()));
      if (!opt && list) {
        list.scrollTop += 160;
        await sleep(120);
      }
    }
    if (!opt) {
      closeMenu(input);
      return false;
    }
    opt.click();
    await sleep(500);
    return test(selectValue(input));
  }

  // ---------- Resumo ----------
  function report(tela) {
    const r = { tela, preenchidos: [], naoPreenchidos: [], avisos: [] };
    r.ok = (t) => r.preenchidos.push(t);
    r.no = (t) => r.naoPreenchidos.push(t);
    r.info = (t) => r.avisos.push(t);
    return r;
  }

  async function text(r, label, value, opts = {}) {
    if (value === undefined || value === null || value === "") return;
    const el = field(label, opts);
    if (!el) return r.no(`${opts.nome || label}: campo não encontrado`);
    const cur = el.value.trim();
    const same = opts.mask ? digits(cur) === digits(value) : norm(cur) === norm(value);
    // `troca`: campo que o próprio ActiveSoft acabou de completar (pelo CEP).
    if (cur && !same && !opts.troca)
      return r.no(`${opts.nome || label}: já tinha "${cur}", não mexi`);
    if (!same) await typeInto(el, value);
    const okNow = opts.mask ? digits(el.value) === digits(value) : norm(el.value) === norm(value);
    if (!okNow) return r.no(`${opts.nome || label}: a tela não aceitou "${value}"`);
    el.style.outline = MARK;
    r.ok(opts.nome || label.replace(/:$/, ""));
  }

  async function pick(r, label, value, match = "igual", nome) {
    if (!value) return;
    const el = field(label, { select: true });
    if (!el) return r.no(`${nome || label}: campo não encontrado`);
    if (await choose(el, value, match)) {
      el.closest('[class*="control"]').style.outline = MARK;
      r.ok(`${nome || label}: ${selectValue(el)}`);
    } else r.no(`${nome || label}: opção "${value}" não encontrada`);
  }

  async function goSection(name) {
    const want = norm(name);
    const b = [...document.querySelectorAll("button, a, div, span")].find(
      (x) =>
        visible(x) &&
        norm(x.textContent) === want &&
        x.closest('nav, aside, ul, [class*="menu"], [class*="Menu"], [class*="tab"], [class*="Tab"], [class*="side"], [class*="Side"]'),
    );
    if (!b) return false;
    b.click();
    await sleep(700);
    return true;
  }

  // ---------- Aviso na própria página ----------
  // A janela da extensão fecha quando a secretaria clica no ActiveSoft; o que
  // precisa dela (escolher a profissão e confirmar) aparece aqui.
  function banner(msg) {
    let box = document.getElementById("ecco-banner");
    if (!msg) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("div");
      box.id = "ecco-banner";
      box.style.cssText =
        "position:fixed;top:12px;right:12px;z-index:2147483647;max-width:380px;padding:12px 34px 12px 14px;" +
        "background:#fffbeb;border:2px solid #f59e0b;border-radius:10px;font:14px/1.4 system-ui,sans-serif;" +
        "color:#78350f;box-shadow:0 4px 16px rgba(0,0,0,.18);white-space:pre-line";
      const x = document.createElement("span");
      x.textContent = "×";
      x.title = "Fechar";
      x.style.cssText = "position:absolute;top:4px;right:10px;cursor:pointer;font-size:20px";
      x.addEventListener("click", () => box.remove());
      box.appendChild(x);
      box.appendChild(document.createElement("div"));
      document.body.appendChild(box);
    }
    box.lastChild.textContent = "Eccoprime · " + msg;
  }

  // ---------- Novo aluno ----------
  /** Procura a pessoa na lista do campo de filiação e escolhe. */
  async function buscarPessoa(el, p) {
    const set = setter(el);
    el.focus();
    set.call(el, p.nome);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    let opts = [];
    for (let i = 0; i < 20; i++) {
      await sleep(250);
      opts = [...document.querySelectorAll('[class*="option"]')]
        .map((o) => ({ o, t: o.textContent.trim() }))
        .filter((x) => x.t && !/^criar\b/i.test(x.t) && !/carregando/i.test(x.t));
      if (opts.length) break;
    }
    // A busca do ActiveSoft é pelo nome e mostra o CPF mascarado: confere os
    // 3 primeiros e os 2 últimos dígitos.
    const byCpf = p.cpfInicio
      ? opts.filter((x) => new RegExp(`\\(${p.cpfInicio}\\.X{3}\\.X{3}-${p.cpfFim}\\)`).test(x.t))
      : [];
    const byName = opts.filter((x) => norm(x.t.replace(/\(.*\)$/, "")) === norm(p.nome));
    const hit = byCpf.length === 1 ? byCpf[0] : !p.cpfInicio && byName.length === 1 ? byName[0] : null;
    if (hit) {
      hit.o.click();
      await sleep(500);
      return { ok: true, byCpf: byCpf.length > 0 };
    }
    set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    closeMenu(el);
    return { ok: false, sameName: byName.length > 0 };
  }

  /** Fecha a lista aberta e limpa o que foi digitado na busca. */
  function limparBusca(el) {
    const set = setter(el);
    set.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    closeMenu(el);
  }

  /**
   * Cadastra a pessoa pela opção "Criar <nome>" da própria lista de filiação
   * (o botão "NOVO RESPONSÁVEL" do fim da página é outra coisa: acrescenta uma
   * linha em "Outros responsáveis"). Preenche a janela "Cadastro de
   * Responsável" com a ficha (Login = CPF) e espera a secretaria escolher a
   * profissão e confirmar. Nunca clica em "Confirmar".
   */
  async function criarResponsavel(r, el, pessoa, quem, nome) {
    const set = setter(el);
    el.focus();
    set.call(el, pessoa.nome);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    let criar = null;
    for (let i = 0; i < 20 && !criar; i++) {
      await sleep(250);
      criar = [...document.querySelectorAll('[class*="option"]')].find((o) =>
        /^criar\b/i.test(o.textContent.trim()),
      );
    }
    if (!criar) {
      limparBusca(el);
      r.no(`${nome}: a lista não ofereceu "Criar ${pessoa.nome}". Cadastre em Responsáveis → Novo responsável e use a extensão lá.`);
      return false;
    }
    criar.click(); // só abre a janela de cadastro
    let dlg = null;
    for (let i = 0; i < 24 && !dlg; i++) {
      await sleep(250);
      const d = scopeRoot();
      if (d !== document) dlg = d;
    }
    if (!dlg) {
      r.no(`${nome}: a janela de cadastro não abriu.`);
      return false;
    }
    if (!norm(dlg.textContent).startsWith("cadastro de responsavel")) {
      r.no(`${nome}: abriu uma janela diferente da esperada ("${dlg.textContent.trim().slice(0, 40)}…"). Feche a janela e me avise.`);
      return false;
    }
    const sub = report("");
    await preencherResponsavel(sub, pessoa, quem);
    for (const x of sub.preenchidos) r.ok(`${nome} (novo cadastro): ${x}`);
    for (const x of sub.naoPreenchidos) r.no(`${nome} (novo cadastro): ${x}`);
    banner(
      `Novo cadastro de ${pessoa.nome} (${nome}) preenchido.\n` +
        "Confira (a Profissão também) e clique em Confirmar na janela. " +
        "A extensão espera e depois continua.",
    );
    // Até 10 minutos para a secretaria confirmar (ou cancelar).
    for (let i = 0; i < 1200; i++) {
      await sleep(500);
      if (!dlg.isConnected || !visible(dlg) || scopeRoot() !== dlg) {
        banner(null);
        await sleep(1500);
        return true;
      }
    }
    banner(null);
    r.no(`${nome}: a janela do novo cadastro ficou aberta mais de 10 minutos; ligue a pessoa ao aluno à mão.`);
    return false;
  }

  async function filiacao(r, label, parentLabelIndex, p, nome, quem) {
    const inputs = () => [...document.querySelectorAll('input[id^="react-select"]')].filter(visible);
    const el = inputs().find((i) => labelOf(i) === norm(label));
    if (!el) return r.no(`${nome}: campo não encontrado`);
    if (!p) return r.info(`${nome}: não informado na Ficha 1`);
    const cur = selectValue(el);
    if (cur && norm(cur).startsWith(norm(p.nome))) r.ok(`${nome}: ${cur} (já estava)`);
    else {
      let found = await buscarPessoa(el, p);
      if (!found.ok && found.sameName) {
        r.no(`${nome}: há alguém com o nome ${p.nome} no ActiveSoft, mas com outro CPF. Confira antes de cadastrar de novo.`);
        return;
      }
      if (!found.ok) {
        // Não existe: cadastra pela janela e procura de novo.
        if (!(await criarResponsavel(r, el, p, quem, nome))) return;
        const again = inputs().find((i) => labelOf(i) === norm(label)) || el;
        const now = selectValue(again);
        found =
          now && norm(now).startsWith(norm(p.nome)) ? { ok: true, byCpf: false } : await buscarPessoa(again, p);
        if (!found.ok) {
          r.no(`${nome}: ${p.nome} ainda não aparece na busca. Se a janela foi cancelada, cadastre de novo.`);
          return;
        }
      }
      el.closest('[class*="control"]').style.outline = MARK;
      r.ok(`${nome}: ${selectValue(el)}${found.byCpf ? " (CPF confere)" : ""}`);
    }
    // Parentesco ao lado (o n-ésimo "Parentesco" da seção).
    const par = inputs().filter((i) => labelOf(i) === "parentesco")[parentLabelIndex];
    if (par && p.parentesco) {
      if (await choose(par, p.parentesco)) r.ok(`Parentesco (${nome}): ${p.parentesco}`);
      else r.no(`Parentesco (${nome}): opção "${p.parentesco}" não encontrada`);
    }
  }

  async function novoAluno(p) {
    const r = report("Novo aluno");
    const a = p.aluno;
    await goSection("Dados pessoais");
    await text(r, "Nome", a.nome);
    await pick(r, "Sexo", a.sexo);
    await pick(r, "Cor ou raça", a.corRaca);
    await text(r, "Data de nascimento", a.nascimento, { mask: true });
    if (a.cpf) await text(r, "CPF", a.cpf, { mask: true });
    else r.info("CPF do aluno: ainda não informado (é pedido depois, para o Censo)");
    r.info("E-mail do aluno: deixado em branco de propósito (quebra o Agenda Edu)");

    const aberta = () => {
      if (scopeRoot() === document) return false;
      r.no("Uma janela do ActiveSoft ficou aberta: feche-a e rode a extensão de novo para terminar.");
      return true;
    };
    await filiacao(r, "Filiação 1", 0, p.filiacao1, "Filiação 1 (pai)", "pai");
    if (aberta()) return r;
    await filiacao(r, "Filiação 2", 1, p.filiacao2, "Filiação 2 (mãe)", "mae");
    if (aberta()) return r;
    await filiacao(r, "Responsável financeiro", 2, p.financeiro.pessoa, "Responsável financeiro", "financeiro");
    if (aberta()) return r;
    r.info("Responsável pedagógico: escolha você, se precisar");

    if (await goSection("Endereço")) {
      const e = p.endereco;
      // O ActiveSoft completa rua, bairro, cidade e complemento pelo CEP (o
      // complemento vem como "de 177 a 527 - lado ímpar"). O que estava vazio
      // antes do CEP pode ser trocado pelo endereço da ficha.
      const before = {};
      for (const l of ["Logradouro", "Bairro", "Cidade", "Complemento"])
        before[l] = (field(l)?.value || "").trim();
      await text(r, "CEP", e.cep, { mask: true });
      await sleep(1500);
      const troca = (l) => ({ troca: !before[l] });
      await text(r, "Logradouro", e.logradouro, troca("Logradouro"));
      await text(r, "Bairro", e.bairro, troca("Bairro"));
      await text(r, "Cidade", e.cidade, troca("Cidade"));
      await pick(r, "UF", e.uf);
      await text(r, "Telefone residencial", e.telefone, { mask: true });
      const comp = field("Complemento");
      if (e.complemento) await text(r, "Complemento", e.complemento, troca("Complemento"));
      else if (comp && comp.value && !before.Complemento) {
        await typeInto(comp, "");
        r.ok("Complemento: limpo (o CEP tinha posto a faixa de números)");
      }
    } else r.no("Endereço: aba não encontrada");

    if (await goSection("Dados complementares")) {
      await text(r, "Naturalidade", a.naturalidade);
      await pick(r, "Naturalidade de Estado", a.naturalidadeUf);
      await text(r, "Nacionalidade", a.nacionalidade);
      const c = p.certidao;
      await text(r, "Número/Matrícula", c.numero, { nome: "Certidão: número/matrícula" });
      await text(r, "Livro", c.livro, { nome: "Certidão: livro" });
      await text(r, "Folha", c.folha, { nome: "Certidão: folha" });
      await text(r, "Cartório", c.cartorio, { nome: "Certidão: cartório" });
    } else r.no("Dados complementares: aba não encontrada");

    await goSection("Dados pessoais");
    r.info("Confira as três abas e salve.");
    return r;
  }

  // ---------- Profissão ----------
  /** Todas as opções de uma lista (rola até o fim; a lista pode ser longa). */
  async function lerOpcoes(input) {
    await openMenu(input);
    const seen = new Set();
    const list = document.querySelector('[class*="menu-list"]');
    for (let k = 0; k < 150; k++) {
      for (const o of document.querySelectorAll('[class*="option"]')) {
        const t = o.textContent.trim();
        if (t && !/carregando/i.test(t)) seen.add(t);
      }
      if (!list) break;
      const before = list.scrollTop;
      list.scrollTop += 240;
      await sleep(90);
      if (list.scrollTop === before) break;
    }
    closeMenu(input);
    await sleep(150);
    return [...seen];
  }

  /**
   * A opção do ActiveSoft que corresponde à profissão da ficha: igual (também
   * feminino/masculino), depois uma que começa com a outra (palavra inteira).
   * Sem nenhuma: "Outros".
   */
  function melhorProfissao(opcoes, valor) {
    const validas = opcoes.filter((o) => !/^(nenhum|selecione)/.test(norm(o)));
    const outros = validas.find((o) => /^outr[oa]s?\b/.test(norm(o)));
    const v = norm(valor);
    if (v) {
      const igual = validas.find((o) => norm(o) === v);
      if (igual) return { texto: igual, outros: false };
      // Feminino e masculino valem igual (médica = médico, advogada = advogado).
      const raiz = (t) =>
        norm(t)
          .replace(/\((a|o|as|os)\)/g, "")
          .trim()
          .split(" ")
          .map((w) => (w.length > 3 ? w.replace(/(as|os|a|o)$/, "") : w))
          .join(" ");
      const mesmo = validas.find((o) => raiz(o) === raiz(valor));
      if (mesmo) return { texto: mesmo, outros: false };
      // Começo igual, palavra inteira ("professor" ~ "professor universitário").
      // Não vale só conter: "diretor" não é "acessor diretoria".
      const perto = validas
        .filter((o) => {
          const n = norm(o);
          return n.length >= 4 && v.length >= 4 && (n.startsWith(v + " ") || v.startsWith(n + " "));
        })
        .sort((a, b) => Math.abs(norm(a).length - v.length) - Math.abs(norm(b).length - v.length));
      if (perto.length) return { texto: perto[0], outros: false };
    }
    return outros ? { texto: outros, outros: true } : null;
  }

  /** Cria a profissão pela opção "Cadastrar: <texto>" da própria lista. */
  async function cadastrarProfissao(r, el, valor) {
    const nova = String(valor).replace(/\s+/g, " ").replace(/[.;,]+$/, "").trim().toUpperCase().slice(0, 60);
    if (nova.length < 3) return false;
    const antes = scopeRoot();
    const set = setter(el);
    el.focus();
    set.call(el, nova);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    let opt = null;
    for (let i = 0; i < 16 && !opt; i++) {
      await sleep(250);
      opt = [...document.querySelectorAll('[class*="option"]')].find((o) =>
        /^cadastrar\s*:/i.test(o.textContent.trim()),
      );
    }
    if (!opt) {
      limparBusca(el);
      return false;
    }
    opt.click();
    for (let i = 0; i < 12; i++) {
      await sleep(250);
      if (norm(selectValue(el)) === norm(nova)) break;
    }
    if (scopeRoot() !== antes) {
      r.no(`Profissão: ao cadastrar "${nova}" abriu outra janela; conclua e confira`);
      return true;
    }
    if (norm(selectValue(el)) === norm(nova)) {
      el.closest('[class*="control"]').style.outline = MARK;
      r.ok(`Profissão: ${selectValue(el)} (nova, criada no ActiveSoft a partir da ficha)`);
      return true;
    }
    r.no(`Profissão: tentei cadastrar "${nova}", mas a tela não mostrou; confira`);
    return true;
  }

  async function escolherProfissao(r, valor) {
    const el = field("Profissão", { select: true });
    if (!el) return r.no("Profissão: campo não encontrado");
    if (selectValue(el)) return r.ok(`Profissão: ${selectValue(el)} (já estava)`);
    const opcoes = await lerOpcoes(el);
    // Guarda a lista do ActiveSoft para a Ficha 1 (botão "Copiar" na extensão).
    if (opcoes.length > 1)
      try {
        await chrome.storage.local.set({ profissoes: opcoes, profissoesEm: new Date().toISOString() });
      } catch {
        /* sem acesso ao armazenamento: segue sem guardar */
      }
    const alvo = melhorProfissao(opcoes, valor);
    // Não existe na lista: cria com o texto da ficha ("Cadastrar: …"), em
    // maiúsculas como as outras. Se a lista não oferecer, fica "Outros".
    if ((!alvo || alvo.outros) && valor && (await cadastrarProfissao(r, el, valor))) return;
    if (!alvo)
      return r.no(`Profissão: nada parecido com "${valor || "(vazio)"}" e a lista não tem "Outros"; escolha à mão`);
    if (await choose(el, alvo.texto)) {
      el.closest('[class*="control"]').style.outline = MARK;
      r.ok(
        `Profissão: ${selectValue(el)}` +
          (alvo.outros ? (valor ? ` (na ficha: "${valor}", que não está na lista)` : " (a ficha não diz)") : ""),
      );
    } else r.no(`Profissão: não consegui escolher "${alvo.texto}"; escolha à mão`);
  }

  // ---------- Novo responsável ----------
  /** Abre a parte "Mais:" da janela de cadastro de responsável, se fechada. */
  async function abrirMais(r) {
    const root = scopeRoot();
    if (root === document) return;
    if (field("Profissão", { select: true }) || field("Órgão emissor")) return; // já aberta
    const lab = [...root.querySelectorAll("label, span, p, div")].find(
      (x) => visible(x) && x.children.length === 0 && norm(x.textContent) === "mais",
    );
    let n = lab;
    for (let i = 0; i < 4 && n; i++) {
      n = n.parentElement;
      const b = n && [...n.querySelectorAll("button")].find(visible);
      if (b) {
        b.click(); // só mostra os campos
        for (let k = 0; k < 12; k++) {
          await sleep(250);
          if (field("Profissão", { select: true }) || field("Órgão emissor")) return;
        }
        break;
      }
    }
    r.no('Parte "Mais" da janela: não consegui abrir; abra e rode a extensão de novo (RG, órgão emissor e Profissão)');
  }

  /** Preenche a tela ou a janela de cadastro de responsável. Nunca salva. */
  async function preencherResponsavel(r, pessoa, quem) {
    // Na janela, RG, órgão emissor e Profissão ficam em "Mais:" (um rótulo
    // com o botão de seta ao lado, sem texto).
    await abrirMais(r);
    await text(r, "Nome", pessoa.nome);
    await text(r, "CPF ou CNPJ", pessoa.cpf, { mask: true, nome: "CPF" });
    await text(r, "Data de nascimento", pessoa.nascimento, { mask: true });
    await pick(r, "Sexo", pessoa.sexo);
    await pick(r, "Estado civil", pessoa.estadoCivil);
    await text(r, "RG", pessoa.rg);
    // Na página "Novo responsável" os rótulos têm "RG"; na janela "Cadastro de
    // Responsável" do Novo aluno, não.
    await text(r, field("RG orgão emissor") ? "RG orgão emissor" : "Órgão emissor", pessoa.rgOrgao, { nome: "Órgão emissor" });
    await text(r, field("RG data emissão") ? "RG data emissão" : "Data emissão", pessoa.rgData, { mask: true, nome: "Data de emissão do RG" });
    await text(r, "Local de trabalho", pessoa.localTrabalho);
    await text(r, "Telefone de trabalho", pessoa.telTrabalho, { mask: true });
    await text(r, "E-mail", pessoa.email);
    await text(r, "Celular", pessoa.celular, { mask: true });
    // Login: o CPF (só os números), como a secretaria faz.
    // O ActiveSoft sugere um login (ex.: "Nome_1234"); a escola usa o CPF.
    if (digits(pessoa.cpf)) await text(r, "Login", digits(pessoa.cpf), { nome: "Login (CPF)", troca: true });
    else r.no("Login: a ficha não tem o CPF; preencha à mão");
    await escolherProfissao(r, pessoa.profissao);
    if (quem === "financeiro" && (!pessoa.email || !pessoa.nascimento))
      r.no("Responsável financeiro sem e-mail ou nascimento: o contrato não sai.");
  }

  async function novoResponsavel(p, quem) {
    const pessoa =
      quem === "pai" ? p.filiacao1 : quem === "mae" ? p.filiacao2 : p.financeiro.pessoa;
    const nomes = { pai: "pai", mae: "mãe", financeiro: "responsável financeiro" };
    const r = report(`Novo responsável (${nomes[quem] || quem})`);
    if (!pessoa) {
      r.no(`O ${nomes[quem]} não está na Ficha 1.`);
      return r;
    }
    // Financeiro que é o pai ou a mãe já é cadastrado como filiação.
    const fq = p.financeiro && p.financeiro.quem;
    if (quem === "financeiro" && (fq === "pai" || fq === "mae")) {
      r.no(
        `O responsável financeiro é ${fq === "pai" ? "o pai" : "a mãe"} (${pessoa.nome}): ` +
          `cadastre só como ${fq === "pai" ? "Pai" : "Mãe"}. Não cadastre de novo, para não duplicar.`,
      );
      return r;
    }
    await preencherResponsavel(r, pessoa, quem);
    r.info("Confira e salve você.");
    return r;
  }

  // ---------- Nova matrícula ----------
  function currentStep() {
    if (scopeRoot() !== document) return "janela";
    // Passo 7: o botão "Confirmar" da matrícula (a extensão nunca clica nele).
    if (findButton(document, "Confirmar") && !findButton(document, "Próximo")) return "confirmacao";
    if (field("Período", { select: true })) return "turma";
    if (document.querySelector('[id^="plano_pagamento"]')) return "plano";
    if ([...document.querySelectorAll("tr")].some((t) => /ficha de matr/i.test(norm(t.textContent)))) return "documentos";
    if ([...document.querySelectorAll("button")].some((b) => visible(b) && norm(b.textContent).endsWith("novo desconto"))) return "descontos";
    if ([...document.querySelectorAll("button")].some((b) => visible(b) && norm(b.textContent).startsWith("operacoes")) &&
        /titulo\(s\) de cobranca/.test(norm(document.body.innerText))) return "simulacao";
    if (/data da primeira presenca/.test(norm(document.body.innerText))) return "diario";
    return "";
  }

  async function passoTurma(r, m) {
    await pick(r, "Período", m.periodo);
    await pick(r, "Curso", m.curso);
    await pick(r, "Série", m.serie);
    const turma = field("Turma", { select: true });
    if (!turma) r.no("Turma: campo não encontrado");
    else if (m.turma) {
      // "Junior 2A / 14 vagas" casa com "Junior 2A" (espaços e caixa à parte).
      const key = (t) => norm(String(t).split("/")[0]).replace(/\s+/g, "");
      if (await choose(turma, m.turma, (t) => key(t) === key(m.turma))) {
        turma.closest('[class*="control"]').style.outline = MARK;
        r.ok(`Turma: ${selectValue(turma)}`);
      } else r.no(`Turma ${m.turma} não encontrada no ActiveSoft`);
    } else {
      const opts = (await openMenu(turma)).map((o) => o.textContent.trim());
      closeMenu(turma);
      r.info(
        `Turma: escolha você${m.turmaSistema ? ` (no sistema: ${m.turmaSistema})` : ""}` +
          (opts.length ? `. Vagas: ${opts.join("; ")}` : ""),
      );
    }
    await pick(r, "Situação", m.situacao || "Cursando (Ativo)", (t) => norm(t) === norm(m.situacao || "Cursando (Ativo)"), "Situação na turma");
  }

  async function passoDiario(r, m) {
    if (!m.primeiraPresenca)
      return r.no("Data da primeira presença: configure o 1º dia letivo do ano no sistema (Configurações → Integrações)");
    await text(r, "Data da primeira presença", m.primeiraPresenca, { mask: true, troca: true });
  }

  async function passoDocumentos(r, m) {
    const rows = [...document.querySelectorAll("tr")].filter(visible);
    for (const d of m.documentos) {
      const key = norm(d.procedimento).slice(0, 14);
      const row = rows.find((t) => norm(t.textContent).startsWith(key));
      const input = row && row.querySelector('input[id^="react-select"]');
      if (!input) {
        r.no(`${d.procedimento}: linha não encontrada`);
        continue;
      }
      if (await choose(input, d.situacao)) r.ok(`${d.procedimento}: ${d.situacao}`);
      else r.no(`${d.procedimento}: opção "${d.situacao}" não encontrada`);
    }
    r.info('"Contrato escolar" fica para depois do contrato.');
  }

  // Plano de pagamento: o nome exato confirmado no card. Sem confirmação, a
  // escolha fica com a secretaria.
  async function passoPlano(r, m) {
    const neg = m.plano.negociado;
    if (!m.plano.nome) {
      r.info(`Plano de pagamento: escolha você${neg ? ` (negociado: ${neg})` : ""}.`);
      return;
    }
    const want = norm(m.plano.nome);
    const items = [...document.querySelectorAll('[id^="plano_pagamento"]')].filter(visible);
    const rowOf = (el) => el.closest("tr, li, label, [class*='Row'], [class*='row']") || el.parentElement;
    const hit = items.find((el) => {
      const t = norm(rowOf(el).textContent);
      return t === want || t.startsWith(want + " ") || t.includes(" " + want + " ") || t.endsWith(" " + want);
    });
    if (!hit) return r.no(`Plano "${m.plano.nome}" não encontrado na lista do ActiveSoft`);
    const input =
      hit.matches("input") ? hit : hit.querySelector('input[type="radio"], input[type="checkbox"]');
    if (!input || !input.checked) {
      fire(input || hit);
      await sleep(400);
    }
    if (input && !input.checked) return r.no(`Plano: não consegui marcar "${m.plano.nome}"; marque você`);
    rowOf(hit).style.outline = MARK;
    r.ok(`Plano de pagamento: ${m.plano.nome}`);
  }

  async function janelaDesconto(r, m, continuo = false) {
    const d = m.desconto;
    await pick(r, "Nome do desconto", d.nome);
    const datas = [...scopeRoot().querySelectorAll("input")].filter(
      (i) => visible(i) && labelOf(i).startsWith("data inicial"),
    );
    if (datas.length === 2) {
      await typeInto(datas[0], d.inicio);
      await typeInto(datas[1], d.fim);
      if (datas[0].value === d.inicio && datas[1].value === d.fim) {
        datas.forEach((x) => (x.style.outline = MARK));
        r.ok(`Validade: ${d.inicio} a ${d.fim}`);
      } else r.no(`Validade: a tela não aceitou ${d.inicio} a ${d.fim}`);
    } else r.no("Validade: campos de data não encontrados");
    await pick(r, "Tipo do desconto", "Percentual (%)");
    const v = field("Valor");
    if (v) {
      await typeInto(v, d.digitos);
      const got = Number(v.value.replace(/[^\d,]/g, "").replace(",", "."));
      if (Math.abs(got - d.percentual) < 0.001) {
        v.style.outline = MARK;
        r.ok(`Valor: ${v.value}`);
      } else r.no(`Valor: a tela mostrou "${v.value}", esperado ${d.percentual}%`);
    } else r.no("Valor: campo não encontrado");
    if (!continuo) r.info('Confira e clique em "Salvar" da janela do desconto.');
  }

  async function passoDescontos(r, m, continuo = false) {
    if (!m.desconto) {
      r.info("A negociação não tem desconto na mensalidade.");
      return;
    }
    if (norm(document.body.innerText).includes(norm(m.desconto.nome))) {
      r.info(`Já existe um desconto "${m.desconto.nome}" na lista: confira.`);
      return;
    }
    const b = [...document.querySelectorAll("button")].find((x) => visible(x) && norm(x.textContent).endsWith("novo desconto"));
    b.click(); // só abre o formulário
    await sleep(1200);
    const before = r.naoPreenchidos.length;
    await janelaDesconto(r, m, continuo);
    if (continuo && r.naoPreenchidos.length === before) {
      if (await saveDialog(r, "Salvar", "Desconto") && !norm(document.body.innerText).includes(norm(m.desconto.nome)))
        r.no("Desconto: salvo, mas não aparece na lista; confira");
    }
  }

  async function openOperation(name) {
    const ops = [...document.querySelectorAll("button")].find((b) => visible(b) && norm(b.textContent).startsWith("operacoes"));
    if (!ops) return false;
    ops.click();
    await sleep(500);
    const item = [...document.querySelectorAll("button, a, li")].find((x) => visible(x) && norm(x.textContent) === norm(name));
    if (!item) return false;
    item.click(); // só abre a janela
    await sleep(1200);
    return true;
  }

  async function janelaVencimento(r, m, continuo = false) {
    const root = scopeRoot();
    // As caixas do ActiveSoft são <div>; marcada = tem o ícone (svg) dentro.
    const BOX = '[class*="Checkbox__CheckboxStyled"]';
    const rows = [...root.querySelectorAll(`tbody ${BOX}`)];
    const marked = () => rows.filter((b) => b.querySelector("svg")).length;
    const head = root.querySelector(`thead ${BOX}`);
    if (rows.length && marked() < rows.length) {
      if (head && !head.querySelector("svg")) fire(head);
      await sleep(300);
      if (marked() < rows.length) for (const b of rows) if (!b.querySelector("svg")) fire(b);
      await sleep(300);
    }
    if (rows.length && marked() === rows.length) r.ok(`Títulos: os ${rows.length} marcados`);
    else r.no("Títulos: marque todos você");
    await pick(r, "Seleção do dia", "Dia específico");
    // O dia vem "1" por padrão: pode trocar.
    await text(r, "Dia específico", String(m.vencimentoDia), { nome: `Dia de vencimento: ${m.vencimentoDia}`, troca: true });
    // Gravação oficial (09/12): o desconto acompanha o novo vencimento.
    const sw = switchNear("Alterar também a data de vencimento nos descontos");
    if (!sw) r.no("“Alterar também a data de vencimento nos descontos”: interruptor não encontrado");
    else {
      if (!switchOn(sw)) fire(sw);
      await sleep(200);
      if (switchOn(sw)) r.ok("Alterar também o vencimento nos descontos: ligado");
      else r.no("Ligue você “Alterar também a data de vencimento nos descontos”");
    }
    if (!continuo)
      r.info('Confira e clique em "Alterar" da janela. Depois use a extensão de novo para o "Não aglutinar".');
  }

  function janelaAglutinacao(r, continuo = false) {
    const sw = scopeRoot().querySelector('[data-testid="permiteAglutinacao"]');
    if (!sw) return r.no("Permitir aglutinação: interruptor não encontrado");
    const on = () => getComputedStyle(sw).backgroundColor !== "rgb(196, 196, 196)";
    if (on()) fire(sw);
    if (on()) r.no("Não aglutinar: desligue você o “Permitir aglutinação”");
    else {
      sw.style.outline = MARK;
      r.ok("Não aglutinar: “Permitir aglutinação” desligado");
    }
    if (!continuo) r.info('Confira e clique em "Alterar" da janela.');
  }

  async function passoSimulacao(r, m, opts, continuo = false) {
    const vencOk = () => {
      const dias = [...document.querySelectorAll("tbody tr")]
        .map((t) => /^(\d{2})\/\d{2}\/\d{4}/.exec(t.textContent.trim()))
        .filter(Boolean)
        .map((x) => Number(x[1]));
      return !m.vencimentoDia || (dias.length > 0 && dias.every((d) => d === m.vencimentoDia));
    };
    const failed = (n) => r.naoPreenchidos.length > n;
    if (!vencOk() && !opts.aglutinar) {
      if (!(await openOperation("Alterar vencimento")))
        return r.no("Alterar vencimento: não encontrei em Operações");
      const n = r.naoPreenchidos.length;
      await janelaVencimento(r, m, continuo);
      if (!continuo || failed(n)) return;
      if (!(await saveDialog(r, "Alterar", "Vencimento"))) return;
      if (!vencOk()) return r.no(`Vencimento: depois de alterar, as parcelas não ficaram no dia ${m.vencimentoDia}`);
    }
    if (m.vencimentoDia) r.ok(`Vencimento no dia ${m.vencimentoDia}`);
    if (!(await openOperation("Alterar aglutinação")))
      return r.no("Alterar aglutinação: não encontrei em Operações");
    const n = r.naoPreenchidos.length;
    janelaAglutinacao(r, continuo);
    if (continuo && !failed(n)) await saveDialog(r, "Alterar", "Aglutinação");
    r.info("Confira as parcelas na simulação.");
  }

  const STEP_NAMES = {
    turma: "1. Definir turma",
    diario: "2. Diário de classe",
    documentos: "3. Procedimento de matrícula",
    plano: "4. Plano de pagamento",
    descontos: "5. Descontos",
    simulacao: "6. Simulação da cobrança",
    confirmacao: "7. Confirmação",
    janela: "janela aberta",
  };

  async function fillStep(step, r, m, opts, continuo) {
    if (step === "turma") await passoTurma(r, m);
    else if (step === "diario") await passoDiario(r, m);
    else if (step === "documentos") await passoDocumentos(r, m);
    else if (step === "plano") await passoPlano(r, m);
    else if (step === "descontos") await passoDescontos(r, m, continuo);
    else if (step === "simulacao") await passoSimulacao(r, m, opts, continuo);
    else if (step === "confirmacao") r.info('Confira tudo e clique você em "Confirmar".');
    else if (step === "janela") {
      const t = norm(scopeRoot().textContent);
      if (t.startsWith("novo desconto") && m.desconto) await janelaDesconto(r, m);
      else if (t.startsWith("alterar vencimento") && m.vencimentoDia) await janelaVencimento(r, m);
      else if (t.startsWith("alterar aglutinacao")) janelaAglutinacao(r);
      else r.no("Janela aberta sem dados do sistema.");
    } else r.no("Não reconheci o passo. Abra um dos passos da Nova matrícula.");
  }

  /** Espera o ActiveSoft trocar de passo depois do "Próximo". */
  async function waitStep(from) {
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const s = currentStep();
      if (s && s !== from) return s;
    }
    return "";
  }

  async function novaMatricula(p, opts) {
    const m = p.matricula;
    const dec = m.decisoes || { ok: false, pendencias: [] };
    // Modo contínuo só com as decisões confirmadas no card e sem mudança.
    const continuo = dec.ok && opts.continuo !== false;
    let step = currentStep();
    const r = report(`Nova matrícula: ${STEP_NAMES[step] || "passo não reconhecido"}`);
    if (!dec.ok) {
      for (const x of dec.pendencias) r.info(x);
      r.info("Sem as decisões confirmadas no card: preenchi só este passo.");
    }
    for (let i = 0; i < 9; i++) {
      if (i > 0) r.ok(`→ ${STEP_NAMES[step]}`);
      const before = r.naoPreenchidos.length;
      await fillStep(step, r, m, opts, continuo);
      if (!continuo || step === "confirmacao" || step === "janela" || !step) break;
      if (r.naoPreenchidos.length > before) {
        r.info(`Parei no passo ${STEP_NAMES[step]}: resolva o que falta e use a extensão de novo.`);
        break;
      }
      const next = findButton(document, "Próximo");
      if (!next) {
        r.no('Botão "Próximo" não encontrado');
        break;
      }
      press(next);
      const to = await waitStep(step);
      if (!to) {
        r.no(`O ActiveSoft não saiu do passo ${STEP_NAMES[step]}: veja o aviso na tela.`);
        break;
      }
      step = to;
    }
    r.tela = `Nova matrícula: ${STEP_NAMES[step] || "passo não reconhecido"}`;
    if (!m.plano.nome) r.info("Turma A/B e plano de pagamento: confirme no card para a extensão escolher.");
    if (m.modeloContrato) r.info(`Modelo de contrato: ${m.modeloContrato}.`);
    return r;
  }

  // ---------- Contratos da turma ("Ver contrato(s)") ----------
  // Até 30% de desconto: o contrato principal ("Gerar contrato", sem escolha
  // de modelo). Acima de 30%: só o de descontos especiais, pela janela
  // "Gerar contrato avulso/aditivo". A extensão só abre a janela e escolhe o
  // modelo; quem gera (e dispara o e-mail para as assinaturas) é a secretaria.
  async function janelaContrato(r, m) {
    const el = field("Modelo do contrato", { select: true });
    if (!el) return r.no("Modelo do contrato: campo não encontrado");
    const ano = String(m.periodo || "");
    const ok = await choose(el, "", (t) => norm(t).includes("desc. especiais") && (!ano || t.includes(ano)));
    if (ok) {
      el.closest('[class*="control"]').style.outline = MARK;
      r.ok(`Modelo do contrato: ${selectValue(el)}`);
    } else r.no(`Modelo do contrato: não achei o "(DESC. ESPECIAIS)" de ${ano}; escolha você.`);
    r.info('Confira e clique você em "Gerar contrato": o ActiveSoft manda o PDF por e-mail para quem assina.');
  }

  async function telaContratos(p) {
    const r = report("Contratos da turma");
    const m = p.matricula;
    const root = scopeRoot();
    if (root !== document) {
      if (norm(root.textContent).startsWith("gerar contrato avulso") && m.contratoEspecial) await janelaContrato(r, m);
      else r.no("Janela aberta sem dados do sistema. Feche e use a extensão de novo.");
      return r;
    }
    const ativos = [...document.querySelectorAll("tbody tr")]
      .filter(visible)
      .map((t) => norm(t.innerText))
      .filter((t) => t && !t.includes("cancelado"));
    const especial = ativos.some((t) => t.includes("desc. especiais"));
    const principal = ativos.some((t) => t.includes("principal") && !t.includes("desc. especiais"));
    if (m.modeloContrato) r.info(`Modelo de contrato: ${m.modeloContrato}.`);
    if (!m.contratoEspecial) {
      if (especial) r.no("Há um contrato de descontos especiais, mas a negociação não passa de 30%: confira.");
      if (principal) r.info("O contrato principal já foi gerado: confira a situação das assinaturas.");
      else r.info('Use "Gerar contrato" → "Gerar contrato" (o modelo principal da turma; não há o que escolher).');
      return r;
    }
    if (especial) {
      r.info("O contrato de descontos especiais já foi gerado: confira a situação das assinaturas.");
      return r;
    }
    if (principal) {
      r.no("Já existe um contrato principal não cancelado. Com desconto acima de 30% vale só o especial: confira com a direção antes de gerar outro.");
      return r;
    }
    const b = [...document.querySelectorAll("button")].find((x) => visible(x) && norm(x.textContent).startsWith("gerar contrato avulso"));
    if (!b) return (r.no('Botão "Gerar contrato avulso/aditivo" não encontrado.'), r);
    b.click(); // só abre a janela
    await sleep(1500);
    await janelaContrato(r, m);
    return r;
  }

  // ---------- Entrada ----------
  window.__eccoFill = async (pacote, opts = {}) => {
    // Trava de segurança: nenhum clique em botão que grava, mesmo por engano.
    const guard = (e) => {
      const b = e.target && e.target.closest && e.target.closest("button");
      if (e.isTrusted || !b || b === allowedButton) return;
      if (FORBIDDEN.test(norm(b.textContent))) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    document.addEventListener("click", guard, true);
    try {
      const path = location.pathname;
      const modal = scopeRoot();
      let r;
      // Janela "Cadastro de Responsável" aberta dentro do Novo aluno.
      if (modal !== document && norm(modal.textContent).startsWith("cadastro de responsavel"))
        r = await novoResponsavel(pacote, opts.pessoa || "pai");
      else if (/^\/alunos\/(cadastrar|\d+\/editar)/.test(path)) r = await novoAluno(pacote);
      else if (/^\/responsaveis\/cadastrar/.test(path) || field("CPF ou CNPJ")) r = await novoResponsavel(pacote, opts.pessoa || "pai");
      else if (/^\/alunos\/\d+\/matricular/.test(path)) r = await novaMatricula(pacote, opts);
      else if (/^\/alunos\/\d+\/documentos\//.test(path)) r = await telaContratos(pacote);
      else {
        r = report("Tela não reconhecida");
        r.no("Abra Novo aluno, Novo responsável, Nova matrícula ou os Contratos da turma.");
      }
      return { tela: r.tela, preenchidos: r.preenchidos, naoPreenchidos: r.naoPreenchidos, avisos: r.avisos };
    } finally {
      document.removeEventListener("click", guard, true);
    }
  };
})();
