# Tasks

## 1. Dados no formato do ActiveSoft

- [x] 1.1 Função pura `toActiveSoft(ficha1, família, negociação, documentos)` (aluno sem e-mail, datas dd/mm/aaaa, filiação pai/mãe, responsável financeiro, plano, desconto, vencimento, situação dos documentos); verificar com testes unitários cobrindo aluno sem CPF, 12x/13x, Prime e transferência pendente
- [ ] 1.2 Rotas `GET /api/matricula/activesoft/alunos` e `GET /api/matricula/activesoft?aluno=` só para a equipe logada; verificar que sem login devolve 401 e com login devolve o pacote de um aluno de teste no preview

## 2. Conferência no card

- [ ] 2.1 Painel na etapa Contrato: documentos com link, dados obrigatórios para o contrato (e-mail e nascimento do responsável financeiro) com aviso e atalho para "Editar ficha", e a % de desconto (até ou acima de 30%); verificar no preview com uma ficha completa e outra sem o e-mail do responsável

## 3. Extensão do Chrome

- [ ] 3.1 Estrutura da extensão (Manifest V3, permissões só para o ActiveSoft e o sistema) e janela para escolher o aluno da etapa Contrato; verificar instalando em modo desenvolvedor e listando os alunos do preview
- [ ] 3.2 Preencher "Novo aluno" (dados pessoais, endereço, dados complementares), sem e-mail e sem salvar, com o resumo do que não foi preenchido; verificar numa página de teste que imita a tela do vídeo e, depois, com a secretaria
- [ ] 3.3 Filiação e responsáveis (busca pelo CPF, Filiação 1 pai e 2 mãe, novo cadastro preenchido, responsável financeiro); verificar na página de teste e com a secretaria
- [ ] 3.4 Passos da Nova matrícula ("Não aglutinar", desconto, vencimento, documentos; plano só mostrado, sem marcar), deixando turma A/B e plano de pagamento para a secretaria e mostrando o modelo de contrato indicado; verificar com a secretaria numa matrícula real, conferindo as parcelas

## 4. Guia e notas

- [ ] 4.1 Reescrever a etapa Contrato no guia (conferir, preencher, escolher o modelo, enviar, marcar assinado; foto 3x4 pelo link), com a instalação da extensão; exportar o PDF
- [x] 4.2 Registrar no `SPEC-FASE2.md`

## Andamento (09/12/2026)

- 1.1 feito: 10 testes em `apps/web/lib/enrollment/activesoft.test.ts`.
- 1.2, 2.1 e 3.1: código pronto; falta o teste no preview com login (rotas 401/pacote, caixa do card, extensão listando alunos).
- 3.2, 3.3 e 3.4: testados no ActiveSoft real, sem salvar, com dados fictícios: Novo aluno (dados pessoais, endereço, complementares; filiação inexistente cai no resumo), Novo responsável (todos os campos, celular com máscara), Nova matrícula (Período/Curso/Série, 9 documentos, plano só mostrado (a extensão não marca), janela do desconto com 40,00%, vencimento dia 10 com os 12 títulos marcados, "Permitir aglutinação" desligado). A filiação é buscada pelo nome com conferência do CPF mascarado (o ActiveSoft não busca por CPF). Falta: secretaria, print dos planos de 2027 e uma matrícula real.
- Tela de contratos (09/12, pedido do David): testada numa aluna real com contrato assinado: com 40% só avisou (já há principal), com 20% orientou o principal; a janela avulsa ficou com "CONTRATO EDUCACIONAL ECCOPRIME 2027 (DESC. ESPECIAIS)" e foi cancelada. Nada gerado.
- 4.1: sugestões no guia (Claude Docs) aguardando aceite; PDF a exportar depois do aceite.
- 4.2 feito.

## Workflow follow-up

- Com o plano escolhido pela secretaria, o print dos planos de 2027 deixa de travar a 3.4; continua útil para conferir o nome do desconto.
- Publicar só depois de "pode publicar"; arquivar a change depois.
