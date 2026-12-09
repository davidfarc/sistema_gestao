# Tasks

## 1. Dados no formato do ActiveSoft

- [ ] 1.1 Função pura `toActiveSoft(ficha1, família, negociação, documentos)` (aluno sem e-mail, datas dd/mm/aaaa, filiação pai/mãe, responsável financeiro, plano, desconto, vencimento, situação dos documentos); verificar com testes unitários cobrindo aluno sem CPF, 12x/13x, Prime e transferência pendente
- [ ] 1.2 Rotas `GET /api/matricula/activesoft/alunos` e `GET /api/matricula/activesoft?aluno=` só para a equipe logada; verificar que sem login devolve 401 e com login devolve o pacote de um aluno de teste no preview

## 2. Conferência no card

- [ ] 2.1 Painel na etapa Contrato: documentos com link, dados obrigatórios para o contrato (e-mail e nascimento do responsável financeiro) com aviso e atalho para "Editar ficha", e a % de desconto (até ou acima de 30%); verificar no preview com uma ficha completa e outra sem o e-mail do responsável

## 3. Extensão do Chrome

- [ ] 3.1 Estrutura da extensão (Manifest V3, permissões só para o ActiveSoft e o sistema) e janela para escolher o aluno da etapa Contrato; verificar instalando em modo desenvolvedor e listando os alunos do preview
- [ ] 3.2 Preencher "Novo aluno" (dados pessoais, endereço, dados complementares), sem e-mail e sem salvar, com o resumo do que não foi preenchido; verificar numa página de teste que imita a tela do vídeo e, depois, com a secretaria
- [ ] 3.3 Filiação e responsáveis (busca pelo CPF, Filiação 1 pai e 2 mãe, novo cadastro preenchido, responsável financeiro); verificar na página de teste e com a secretaria
- [ ] 3.4 Passos da Nova matrícula (plano sugerido, "Não aglutinar", desconto, vencimento, documentos), deixando turma A/B e modelo de contrato para a secretaria; verificar com a secretaria numa matrícula real, conferindo as parcelas

## 4. Guia e notas

- [ ] 4.1 Reescrever a etapa Contrato no guia (conferir, preencher, escolher o modelo, enviar, marcar assinado; foto 3x4 pelo link), com a instalação da extensão; exportar o PDF
- [ ] 4.2 Registrar no `SPEC-FASE2.md`

## Workflow follow-up

- Resolver as Open Questions do design antes de começar o grupo 3 (extensão permitida? API da ActiveSoft? nomes dos planos de 2027).
- Publicar só depois de "pode publicar"; arquivar a change depois.
