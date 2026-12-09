# Eccoprime: preencher no ActiveSoft

Extensão do Chrome (Manifest V3) da change OpenSpec `lancamento-activesoft`.
Copia os dados da matrícula (etapa Contrato do sistema de gestão) para as telas
do ActiveSoft. **Nunca salva**: preenche, marca os campos em amarelo e mostra um
resumo; quem clica em Salvar, Gravar, Próximo ou Alterar é a secretaria.

## Instalar (modo desenvolvedor)

1. Copie esta pasta para um lugar fixo do computador.
2. No Chrome, abra `chrome://extensions` e ligue **Modo do desenvolvedor**.
3. **Carregar sem compactação** → escolha esta pasta.
4. Entre no sistema de gestão (`config.js`, `ECCO_BASE`) no mesmo Chrome.

## Como funciona

- `popup.js` lista os alunos (`GET /api/matricula/activesoft/alunos`), busca o
  pacote do aluno escolhido (`GET /api/matricula/activesoft?aluno=<id>`, com o
  login do sistema) e injeta `fill.js` na aba do ActiveSoft.
- `fill.js` reconhece a tela pela URL e pelos campos: Novo aluno
  (`/alunos/cadastrar`), Novo responsável (`/responsaveis/cadastrar`) e os
  passos da Nova matrícula (`/alunos/<id>/matricular`): turma, documentos,
  descontos e simulação (vencimento e "Permitir aglutinação"). O plano de
  pagamento é escolha da secretaria: a extensão só mostra o negociado.
- Contratos da turma (`/alunos/<id>/documentos/<n>/`, em Turmas → Relatórios →
  Contratos): até 30% de desconto, orienta "Gerar contrato" (modelo principal,
  sem escolha). Acima de 30%, só o de descontos especiais: abre "Gerar contrato
  avulso/aditivo" e escolhe o modelo "(DESC. ESPECIAIS)" do ano. Se já houver
  contrato não cancelado, só avisa. Gerar (que manda o e-mail das assinaturas)
  é sempre a secretaria.
- Acha cada campo pelo rótulo, nunca pela posição. Campo não encontrado entra
  no resumo como "Não preenchido".
- Uma trava bloqueia qualquer clique por script em botões que gravam ou
  avançam enquanto o preenchimento roda.
- Permissões: só `siga03.activesoft.com.br` e `gestao.eccoprime.com.br`.

Testado em 09/12/2026 no ActiveSoft real, sem salvar nada (aluno inativo de
teste e cadastros fictícios cancelados).
