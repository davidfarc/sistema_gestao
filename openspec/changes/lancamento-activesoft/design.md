# Design

## Context

- **Como é feito hoje** (vídeo de 07/12/2026):
  - A secretaria digita no ActiveSoft (`siga03.activesoft.com.br`, web, login Google com verificação em duas etapas) o que está na ficha.
  - Regras da secretaria:
    - e-mail do aluno nunca;
    - RG e estado civil do aluno não;
    - CPF depois;
    - endereço pelo CEP;
    - certidão: livro e folha podem ficar em branco;
    - Filiação 1 = pai e Filiação 2 = mãe;
    - salvar como "Normal";
    - turma com mais vagas, ou a que a coordenação pedir;
    - documentos "entregue", menos a transferência;
    - "Não aglutinar";
    - desconto "Migração / não condicionado" até 31/12;
    - vencimento no dia pedido;
    - conferir as parcelas.
- **O que o sistema já tem:**
  - Ficha 1: aluno, certidão, endereço, mãe, pai e responsável financeiro completos, incluindo `aluno_cor_raca`.
  - Negociação (`NegotiationData`): `valor_12x`/`valor_13x`, `prime`, `desconto_mensalidade`, `desconto_periodo`, `vencimento`, `forma_pagamento`.
  - Os documentos com a situação de cada um.
  - "Baixar dados (JSON)".
- **A ActiveSoft não tem API nem importação** (confirmado pela escola em 09/12).

## Goals / Non-Goals

**Goals:** acabar com a digitação e com os cinco erros conhecidos. A secretaria fica só com a conferência e as decisões (turma A/B, plano de pagamento, conferir parcelas).

**Non-Goals:** salvar no ActiveSoft sem a secretaria, guardar a senha dela, automatizar o financeiro.

## Decisions

1. **Extensão do Chrome (Manifest V3), não um robô no servidor.**
   - Roda na aba do ActiveSoft em que a secretaria já está logada, então não guarda senha e não esbarra na verificação em duas etapas.
   - A extensão só tem permissão para `siga03.activesoft.com.br` e para o nosso domínio.
   - *Alternativa descartada:* robô no servidor (Playwright), por causa da senha, da verificação em duas etapas e da fragilidade.
2. **Os dados vêm de uma rota nossa, com a sessão da equipe.**
   - `GET /api/matricula/activesoft?aluno=<id>` devolve o "pacote ActiveSoft" já no formato das telas (datas dd/mm/aaaa, CEP sem máscara, textos como o ActiveSoft espera, sem o e-mail do aluno).
   - A extensão chama com os cookies da sessão do sistema (`credentials: include`). Se não houver login, recebe 401 e pede para entrar no sistema.
   - Uma lista curta `GET /api/matricula/activesoft/alunos` mostra os alunos na etapa Contrato, para a secretaria escolher.
   - O mapeamento fica numa função pura (`toActiveSoft`), com testes.
3. **Preencher sem gravar.**
   - A extensão acha cada campo pelo rótulo visível ("Nome", "Data de nascimento", "Cor ou raça"…), não por posição. Preenche e dispara os eventos de input e change da página.
   - Nunca clica em botões de gravar ou avançar.
   - Ao terminar, mostra um resumo do que preencheu e do que não achou.
4. **Uma tela por vez.** A extensão reconhece a tela aberta (Novo aluno, Cadastro de responsável, passos da Nova matrícula) e preenche só ela. A secretaria navega e salva como hoje.
5. **Filiação pelo CPF.** No campo de busca de cada filiação, a extensão digita o CPF. Se a lista do ActiveSoft trouxer uma pessoa, seleciona; se não, avisa e oferece preencher o "Novo responsável".
6. **Matrícula:**
   - O plano sai da negociação: 13 parcelas quando a negociação usa `valor_13x`, 12 quando usa `valor_12x`, e Prime conforme `prime`.
   - O nome exato do plano no ActiveSoft muda por ano e há variantes (rematrícula antecipada, alunos especiais). Por isso a extensão não marca o plano: mostra o negociado ("Prime 2, 13x") e a secretaria escolhe.
   - Contrato: até 30% de desconto, "Gerar contrato" (modelo principal da turma, sem escolha no ActiveSoft). Acima de 30%, só o de descontos especiais, pela janela "Gerar contrato avulso/aditivo" (modelo "CONTRATO EDUCACIONAL ECCOPRIME <ano> (DESC. ESPECIAIS)"). A extensão abre a janela e escolhe o modelo; se já houver contrato não cancelado, só avisa.
   - Desconto: "Migração / não condicionado", com a %, de 01/01 a 31/12 do ano letivo (ou o `desconto_periodo`).
   - Vencimento: dia da negociação.
   - Documentos: "entregue" para os resolvidos no sistema e "aguardando" para os pendentes ou com prazo (transferência definitiva).
7. **Contrato:** nada automático. O card mostra "Desconto de X% (até 30% ou acima de 30%)" como apoio.
8. **Conferência no card (etapa Contrato):** documentos com o link de cada arquivo, os dados obrigatórios (e-mail e nascimento do responsável financeiro) e o resultado.

## Risks / Trade-offs

- [O ActiveSoft muda uma tela e a extensão deixa de achar um campo] → Ela localiza os campos pelo rótulo, avisa o que não preencheu e nunca grava, então o pior caso é voltar a digitar aquele campo.
- [Extensões bloqueadas nos computadores da escola] → Plano B: uma tela no sistema com os dados na ordem do ActiveSoft e um botão "copiar" por campo. Usa a mesma rota e a mesma função de mapeamento.
- [Dado sensível trafegando para a extensão] → Só com a sessão da equipe, por HTTPS e sem guardar nada na extensão.

## Migration Plan

1. Publicar a rota e a conferência no card. Não precisa de migration.
2. Instalar a extensão no Chrome da secretaria, em modo desenvolvedor ou pela loja como "não listada". O guia vai explicar.
3. Rollback: desinstalar a extensão. A rota não muda nada no banco.

## Open Questions

- Resolvido (09/12): a escola permite instalar extensão no Chrome da secretaria. O plano B (tela de cópia) fica só como reserva.
- Resolvido (09/12): a ActiveSoft não tem API nem importação de alunos e responsáveis. A extensão é o caminho.
- Pendente: print dos nomes dos planos financeiros e dos descontos de 2027 no ActiveSoft (a escola vai mandar). Só a tarefa 3.4 depende disso.
