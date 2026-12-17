/* global chrome, ECCO_BASE, ACTIVESOFT_HOST */
"use strict";

// Janela da extensão: escolhe o aluno (etapa Contrato), busca o "pacote
// ActiveSoft" no sistema com a sessão da equipe e manda preencher a tela
// aberta. Não guarda os dados: só o id do aluno escolhido, na memória da
// sessão do navegador (some ao fechar o Chrome).

const $ = (id) => document.getElementById(id);
const api = (path) =>
  fetch(ECCO_BASE + path, { credentials: "include", cache: "no-store" });

let tab = null;
let screen = "";

const SCREENS = {
  aluno: "Novo aluno: dados pessoais, filiação, endereço e dados complementares (ou a janela Cadastro de Responsável).",
  responsavel: "Novo responsável.",
  matricula: "Nova matrícula: com as decisões confirmadas no card, segue sozinha até a Confirmação.",
  contrato: "Contratos da turma (Ver contrato(s)).",
};

function detectScreen(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return "";
  }
  if (u.hostname !== ACTIVESOFT_HOST) return "";
  const p = u.pathname;
  if (/^\/alunos\/(cadastrar|\d+\/editar)/.test(p)) return "aluno";
  if (/^\/responsaveis\/cadastrar/.test(p)) return "responsavel";
  if (/^\/alunos\/\d+\/matricular/.test(p)) return "matricula";
  if (/^\/alunos\/\d+\/documentos\//.test(p)) return "contrato";
  return "outra";
}

function showLogin() {
  $("login").hidden = false;
  $("login-link").href = ECCO_BASE;
}

async function loadStudents() {
  const sel = $("aluno");
  let r;
  try {
    r = await api("/api/matricula/activesoft/alunos");
  } catch {
    sel.innerHTML = '<option value="">Sem conexão com o sistema</option>';
    return;
  }
  if (r.status === 401 || r.redirected) {
    sel.innerHTML = '<option value="">Entre no sistema primeiro</option>';
    showLogin();
    return;
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    sel.innerHTML = `<option value="">${j.error || "Erro ao listar"}</option>`;
    return;
  }
  const { alunos } = await r.json();
  sel.innerHTML = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = alunos.length
    ? "Escolha o aluno…"
    : "Nenhum aluno na etapa Contrato";
  sel.append(first);
  for (const a of alunos) {
    const o = document.createElement("option");
    o.value = a.id;
    o.textContent = [a.aluno, a.turma].filter(Boolean).join(" · ");
    sel.append(o);
  }
  const { aluno } = await chrome.storage.session.get("aluno");
  if (aluno && alunos.some((a) => a.id === aluno)) sel.value = aluno;
  refresh();
}

function refresh() {
  const ok = Boolean($("aluno").value) && SCREENS[screen];
  $("preencher").disabled = !ok;
  $("pessoa-box").hidden = screen !== "responsavel" && screen !== "aluno";
}

function list(title, items, cls) {
  if (!items.length) return "";
  const li = items.map((t) => `<li>${escapeHtml(t)}</li>`).join("");
  return `<h2 class="${cls}">${title}</h2><ul>${li}</ul>`;
}

function escapeHtml(t) {
  return String(t).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

async function fill() {
  const out = $("resultado");
  const btn = $("preencher");
  btn.disabled = true;
  out.innerHTML = "<p>Buscando os dados…</p>";
  try {
    const id = $("aluno").value;
    const r = await api(`/api/matricula/activesoft?aluno=${encodeURIComponent(id)}`);
    if (r.status === 401 || r.redirected) {
      showLogin();
      out.innerHTML = '<p class="erro">Entre no sistema de gestão primeiro.</p>';
      return;
    }
    const pacote = await r.json();
    if (!r.ok) {
      out.innerHTML = `<p class="erro">${escapeHtml(pacote.error || "Erro")}</p>`;
      return;
    }
    out.innerHTML = "<p>Preenchendo… não mexa na tela.</p>";
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["fill.js"],
    });
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (p, opts) => window.__eccoFill(p, opts),
      args: [pacote, { pessoa: $("pessoa").value }],
    });
    const rep = res && res.result;
    if (!rep) {
      out.innerHTML = '<p class="erro">A tela não respondeu. Recarregue e tente de novo.</p>';
      return;
    }
    out.innerHTML =
      `<p><strong>${escapeHtml(rep.tela)}</strong></p>` +
      list("Preenchido (confira)", rep.preenchidos, "ok") +
      list("Não preenchido", rep.naoPreenchidos, "falta") +
      list("Com você", rep.avisos, "") +
      (pacote.pendencias.length
        ? list("Falta no sistema", pacote.pendencias, "erro")
        : "") +
      (screen === "matricula"
        ? "<p class='hint'>A matrícula não foi confirmada: confira e clique você em \"Confirmar\".</p>"
        : "<p class='hint'>Nada foi salvo. Confira e salve no ActiveSoft.</p>");
  } catch (e) {
    out.innerHTML = `<p class="erro">Erro: ${escapeHtml(e.message || e)}</p>`;
  } finally {
    refresh();
  }
}

/** Lista de profissões lida no ActiveSoft (para a Ficha 1): copiar e mandar. */
async function showProfessions() {
  const { profissoes } = await chrome.storage.local.get("profissoes");
  const b = $("copiar-profissoes");
  if (!Array.isArray(profissoes) || profissoes.length < 2) return;
  b.hidden = false;
  b.textContent = `Copiar a lista de profissões do ActiveSoft (${profissoes.length})`;
  b.onclick = async () => {
    await navigator.clipboard.writeText(profissoes.join("\n"));
    b.textContent = "Lista copiada: cole na conversa com o Claude";
  };
}

document.addEventListener("DOMContentLoaded", async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  screen = detectScreen(tab?.url || "");
  $("tela").textContent = !screen
    ? "Abra o ActiveSoft nesta aba (siga03.activesoft.com.br)."
    : SCREENS[screen]
      ? `Tela: ${SCREENS[screen]}`
      : "Abra Novo aluno, Novo responsável, Nova matrícula ou os Contratos da turma no ActiveSoft.";
  $("aluno").addEventListener("change", async () => {
    await chrome.storage.session.set({ aluno: $("aluno").value });
    $("resultado").innerHTML = "";
    refresh();
  });
  $("preencher").addEventListener("click", fill);
  loadStudents();
  showProfessions();
});
