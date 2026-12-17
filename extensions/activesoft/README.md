# Eccoprime: preencher no ActiveSoft

Extensão do Chrome (Manifest V3) das changes OpenSpec `lancamento-activesoft` e
`decisoes-no-inicio-matricula`. Copia os dados da matrícula (etapa Contrato do
sistema de gestão) para as telas do ActiveSoft, marca os campos em amarelo e
mostra um resumo. **Nunca** salva os cadastros de aluno e responsável, nunca
clica em "Confirmar" (fim da matrícula) e nunca em "Gerar contrato".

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
  diário (data da primeira presença = 1º dia letivo do ano), documentos, plano,
  descontos e simulação (vencimento e "Permitir aglutinação").
- Nova matrícula em modo contínuo: com as decisões (turma A/B, plano exato e
  contrato) confirmadas no card e sem mudança depois, a extensão preenche cada
  passo e clica em "Próximo" se nada faltou; nas janelas de desconto,
  vencimento e aglutinação, clica em "Salvar"/"Alterar" da janela depois de
  conferir os valores. Para no passo 7, antes de "Confirmar". Qualquer
  pendência: para naquele passo. Sem decisões confirmadas, preenche só o passo
  aberto e não escolhe turma nem plano.
- A janela "Cadastro de Responsável" aberta dentro do Novo aluno também é
  preenchida (escolha na extensão quem está sendo cadastrado).
- Novo aluno (0.3): se o pai, a mãe ou o responsável financeiro não existir no
  ActiveSoft, a extensão escolhe "Criar <nome>" na própria lista da filiação
  (não o botão "NOVO RESPONSÁVEL" do fim da página, que só acrescenta uma linha
  em "Outros responsáveis"), preenche a janela (Login = CPF,
  só números), mostra um aviso na página e espera até 10 minutos a secretaria
  escolher a Profissão e clicar em "Confirmar"; depois procura a pessoa e liga
  ao aluno. Mesmo nome com CPF diferente: não cadastra, avisa para conferir.
  Se uma janela inesperada ficar aberta, a extensão para e pede para fechá-la
  (antes procurava o resto dos campos dentro dela).
- Profissão (0.3.2): escolhe na lista do ActiveSoft a opção igual (ou a que
  começa com) à profissão da ficha; sem nenhuma, cadastra a profissão nova pela
  opção "Cadastrar: …" da lista (texto da ficha, em maiúsculas); se a lista não
  oferecer, "Outros".
- Responsável financeiro (0.3.6): se na ficha ele é o pai ou a mãe, a tela
  "Novo responsável" com "Responsável financeiro" escolhido só avisa e não
  preenche, para não duplicar o cadastro.
- Ordem recomendada: cadastrar os responsáveis em Responsáveis → Novo
  responsável (lá a profissão que falta é criada), depois o Novo aluno (a
  extensão acha cada um pelo CPF e liga), depois a Nova matrícula. A lista lida
  fica guardada e a janela da extensão mostra "Copiar a lista de profissões",
  para levar as mesmas opções à Ficha 1.
- Contratos da turma (`/alunos/<id>/documentos/<n>/`, em Turmas → Relatórios →
  Contratos): até 30% de desconto, orienta "Gerar contrato" (modelo principal,
  sem escolha). Acima de 30%, só o de descontos especiais: abre "Gerar contrato
  avulso/aditivo" e escolhe o modelo "(DESC. ESPECIAIS)" do ano. Se já houver
  contrato não cancelado, só avisa. Gerar (que manda o e-mail das assinaturas)
  é sempre a secretaria.
- Acha cada campo pelo rótulo, nunca pela posição. Campo não encontrado entra
  no resumo como "Não preenchido".
- Uma trava bloqueia qualquer clique por script em botões que gravam ou
  avançam; só passam "Próximo" da Nova matrícula e "Salvar"/"Alterar" de
  dentro de uma janela, clicados pela própria extensão no modo contínuo.
- Permissões: só `siga03.activesoft.com.br` e `gestao.eccoprime.com.br`.

Versão 0.1 testada em 09/12/2026 no ActiveSoft real, sem salvar nada (aluno
inativo de teste e cadastros fictícios cancelados). O modo contínuo (0.2) ainda
não foi testado no ActiveSoft real: ele clica em "Próximo" e salva as janelas
do assistente, então o teste precisa da autorização da escola.
