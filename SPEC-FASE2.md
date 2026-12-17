# SPEC — Fase 2: Quadro mais simples, Mobile, WhatsApp e MCP

> **Rascunho de 12/11/2026**, escrito a partir do código no commit `56154a5`.
> Complementa o [`SPEC.md`](./SPEC.md) (que descreve o sistema como está). Quando esta
> fase for entregue, o conteúdo migra para lá e este arquivo some.
> Estimativas em dias de trabalho de desenvolvimento, sem contar validação com a equipe.

Ordem sugerida: **A → B → D → C**. A e B melhoram o uso diário; D depende de dados que
A começa a gravar; C tem o maior risco e depende de uma decisão de infraestrutura.

---

## A. Quadro (pipelines) — ajustes de usabilidade

Problemas encontrados no código atual e o que muda.

| # | Problema hoje | Onde | Mudança | Esforço |
|---|---|---|---|---|
| A1 | O Kanban **não atualiza sozinho**: só Conversas e o sininho assinam o Realtime. Quem deixa o quadro aberto vê dados velhos até recarregar. (O SPEC §4.2 diz que atualiza.) | `components/board/BoardView.tsx:45` | Assinar `card` e `stage` do pipeline aberto no Realtime e aplicar a mudança no estado local | 1 |
| A2 | **Busca e filtros só existem na Lista.** No Kanban não dá para achar um card nem ver "só os meus". | `ListView.tsx:54`, `ListToolbar.tsx` | Subir busca + filtros para o cabeçalho do quadro (valem para as duas visões) e incluir o atalho **Meus cards** | 1,5 |
| A3 | Card aberto vive só em memória: **não tem link**, o "voltar" do navegador sai do quadro, e existem duas telas de card para manter (modal estreito de 512 px e a página `/card/[id]`). | `BoardView.tsx:41`, `CardDetail.tsx:91` | Card aberto vira `?card=<id>` na URL; o modal passa a usar o mesmo componente da página (painel lateral largo no computador, tela cheia no celular) | 2 |
| A4 | Soltar um card **não respeita a posição** dentro da coluna (só troca de etapa), apesar de `card.position` existir. | `KanbanBoard.tsx:104-112` | Trocar `useDraggable` por `@dnd-kit/sortable` (já instalado) e gravar a posição com `core/ranking.ts` | 1,5 |
| A5 | A face do card não avisa o que importa: prazo vencido tem a mesma cor de prazo distante; não mostra progresso do checklist nem comentários. | `CardTile.tsx:86-93` | Prazo vencido em vermelho e "vence hoje" em âmbar; `3/5` do checklist; contador de comentários | 1 |
| A6 | Configuração de etapa escondida ou perigosa: a categoria muda clicando num **ponto de 8 px**; "Remover etapa" não pede confirmação; erros aparecem em `alert()`; o limite de WIP existe no banco e não aparece. | `StageHeader.tsx:72-78`, `:123`, `:66` | Categoria e limite de WIP no menu "⋯"; confirmação ao remover; avisos em *toast*; contador `4/6` na coluna quando há limite | 1 |
| A7 | Visão escolhida (Kanban/Lista) volta para Kanban a cada carregamento. | `BoardView.tsx:40` | Guardar por pipeline (mesmo cookie do último pipeline) | 0,25 |
| A8 | Novo card só pelo botão do topo, sempre na primeira etapa. | `NewCardDialog.tsx` | "+ Adicionar card" no pé de cada coluna (pipelines de formulário `simple`) | 0,5 |
| A9 | Toda gravação chama `router.refresh()`, que refaz as ~9 consultas do quadro inteiro; a Lista ainda dispara mais 4 ao abrir. | `ListView.tsx:93-116`, `lib/board/queries.ts` | Atualização local otimista; com A1 o Realtime cobre o resto, e o `refresh` fica só para erro | 1,5 |
| A10 | Mensagem de quadro vazio manda o usuário rodar `infra/apply.mjs`. | `app/(app)/board/page.tsx:39` | Texto para leigo + botão "Criar pipeline" para quem pode | 0,25 |
| A11 | O menu mostra o **e-mail** do usuário em vez do nome. | `Sidebar.tsx:155` | Mostrar nome e papel | 0,25 |

**Total A: ~11 dias.** A1, A2, A3 e A5 são os de maior efeito para quem usa todo dia.

### Dados que A passa a gravar (pré-requisito de D)

Hoje o histórico (`activity`) registra `card_moved` só com a etapa de destino, e não
registra criação de card nem conclusão. Para relatórios confiáveis:

- `card_created` no histórico, com a etapa inicial;
- `card_moved` com `fromStageId`, `toStageId` e os segundos que o card ficou na etapa anterior
  (calculado de `card.stage_entered_at`);
- nova coluna `card.completed_at`, preenchida ao entrar numa etapa de categoria `done` e
  limpa ao sair.

Migration `0035_activity_enrichment.sql`. Esforço incluído em A1/A4.

---

## B. Mobile

### B.1 Decisão

**Não é um aplicativo de loja.** É o mesmo sistema, instalável na tela inicial (PWA),
com um modo de telas simples abaixo de 768 px. Motivos: uma base de código só, o mesmo
login Google, publicação imediata sem Apple/Google, e a equipe é pequena.

### B.2 Escopo no celular

| Entra | Fica só no computador |
|---|---|
| Conversas (canais e diretas) | Configurações (usuários, papéis, alçadas) |
| Quadros: ver, abrir card, mover, comentar, marcar checklist, criar card simples | Edição de etapas, campos e regras de fluxo |
| Painel (novo, §B.4) | Lista (tabela) com edição direta |
| Avisos (sininho) | Planejamento de gastos, Gestão de Vila, Novos alunos (continuam abrindo, sem redesenho) |

### B.3 Telas

- **Navegação:** barra inferior fixa com 4 itens — Início, Quadros, Conversas (com contador),
  Avisos. Substitui o botão hambúrguer, que hoje fica por cima do seletor de pipeline
  (`Sidebar.tsx:64` × `BoardView.tsx:81`).
- **Quadro:** uma etapa por vez, com as etapas em abas roláveis no topo e deslizar para os
  lados. **Sem arrastar**: no card, botão "Mover para…" abre a lista de etapas. (Hoje o
  card tem `touch-none`, então o dedo sobre um card não rola a tela — `KanbanBoard.tsx:31`.)
- **Card:** tela cheia, comentários no fim com campo fixo no rodapé.
- **Conversas:** lista → conversa, uma tela por vez. Hoje a lista tem largura fixa de 288 px
  e nenhuma adaptação (`ChannelsView.tsx`), o que deixa a conversa espremida no celular.
- **Notificações push** (Web Push): menção, atribuição e mensagem direta. No iPhone só
  funciona com o sistema instalado na tela inicial (iOS 16.4+); a tela de Avisos explica o passo.

### B.4 Painel (novo, `/painel`)

Para o gestor ver no celular sem abrir cada quadro. Por pipeline que a pessoa enxerga:
cards por etapa, atrasados, parados há mais de N dias, concluídos na semana, e "meus cards".
Usa as mesmas consultas de D.2.

### B.5 Acessibilidade (vale para o sistema todo)

- Alvos de toque de no mínimo 44 × 44 px (hoje há botões de 24–28 px).
- Texto de leitura com no mínimo 14 px e contraste AA: os rótulos em `text-[10px]`/`text-[11px]`
  cinza-claro (`neutral-400`) não passam.
- Campos com fonte de 16 px no celular (evita o zoom automático do iPhone).
- Modais com foco preso, fechamento por Esc e retorno do foco; ícones com `aria-label`.
- Mover card pelo teclado (sensor de teclado do dnd-kit + o mesmo "Mover para…").
- Respeitar "reduzir movimento" do sistema.

### B.6 Esforço

| Item | Dias |
|---|---|
| Manifesto, ícones, instalação, barra inferior | 1,5 |
| Quadro e card no celular | 3 |
| Conversas no celular | 1,5 |
| Painel | 2 |
| Push (service worker, tabela `push_subscription`, envio pelo Worker) | 2,5 |
| Passada de acessibilidade | 2 |
| **Total B** | **~12,5** |

---

## C. WhatsApp — agente de demandas (Twilio, API oficial)

> **Redesenhado em 16/11/2026** a pedido do David. Substitui a decisão de 12/11 (API não oficial com
> gateway em VPS): o número passa a ser contratado na **Twilio**, que usa a API oficial do WhatsApp.
> Com isso **não há gateway, VPS nem computador ligado na escola**: a Twilio chama o nosso servidor
> quando chega mensagem, e o servidor chama a Twilio para responder. O risco de banimento da versão
> anterior deixa de existir.

> **Decisão final de 16/11: API não oficial com a Evolution API**, rodando num computador da escola
> sempre ligado (Docker), alcançado pelo sistema por um Cloudflare Tunnel, com um **número
> descartável** (chip próprio num Android barato; número virtual da Twilio foi descartado porque o
> WhatsApp comum costuma recusar). Motivos: custo zero por mensagem e sem a janela de 24 h nem
> modelos de mensagem. Risco aceito: o número pode ser bloqueado; troca-se o chip e pareia de novo.
> Onde este capítulo fala em Twilio, webhook assinado da Twilio e modelos da Meta, vale a Evolution
> API: webhook com segredo próprio, envio pela API dela e mensagens livres a qualquer hora. O código
> tem uma interface de provedor para trocar depois sem reescrever o agente.
>
> **Decidido em 16/11:** só telefones cadastrados falam com o agente; o telefone entra no cadastro
> do usuário, com convite para preencher no primeiro acesso. Quem libera demanda: **gestor de área
> do pipeline, Gestor e Gestor Master** (não há cargo "diretor" nessa regra).

### C.1 O que o agente faz (primeiro pipeline: Manutenção)

1. **Abrir demanda por texto ou áudio.** O professor escreve ou fala ("o ar-condicionado da minha
   sala não funciona"). O agente pergunta o que falta até ter o mínimo do pipeline; na Manutenção, o
   **número da sala**, pedindo para conferir a placa na porta quando a pessoa der um nome em vez do
   número. Com tudo em mãos, cria o card e responde com o **número do pedido**.
2. **Não duplicar.** Antes de criar, o agente procura card aberto do mesmo pipeline com a mesma sala
   e o mesmo problema. Se achar, **não cria outro**: registra um comentário no card existente ("novo
   pedido em DD/MM, por Fulano"), inclui a pessoa como acompanhante e avisa: "já existe o pedido
   #N; registrei o seu reforço e você passa a receber as atualizações".
3. **Consultar.** "Como está o pedido 142?" → etapa, responsável, prazo e última atualização.
4. **Avisar quem pediu** a cada avanço: mudou de etapa, ganhou responsável, foi concluído.
5. **Avisar a gestão:** a gestora de área do pipeline recebe a demanda nova; o responsável recebe
   quando é atribuído.
6. **Liberação.** A demanda nasce travada na entrada. Só anda quando a **gestora de área do
   pipeline** ou um **diretor** a move e atribui o responsável (pela tela, como hoje).
7. **Cobrar atualização.** Card em andamento sem novidade há 3 dias (configurável por pipeline):
   o responsável recebe um lembrete e pode responder ali mesmo; a resposta vira comentário no card.
   Prazo vencido também gera alerta.

### C.2 Regras

- **Quem fala é identificado pelo telefone** cadastrado no usuário (`app_user.phone`). Número
  desconhecido recebe uma resposta padrão e não cria nada.
- O agente age **com as permissões da pessoa** e pelas mesmas portas do servidor (criação pela caixa
  de entrada do pipeline, `CardService.move`, escopo de `lib/board/scope.ts`). Tudo fica no histórico
  como "via WhatsApp".
- **O que o agente sabe de cada pipeline é configurável**, sem código: em "Atendimento pelo
  WhatsApp" (opções do pipeline) a gestão liga o atendimento, escreve as **instruções** (as salas, o
  que há em cada uma, que tipo de demanda cabe ali) e define os dias do lembrete. As perguntas
  obrigatórias saem das **propriedades marcadas como obrigatórias** na criação (ex.: Sala, Tipo).
- Não apaga nada, não mexe em configurações, usuários, Gestão de Vila nem Novos alunos, e não tem
  acesso a dados de alunos.
- **Janela de 24 horas (regra do WhatsApp):** resposta livre só vale até 24 h depois da última
  mensagem da pessoa. Avisos fora dessa janela (avanço de etapa dias depois, lembrete) precisam de
  **modelos de mensagem aprovados pela Meta**, cadastrados na Twilio. Os textos dos modelos saem
  daqui; o cadastro é feito pelo David.

### C.3 Como funciona

```
WhatsApp ──► Twilio ──► POST /webhook (Worker `ecco-whatsapp`, assinatura conferida)
                              │ grava em `whatsapp_message` e responde 200 na hora
                              ▼
                      agente: modelo de linguagem (API do Claude) + ferramentas
                      (buscar_cards, criar_card, comentar, acompanhar, situacao)
                              │
                              ▼
                      Twilio (envio) ──► WhatsApp
```

- **Worker separado** (`apps/whatsapp`), como o do MCP: o Worker principal está perto do limite de
  3 MiB. Ele grava pelo banco com a identidade da pessoa.
- **Áudio:** a Twilio entrega o arquivo; a transcrição roda no próprio Cloudflare (Workers AI,
  modelo Whisper), sem conta nova.
- **Avisos de saída:** gatilhos do sistema (card criado, movido, atribuído) entram numa fila
  (`whatsapp_outbox`, com tentativas); a rotina agendada cuida dos lembretes de 3 dias e de atraso.
- **Banco:** `app_user.phone`; `card_follower` (quem acompanha um card); `whatsapp_conversation` e
  `whatsapp_message` (histórico curto, para o agente entender "esse pedido"); `whatsapp_outbox`;
  opções por pipeline (`whatsapp_enabled`, `whatsapp_instructions`, `update_reminder_days`); regra de
  fluxo nova "liberação pela gestão".
- **Segredos (só no Cloudflare):** credenciais da Twilio e chave da API do Claude.

### C.4 Riscos e cuidados

- **Aprovação do número pela Meta** (verificação da empresa) pode levar dias. Enquanto isso, o
  desenvolvimento usa o **ambiente de teste da Twilio** (número compartilhado, entra-se com um código).
- **Custo por mensagem:** a Twilio e a Meta cobram por mensagem/conversa, e o modelo de linguagem por
  uso. Estimar depois do primeiro mês real; limite de mensagens por pessoa por hora desde o início.
- **Dados:** o texto e o áudio passam pela Twilio, pelo Cloudflare e pelo modelo de linguagem. As
  respostas trazem número, título, etapa e prazo, não a descrição inteira.
- Se a Twilio ou o modelo falharem, o sistema segue normal; as mensagens ficam na fila.

### C.5 Etapas e esforço

| Etapa | O que entrega | Dias |
|---|---|---|
| C1 Base | Telefone no usuário, Worker, webhook com assinatura, envio, fila, tela Configurações → WhatsApp, teste no ambiente da Twilio | 3 |
| C2 Agente | Abrir demanda com perguntas guiadas, checagem de duplicado, consulta de situação, áudio, opções por pipeline | 5 |
| C3 Avisos | Acompanhantes, avisos a quem pediu, à gestora e ao responsável; modelos de mensagem | 3 |
| C4 Fluxo | Liberação pela gestora ou diretor; lembrete de 3 dias e alerta de atraso, com resposta virando comentário | 2,5 |
| **Total C** | | **~13,5** |

**Pendente com o David:** computador da escola com a Evolution API e o túnel; aparelho para o chip;
chave da API do Claude; cadastro dos telefones da equipe.

**Andamento de C**

| Etapa | Situação |
|---|---|
| C1 telefone no cadastro | Código pronto em 16/11: tabela `user_phone` (0044; cada um lê o seu, a gestão lê todos), convite "Complete seu cadastro" para quem não tem telefone (adiável por 7 dias), "Meu telefone" em Avisos, telefone na edição do usuário e aviso "sem telefone" na lista. Normalização em `core/phone.ts` (com as formas com e sem o nono dígito, para casar com o WhatsApp) |
| C1 Worker, webhook e envio | Código pronto em 18/11 (número pareado na Evolution, instância "Eccoprime Zap"): Worker `ecco-whatsapp` (`apps/whatsapp`) recebe o webhook da Evolution com senha no endereço, reconhece a pessoa pelo telefone (`whatsapp_inbound`, 0049), ignora grupos, repetidas e enxurrada, e responde. Resposta ainda FIXA (confirma a quem é da equipe; orienta o desconhecido uma vez por dia). Falta publicar: túnel do Cloudflare, 3 segredos (`WEBHOOK_SECRET`, `EVOLUTION_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), `npx wrangler deploy` e o webhook na Evolution |
| C1 em produção | Feito em 18/11: túnel `zap.eccoprime.com.br` fechado pelo Cloudflare Access (credencial de serviço), Worker publicado, webhook ligado; teste real respondeu |
| C2 agente | Código pronto em 18/11, ainda NÃO testado com o modelo de verdade (falta a chave): `apps/whatsapp/src/agent.ts` (a pedido do David em 18/11, o modelo é da **OpenAI**, não o Claude: API de conversa com ferramentas chamada direto, sem biblioteca; laço de ferramentas no próprio Worker; modelo na variável `OPENAI_MODEL`) e `whatsapp_agent` (0050), que roda com a identidade da pessoa. Ferramentas: buscar pedidos abertos (para não duplicar), criar, reforçar o existente (comentário) e consultar situação. Liga-se por pipeline em Opções do pipeline → Atendimento pelo WhatsApp (liga/desliga + instruções); as perguntas saem dos campos "pedir na criação" obrigatórios. Sem `OPENAI_API_KEY` o Worker segue na resposta fixa. **Áudio (18/11):** o Worker baixa o áudio da Evolution, transcreve pela OpenAI (`OPENAI_TRANSCRIBE_MODEL`), grava só o texto na conversa (`whatsapp_set_transcript`, 0051) e segue para o agente; até 3 minutos. **Menu (18/11):** só quando há dúvida entre pipelines o agente manda um menu numerado com os pipelines atendidos; o nome de cada item pode ser definido nas instruções do pipeline. Fica para depois: acompanhantes e avisos (C3), liberação e lembretes (C4) |
| C3 avisos e C4 fluxo | Código pronto em 18/11 (0052), testado só em banco local e com respostas simuladas. **Avisos:** gatilho em `activity` enfileira em `whatsapp_outbox` (card criado → gestores de área do pipeline; mudança de etapa → solicitante, responsável e gestores de área; responsável definido → o novo responsável e o solicitante; nunca quem fez a ação; freio de 8 por pessoa por minuto); o Worker envia a cada minuto (cron) e o aviso entra na conversa. **Liberação:** opção do pipeline `release_required` (o card só sai da 1ª etapa pelas mãos de quem gerencia o pipeline; conferido em `moveCardAs`, vale para a tela também). Por mensagem: `preparar_liberacao` confere e escolhe o responsável (um só "membro interno" no pipeline → automático; mais de um → o gestor diz o nome) e o site executa pela rota interna `/api/whatsapp/acao` (segredo `WHATSAPP_SERVICE_SECRET` nos dois Workers, ligação direta entre eles), usando o mesmo `CardService.move` e a mesma atribuição da tela (`lib/board/cardOps.ts`). **Lembrete:** `whatsapp_enqueue_reminders` (dias úteis, 8h–18h, card liberado e não concluído, parado há N dias, N por pipeline); a resposta vira comentário (`comentar_pedido`). **Número não cadastrado (pedido do David):** orienta a procurar o gestor do serviço, no máximo 3 vezes, depois silêncio |
| Fotos de evidência (23/11) | Código pronto, testado em banco local e com respostas simuladas. A pessoa manda a foto pelo WhatsApp; o Worker a baixa da Evolution, guarda no bucket `card-images` (o das imagens da descrição: leitura pública por endereço aleatório, decisão do David "por enquanto") e a deixa pendente por até 1 hora (`whatsapp_media`). Ao abrir ou reforçar um pedido, as pendentes viram anexos do card; `anexar_imagens` as põe num pedido existente (quem pediu, o responsável ou quem tem `card:update`). O modelo não vê a imagem. **Pipeline "Editora Revisão"** (erros de livro apontados por escolas): modelo de pipeline novo em `templates.ts` (Backlog → Em produção → Feito; Série, Disciplina, Período e Página obrigatórios; atendimento já ligado com instruções que exigem confirmação antes de abrir). **Google Drive (23/11, a pedido do David):** opção do pipeline `drive_archive`. A cada minuto o Worker grava o que falta: raiz → 1º campo obrigatório de opções → 2º → "Erro NNN - demais campos", com `erro.txt` e as fotos; o link da pasta entra nos anexos do card. Só gravação (`apps/whatsapp/src/drive.ts`: cria pasta e cria arquivo, nada mais); ids e numeração ficam no banco (0056). Entra como conta de serviço do Google (segredos `GOOGLE_SA_EMAIL`, `GOOGLE_SA_PRIVATE_KEY`, `DRIVE_ROOT_FOLDER_ID`); a raiz precisa estar num drive compartilhado. Não testado contra o Google real |
| Luix e rotina (25/11) | O agente passa a se chamar **Luix**. Além das demandas, registra ajustes na rotina da Gestão de Vila (falta, atraso, +time, observação) para quem tem acesso a ela: pergunta se é demanda ou rotina, se é hoje ou data futura, confirma o aluno pelo nome completo e a turma, repete tudo e só grava depois do sim (`whatsapp_routine`, 0057, grava em `sala_state` como a tela Rotina). Data passada e fim de semana são recusados. Novas telas: **Calendário** na Gestão de Vila (mês, filtro de vila, anotações por dia, inclusive futuras) e **Histórico da rotina** no cadastro do aluno. O relatório de rotina segue igual. Os nomes dos alunos passam pela OpenAI durante a conversa |

---

## D. MCP — relatórios para assistentes de IA

### D.1 O que é

Um servidor MCP remoto que deixa um assistente (Claude, por exemplo) consultar o sistema
em linguagem natural: "o que a equipe fez esta semana?", "quais pipelines estão travados?",
"como está a produtividade da Diagramação?". **Somente leitura** nesta fase.

### D.2 Ferramentas

| Ferramenta | Devolve |
|---|---|
| `listar_pipelines` | Pipelines visíveis, com etapas e contagem de cards |
| `resumo_pipeline(pipeline, período)` | Cards por etapa, criados × concluídos, atrasados, parados, tempo médio por etapa e do início ao fim |
| `atividades(período, pipeline?, usuário?, pular?)` | Linha do tempo: criações, movimentações, atribuições, prazos, emendas, comentários, checklists. Paginada (`truncado`, `proxima_pagina`), com hora de São Paulo e ações em lote agrupadas (0048) |
| `tempo_por_tarefa(período, pipeline?, usuário?)` | Horas do cronômetro: total, por pessoa, pipeline, dia e card; quem está cronometrando agora (0048). Sem `time:read`, só o próprio tempo |
| `produtividade_usuario(usuário?, período)` | Por pessoa: cards concluídos, movimentações, comentários, itens de checklist, cards em aberto e atrasados, tempo médio de conclusão |
| `produtividade_pipeline(período)` | Comparativo entre pipelines: vazão semanal, tempo de ciclo, gargalo (etapa com maior permanência) |
| `buscar_cards(texto, filtros)` | Cards por título, responsável, etapa, prazo |
| `detalhe_card(id ou #número)` | Card com campos, checklist, comentários, emendas, horas registradas e histórico |

As contas ficam em funções SQL no Postgres (`report_*`), usadas também pelo Painel (B.4).
`produtividade_*` depende dos dados novos da seção A (`fromStageId`, `completed_at`); para
o período anterior, os tempos por etapa são reconstruídos pela sequência de `card_moved`.

### D.3 Arquitetura e segurança

- **Worker separado** (`ecco-mcp`, pasta `apps/mcp`), transporte Streamable HTTP. Não entra
  no Worker principal, que já está a ~2,8 MiB do limite de 3 MiB.
- **Acesso por token pessoal**, gerado em Configurações → Integrações, mostrado uma única
  vez e guardado só como *hash* (tabela `api_token`: dono, nome, último uso, validade,
  revogação). Exige a nova permissão `report:read`.
- O token **herda o alcance do dono**: enxerga só os pipelines que a pessoa enxerga. As
  funções `report_*` recebem o usuário e aplicam o mesmo escopo do SPEC §3.3.
- `produtividade_usuario` sobre **outras pessoas** só para quem tem `user:manage`; os demais
  veem apenas os próprios números.
- Fora do alcance do MCP: Gestão de Vila e Novos alunos (dados de alunos e famílias).
- Cada chamada é registrada (quem, ferramenta, quando) e há limite de requisições por token.

### D.4 Esforço

| Item | Dias |
|---|---|
| Funções `report_*` + testes com dados reais | 3 |
| Worker MCP com as 7 ferramentas | 2,5 |
| Tokens (tela, hash, revogação), permissão, auditoria, limite | 2 |
| **Total D** | **~7,5** |

Evolução natural depois: ferramentas de escrita (`criar_card`, `comentar`, `mover_card`),
sempre pelo mesmo caminho do servidor (`CardService.move`), e a API REST `/api/v1` que o
plano original previa, sobre as mesmas funções.

---

## E. Produção Pedagógica, visual novo e tempo por tarefa (planejado em 12/11/2026)

> Demanda do setor pedagógico da editora, que hoje usa um sistema próprio (site estático +
> Supabase separado). Simulação navegável aprovada como direção; **nada implementado ainda**.

### E.1 Decidido

- **Entra como um pipeline** do nosso sistema ("Produção Pedagógica"), com as etapas Em produção →
  Aguardando análise → Em emenda → Aprovado. Segmento, tipo, início, prazo, finalização e link do
  autor viram propriedades; o número de emendas sobe a cada devolução para "Em emenda".
- **Mensagens, avisos, comentários e histórico seguem os nossos.** O "parecer" da coordenação passa
  a ser comentário + mudança de etapa.
- **Visual:** o do sistema da Produção Pedagógica (cores, fontes Literata/Figtree/IBM Plex Mono,
  componentes) aplicado ao sistema **todo**, exceto o menu lateral, que continua o nosso.
- **Lista:** o modelo novo substitui o visual da Lista atual em todos os pipelines, **sem perder**
  o que ela faz hoje (edição na célula, colunas por propriedade, filtro por qualquer propriedade,
  RICE e estrela no pipeline de demandas). Ganha: resumo clicável, filtros rápidos lado a lado,
  ordenação por qualquer coluna, planilha (CSV) e destaque de atrasado/parado. Clicar no nome abre
  o card; a célula edita.
- **Relatórios separados:** o item "Painel" do menu vira **Painéis**, com um painel por área. O
  primeiro específico é o da Produção Pedagógica (por responsável, por segmento, emendas por tipo,
  tempo do início à aprovação, atrasados). A "Visão geral" atual continua sendo um dos painéis.
- **Dados:** o setor começa do zero. Importação de materiais antigos (CSV) fica para depois, se
  for pedida.
- **Login:** Google, como o resto do sistema (o e-mail e senha do sistema antigo não vêm).

### E.2 Tempo por tarefa (substitui a ideia de "presença")

Redefinido em 12/11: o objetivo **não é registrar entrada e saída da pessoa**, e sim **quanto tempo
cada tarefa consome**, para planejar prazos. Sem vínculo com ponto ou jornada; isso constará nos
termos de uso.

| Peça | Como |
|---|---|
| Cronômetro no card | O colaborador clica em **Iniciar** no card em que vai trabalhar, **Pausar** quando para e **Retomar** depois, inclusive em outro dia. O sistema soma os períodos |
| Uma tarefa por vez | Iniciar outra tarefa pausa a anterior sozinho. Mover o card para análise também pausa |
| Esquecimento | **Sem encerramento automático** (decidido em 12/11). O contador mostra há quanto tempo está ligado; se a pessoa percebe o erro (ex.: 23 h na tarefa), ela **edita a hora em que parou** antes de encerrar e depois retoma. O sistema avisa quando um cronômetro passa de um limite (sugestão: 10 h seguidas), sem parar sozinho. Toda correção fica no histórico do card |
| Dados | Tabela `time_entry` (card, pessoa, início, fim). Total do card = soma dos períodos |
| Quem vê | **Só a gestão** vê o bloco "Equipe agora" (em que cada um está trabalhando) e os relatórios. Cada pessoa vê apenas o próprio tempo |
| Relatórios (Painéis) | No que cada um trabalhou e por quanto tempo; horas médias por tipo de material e por segmento, para planejar; horas registradas por dia |
| Exportação | **Planilha (CSV) por período**, em lote: uma linha por período trabalhado (pessoa, card, pipeline, início, fim, duração) e uma versão resumida por card. Só para a gestão |

Pontos em aberto:

1. Texto dos termos de uso (finalidade: medir tempo de tarefa, não jornada) e aviso à equipe no
   primeiro acesso. Vale uma conferida de quem cuida do jurídico/RH.
2. ~~Corrigir tempo à mão~~ — decidido: sim, pelo próprio colaborador (ver "Esquecimento").
3. Tempo de guarda dos períodos detalhados (sugestão: 12 meses; os totais por card ficam).

### E.2b "Minhas demandas": a visão do colaborador

No sistema de origem ela não é configurável: quem não é da coordenação cai direto nela. Mostra só
os materiais da própria pessoa, em duas listas (em andamento e finalizados), com o que foi
devolvido para emenda em destaque.

No nosso sistema entra como **terceira visão do pipeline**, ao lado de Kanban e Lista:

- mostra os cards em que a pessoa é responsável, com os devolvidos no topo e depois por prazo;
- cada card traz o cronômetro, "Abrir card" e "Finalizar e enviar para análise";
- **é ligada por pipeline**: na criação ou na edição do pipeline escolhe-se quais visões ele oferece (Kanban, Lista, Minhas demandas), qual abre primeiro e se o controle de tempo está ativo. Kanban e Lista não mudam de funcionamento;
- onde estiver ligada, é a visão padrão de quem não gerencia o pipeline; gestores abrem na Lista;
- na tela Início, um resumo "Minhas demandas" junta os cards da pessoa em todos os pipelines.

### E.4 Enviar card para outro pipeline (código pronto em 12/11)

Botão **"Enviar para outro pipeline"** no card (painel e página). Dois passos: escolher o destino e
**conciliar campos** (para cada campo do pipeline de origem com valor, escolher o campo do destino
ou "não levar"; o sistema sugere os de mesmo nome e tipo compatível).

- O card entra na **primeira etapa** do destino, no fim da coluna, com **número novo**.
- Fica **sem responsável**; quem tem `card:assign` no pipeline de destino recebe aviso (sininho e
  push) para definir o novo dono. O solicitante é mantido.
- Comentários, checklists, anexos e histórico acompanham o card. Campos globais não mudam.
- Campo sem correspondente **não se perde**: vira um comentário no card. Opções de seleção são
  reconhecidas pelo nome.
- A priorização do pipeline de origem é arquivada. Histórico registra `card_transferred`.
- **Quem pode:** `card:move` + enxergar o card, e poder abrir demanda no destino (mesma regra do
  formulário de criação: membro do pipeline ou caixa de entrada aberta para a pessoa).
- Não passa pelo `CardService.move` (não é mudança de etapa dentro de um fluxo): as regras de fluxo
  do destino valem a partir da entrada. A troca é a função `transfer_card` (migration 0040),
  executável só pela chave de serviço.

Limitações conhecidas: quem está com o quadro de ORIGEM aberto em outra tela só vê o card sumir ao
recarregar; o relatório `atividades` do MCP mostra o evento com o nome técnico `card_transferred`.

Situação: migration 0040 aplicada; função testada em Postgres local; tela passa em typecheck e
build; **falta testar na prévia** e publicar (ainda só no ramo).

### E.5 Arquivar e reativar card (código pronto em 13/11)

- **Arquivar card:** botão no card, junto de "Enviar para outro pipeline", antes dos comentários,
  com confirmação. Usa `card.archived_at` (já existia). **Não apaga nada.**
- Card arquivado some do quadro, da Lista, do Painel e dos relatórios do MCP. Continua abrindo pelo
  link, com uma faixa "arquivado" e o botão **Reativar card**.
- **Arquivados:** botão no topo do quadro abre a lista dos arquivados do pipeline (etapa em que
  estava, data), com **Abrir** e **Reativar**. Ao reativar, o card volta para a mesma etapa, no fim
  da coluna.
- Permissão: `card:update` + enxergar o card. Histórico: `card_archived` / `card_restored`.
- Sem migration.

Situação: passa em typecheck e build; **não exercitado em navegador**; falta testar na prévia.

### E.6 Tempo por tarefa e "Minhas demandas" (código pronto em 13/11)

- **Opções do pipeline** (botão de engrenagem no topo do quadro, para quem tem `board:configure`):
  "Visão Minhas demandas" e "Controle de tempo por tarefa". Desligadas por padrão; Kanban e Lista
  não mudam.
- **Minhas demandas** (terceira visão, ao lado de Kanban e Lista): cards em que a pessoa é
  responsável, atrasados primeiro e depois por prazo; etapa, prazo, checklist, "Mover para" e o
  cronômetro. Concluídas embaixo. É a visão que abre para quem não gerencia o pipeline (sem escolha
  salva); gestores continuam abrindo no Kanban.
- **Cronômetro**: Iniciar / Pausar / Retomar no card. Uma tarefa por vez (iniciar outra pausa a
  anterior). Pausa sozinho quando o card vai para etapa de revisão ou concluído, é arquivado ou
  enviado a outro pipeline. Sem parada por tempo; acima de 10 h seguidas aparece um aviso e o botão
  "Parei em outro horário". "Meus períodos" permite corrigir início e fim (sem sobreposição, sem
  futuro, até 24 h por período); toda correção vai para o histórico do card (`time_edited`).
- **Painéis → Tempo por tarefa** (`/painel/tempo`, só `time:read`): equipe agora, horas por pessoa e
  por pipeline, cards que mais consumiram tempo, filtro por período.
- **Planilha por período** (`/api/relatorios/tempo`): detalhada (uma linha por período trabalhado)
  ou resumo por card; CSV com ";" e vírgula decimal (abre direto no Excel). Só `time:read`.
- Cada pessoa vê só o próprio tempo; `time:read` (Gestor Master e Gestor) vê o da equipe nos cards
  que enxerga (RLS). Escrita só pelo servidor.

Ainda não feito: resumo de "Minhas demandas" de todos os pipelines na tela Início; cronômetro dentro
do card aberto (hoje fica só em Minhas demandas); horas médias por tipo de material (depende de
como o pipeline da Produção Pedagógica marcar o tipo).

Situação: migration testada em Postgres local; telas passam em typecheck e build, "Minhas
demandas" conferida em navegador com dados de exemplo; **falta aplicar a 0041 e testar na prévia**.

### E.7 Visual novo, primeira etapa (13/11)

Aplicado no sistema todo, exceto o menu lateral (continua azul-marinho, `--color-brand`):

- cores da Produção Pedagógica: ação em azul-petróleo `#1E5A6E`, fundo `#F3F5F4`, texto `#16252A`;
  a escala `neutral` do Tailwind foi redefinida em `globals.css`, então todas as telas mudaram
  juntas; cores de alerta (ok, aviso, erro, info) também;
- fontes Literata (títulos), Figtree (texto) e IBM Plex Mono (números e cronômetros);
- cabeçalho de tabela em caixa alta sobre faixa cinza (`.tabela-cab`), etiqueta com ponto
  (`.chip`), face do card com título mais forte e sem sombra.

**Lista nova (13/11):** resumo clicável no topo (um número por etapa e os atrasados; clicar
filtra), filtros rápidos lado a lado (responsável, incluindo "sem responsável"; etapa; só
atrasados), coluna **Prazo** ordenável com atrasado em vermelho, e **Baixar planilha** (CSV com as
linhas e colunas na tela). Mantido tudo o que a Lista já fazia: edição na célula, colunas por
propriedade, filtro por qualquer propriedade, RICE e estrela no pipeline de demandas.

**Lista legível (13/11):** o texto não fica mais escondido: título, etapa, solicitante,
responsável e propriedades de texto ou de opção **quebram a linha** dentro da célula (a linha cresce;
Enter grava o título, Shift+Enter quebra a linha). A **largura de cada coluna** é ajustável
arrastando a borda direita do cabeçalho (ou pelo teclado: Tab até a borda e setas), entre 60 e 640 px;
fica lembrada por pipeline neste navegador, e "Larguras padrão" volta ao original. Se as colunas
somarem mais que a tela, a tabela rola de lado. Em "Minhas demandas", o seletor de etapa não passa
mais da borda do card.

Ainda não: destaque de card **parado** na Lista (o quadro ainda não carrega a data de entrada na
etapa) e o **modo escuro**, que a simulação tem e o sistema ainda não.

Também em 13/11: telas de erro com "Recarregar" (`app/global-error.tsx`, `app/(app)/error.tsx`);
quando o erro é de versão antiga depois de uma publicação, a página recarrega sozinha uma vez.

### E.8 Pipeline Produção Pedagógica e painel por pipeline (código pronto em 13/11)

- **Modelo ao criar pipeline:** em "Novo pipeline" há o campo **Modelo**. "Produção Pedagógica"
  cria as etapas Em produção → Aguardando análise (revisão) → Em emenda → Aprovado (concluído); as
  propriedades Segmento (Infantil, Fundamental 1, Fundamental 2) e Tipo de material (Básico, Up
  Grades, Escrita do Zero, Revisão Diagramado), que aparecem no card, e Início, Finalização e Link
  do autor; o prazo é o do próprio card. Já liga "Minhas demandas", o cronômetro e o painel
  próprio. Depois de criado é um pipeline comum: tudo pode mudar. Os modelos ficam em
  `lib/board/templates.ts`.
- **Emendas:** qualquer etapa pode ser marcada como **Etapa de emenda** (menu ⋯ da etapa). Cada vez
  que um card entra nela, o contador do card sobe (gatilho no banco, `card.rework_count`, vale para
  qualquer caminho que mude a etapa). O número aparece na face do card (selo âmbar) e numa coluna
  **Emendas** da Lista, ordenável e na planilha.
- **Painel por pipeline:** opção "Painel próprio em Painéis" nas opções do pipeline (engrenagem).
  Cada pipeline com a opção ganha uma aba em Painéis (`/painel/pipeline/<id>`): cards por etapa e
  atrasados; cards por responsável e por cada propriedade de opção (barras por etapa); emendas por
  opção; horas médias por opção nos cards concluídos e horas registradas hoje (só com `time:read`);
  dias da criação à conclusão e % concluídos sem emenda; lista de atrasados. É genérico: as quebras
  saem das propriedades de opção do pipeline, sem nome de campo fixo no código.
- Migration `0042_rework_and_panels.sql`. Antes dela o quadro funciona igual (sem emendas e sem a
  opção de painel); o modelo cria o pipeline sem a etapa de emenda marcada.

### E.9 Alçadas de acesso por pipeline (16/11)

Modelo (confirmado pelo David em 16/11):

| Papel | Pipelines que enxerga | Relatórios (Painéis, Tempo por tarefa) | Configura |
|---|---|---|---|
| Gestor Master | Todos | Todos | Tudo: pipelines, propriedades globais, papéis, usuários |
| Gestor | Todos | Todos | Pipelines, propriedades, usuários (não edita papéis) |
| Gestor de área | Só os marcados para ele | Só dos pipelines dele, inclusive o tempo da equipe neles | Etapas e cards dos pipelines dele |
| Membro interno | Só os marcados para ele | Visão geral e painéis dos pipelines dele; o próprio tempo | — |
| Externo | Só os cards atribuídos a ele | — | — |

- **Onde se define:** Configurações → Usuários, coluna **Pipelines**: "Todos" para quem vê tudo;
  para os demais, um botão com a contagem que abre a lista de pipelines para marcar. "Nenhum" fica
  em destaque. A mesma lista continua editável por pipeline, no seletor de pipelines.
- Pipeline novo não entra automaticamente para ninguém: o Gestor marca quem enxerga.
- Visão geral, painel próprio e Tempo por tarefa já leem com o RLS da pessoa, então mostram só o
  que ela enxerga. A 0043 dá `time:read` ao Gestor de área; a policy de `time_entry` limita aos
  cards que ele enxerga.
- Escritas conferem o escopo no servidor (ver "Segurança").

### E.10 Ajustes de 16/11 (pedido do David)

- **Lista no celular:** o botão Kanban/Lista aparece também no celular e a Lista abre de verdade
  (a tabela rola de lado). Antes o celular mostrava sempre uma etapa por vez, mesmo com "Lista"
  escolhida. O Kanban do celular continua sendo uma etapa por vez.
- **Minhas demandas sem troca de etapa:** o card mostra a etapa só para leitura. Mudar de etapa fica
  no Kanban, na Lista e com o card aberto.
- **Prazo editável (17/11):** o prazo do card (coluna "Prazo", presente em todos os quadros) era só
  leitura: nenhuma tela gravava. Agora edita-se na Lista (campo de data na célula) e no card aberto
  (seção "Prazo", com "Remover prazo"). Grava por `updateCard` (permissão `card:update` + escopo) e
  registra no histórico ("definiu/mudou/removeu o prazo").
- **Emendas editáveis (17/11):** a contagem automática continua (sobe 1 a cada ENTRADA do card numa
  etapa de emenda, venha de onde vier; reordenar dentro da etapa não conta), e o número agora pode
  ser corrigido à mão: na coluna Emendas da Lista e na seção "Emendas" do card aberto (0 a 999). A
  correção entra no histórico. O selo no card continua.
- **Prazo e emendas só pela gestão do pipeline (17/11):** os dois aparecem para todos, mas o botão
  de editar (lápis na Lista, "Editar prazo" / "Editar emendas" no card aberto) só aparece para quem
  gerencia aquele pipeline: Gestor de área que é membro dele, Gestor e Gestor Master. No servidor,
  `updateCard` exige `stage:manage` e que a pessoa enxergue o pipeline do card; os demais recebem
  recusa mesmo chamando direto.
- **Trazer propriedades de outro pipeline (17/11):** nas opções do pipeline (engrenagem), quem tem
  `field:manage` escolhe um pipeline de origem, vê o que muda e confirma. Só acrescenta no destino:
  cria as propriedades que faltam (com as opções e as marcações de aparecer no card, na criação e
  obrigatória) e as opções que faltam nas de opção; não apaga, não renomeia, não troca tipo e não
  toca nas etapas. Mesmo nome com tipo incompatível fica como está e é avisado. A regra de "mesma
  propriedade" é a do envio de card (nome igual e tipo compatível; opções pelo rótulo), em
  `core/fieldSync.ts`. Primeiro uso: Editora Pedagógico → Editora Diagramação.
- **Importar lista de usuários (17/11):** em Configurações → Usuários, "Importar lista": cola-se os
  e-mails, escolhe-se o papel e os pipelines; cria quem não existe e, para quem já existe, só
  acrescenta os pipelines. Um e-mail por chamada ao servidor (limite de subrequisições do Worker).
- **Nome da etapa no Kanban** com a mesma letra da Lista (17/11).
- **Link para o card na menção (17/11):** a mensagem que a pessoa mencionada recebe nas Conversas
  termina com a referência ao card (`/board?card=<id>`), mostrada como o link "Abrir o card"
  (`components/channels/MessageBody.tsx`). Endereços http(s) colados em mensagens também viram
  link; o resto continua texto puro. Mensagens antigas não ganham o link.
- **Limpeza do tamanho do Worker (17/11):** medido por pacote (metafile do esbuild do OpenNext). O
  Supabase entrava três vezes no bundle do Next, uma por camada do servidor; passou para
  `serverExternalPackages` e o OpenNext o empacota uma vez: **2.966 → 2.897 KiB** (limite 3.072).
  Conferido no runtime dos Workers local (`wrangler dev`): login, redirecionamento do middleware,
  `robots.txt` e a troca de código do `/auth/callback`. O que resta é quase todo do próprio Next
  (~2 MiB sem compressão), das páginas e do motor do Prisma (864 KiB comprimido, só usado por Novos
  alunos). Ganho maior daqui em diante pede separar Novos alunos em outro Worker ou o plano pago.
- **Aviso de atribuição nas Conversas (17/11):** quem é definido como responsável já recebia o
  aviso no sininho e o push; agora recebe também uma mensagem direta de quem atribuiu, com o link
  "Abrir o card", e o aviso do sininho mostra o nome do card e do pipeline.
- **Permissão `card:transfer` (17/11):** "Enviar cards para qualquer pipeline", em Configurações →
  Papéis. Com ela, o botão "Enviar para outro pipeline" lista todos os pipelines da organização;
  sem ela, só os de que a pessoa participa ou com a caixa de entrada aberta para ela (antes, só o
  Gestor, que vê todos, conseguia enviar para qualquer um). Nenhum papel a recebe por padrão.
- **Página tremendo em "Minhas demandas" (corrigido em 17/11):** com zoom no navegador, a largura
  do cabeçalho preso era calculada a partir da largura arredondada da janela e ficava alguns pixels
  maior que a área de conteúdo; isso criava uma barra de rolagem, que mudava a medida, que tirava a
  barra, em laço. Agora o cabeçalho só tem largura própria no Kanban e na Lista, medida pela
  própria área com 1px de folga, e a página reserva sempre o espaço da barra vertical
  (`scrollbar-gutter: stable`). Reproduzido e conferido com larguras fracionárias nas três visões.
- **Abrir "Novo card" e a Lista sem espera (18/11):** o clique em "Novo card" fazia três idas ao
  servidor em fila (recarregar o quadro inteiro por causa do `?novo=1`, buscar propriedades e
  pessoas, buscar modelos de checklist). Agora: (1) o endereço muda por `history.replaceState`, sem
  pedir o quadro de novo; (2) propriedades, valores, pessoas e modelos são buscados uma vez, em
  segundo plano, logo depois de o quadro aparecer (`BoardExtras`, numa chamada só) e reaproveitados
  pelos três formulários e pela Lista, que abre com as colunas prontas e confere por trás; (3) ao
  salvar, o formulário some na hora, o card aparece na primeira etapa como "salvando…" e é trocado
  pelo card de verdade quando o servidor responde; se o servidor recusar, o formulário volta com o
  erro e tudo o que foi digitado. Conferido em navegador local: janela em ~130 ms, Lista em
  ~140 ms, e o caminho de falha.
- **Modo escuro: descartado.** No lugar, a cor principal (menu e botões) passa a verde, no padrão do
  site da editora (lidas das imagens do site): menu `#092c23`; botões e links em verde mais vivo `#12703f` (a primeira versão, `#1d453a`, ficou sem contraste); item ativo do menu com o verde-limão `#a2c53e`.

### E.11 Modelos de checklist por pipeline (código pronto em 17/11)

Decidido com o David em 17/11: cada pipeline tem os seus modelos; sem checklist automático; no
formulário de criação a escolha é opcional.

- **Salvar como modelo:** em qualquer checklist de um card, a gestão do pipeline (`stage:manage` +
  enxergar o pipeline) clica em "salvar como modelo"; guarda o nome e os itens.
- **Usar modelo:** no card aberto, "Usar modelo" cria o checklist com todos os itens desmarcados
  (quem tem `card:update`). É cópia: editar o modelo depois não muda os cards.
- **Na criação:** os três formulários (simples, genérico e demandas) mostram "Checklists (opcional)"
  quando o pipeline tem modelos; o card nasce com os marcados.
- **Gerenciar modelos:** no card aberto, renomear, editar os itens (um por linha) e excluir.
- Migration `0045_checklist_templates.sql` (tabela `checklist_template`; leitura para quem enxerga o
  pipeline, escrita só pelo servidor). Antes dela, nada disso aparece e o resto funciona igual.
- A cópia para o card fica em `lib/board/checklistCopy.ts`, fora do arquivo de Server Actions,
  porque não confere permissão sozinha.

### E.12 Importação do sistema antigo "Produção Pedagógica" (roteiro pronto em 17/11)

Decidido com o David em 17/11: traz **tudo** (inclusive aprovados) para o pipeline **Editora
Pedagógico**; o diário vira texto corrido na descrição do card. Substitui o "começa do zero" de E.1.

Como eu não tenho acesso a nenhum dos dois bancos, a importação é um roteiro em três arquivos de
`infra/import/` (sem dado nenhum dentro), rodados pelo David no SQL Editor do banco atual:

1. `producao_pedagogica_1_preparo.sql`: cria tabelas de passagem (`import_pp_*`, só texto, sem
   acesso pela API) para receber os CSVs exportados do Supabase antigo.
2. `producao_pedagogica_2_importar.sql`: função `import_producao_pedagogica(pipeline, e-mail de
   quem assina, gravar)`. Com `false` **simula** e devolve o resumo (cards por etapa, responsáveis
   sem usuário, opções acrescentadas, avisos) sem gravar; com `true` grava. Rodar de novo não
   duplica (`import_pp_feito`).
3. `producao_pedagogica_3_limpeza.sql`: apaga as tabelas de passagem e a função.

Conversão: material → card; prazo → prazo; responsável pelo e-mail; etapa pela mesma regra de tela
do sistema antigo (aprovado → concluída; emenda → etapa de emenda; entregue ou reentregue →
revisão; resto → em andamento); emendas → emendas; segmento, tipo, início, finalização e link do
autor → propriedades de mesmo nome (opção inexistente é acrescentada); comentários do parecer →
comentários, assinados pelo e-mail informado, com a data original; histórico → histórico
(`legacy_note`). **Diário:** no sistema antigo é por pessoa e por dia, sem ligação com material;
entra na descrição de cada card do responsável os dias entre o início e o fim daquele material
(dia fora de qualquer material não entra; dia coberto por dois materiais entra nos dois).

**Executada em 17/11 pelo David:** 51 materiais importados (15 em produção, 6 aguardando
aprovação, 2 em emenda, 28 concluídos), 14 comentários e 228 linhas de histórico; sem avisos.
Ajustes feitos durante a simulação: início → propriedade "Data inicial"; link do autor →
"Pasta de trabalho"; tipos antigos convertidos para as opções "Básico" e "Upgrade"; sem
propriedade de finalização, a data de fim entrou no Prazo (36 cards; nenhum material tinha prazo
no sistema antigo); o diário estava vazio.

Testado em banco local com dados inventados (simulação não grava; cinco situações de etapa;
segunda execução não duplica). **Não testado com os dados reais.** Pré-requisitos: usuários
importados e propriedades do pipeline criadas.

### E.13 Acessos pontuais, Painéis da gestão e rolagem da página (código pronto em 17/11)

**Acessos (pedido do David em 17/11).** Cargo continua servindo só para as alçadas de aprovação.

| Área | Quem entra |
|---|---|
| Painéis | Só a gestão (`stage:manage`): Gestor de área (pipelines dele, pelo RLS), Gestor e Gestor Master. Membro comum não vê Painéis, nem o atalho no Início |
| Gestão de Vila | Gestor e Gestor Master (papel) ou quem tem a caixa "Gestão de Vila" marcada. A caixa dá acesso completo (ver e editar) |
| Novos alunos | Gestor e Gestor Master (papel) ou quem tem a caixa "Novos alunos" (nível atendimento). Psicólogas seguem entrando pelo cadastro no módulo; para o item aparecer no menu delas, marca-se a caixa |

- Caixas em Configurações → Usuários, coluna **Acessos**; só quem tem `user:manage` altera. O que o
  papel já dá aparece marcado e travado.
- O menu lateral mostra só o que a pessoa pode abrir.
- Migration `0046_user_access.sql`: tabela `user_grant`, função `has_access` e a leitura de
  `sala_state` passa a exigir o acesso (antes: qualquer interno). No servidor, o acesso pontual
  vira a permissão correspondente (`salas:manage`, `novos:access`) ao montar o ator.
- **Efeito ao publicar:** quem não é Gestor deixa de ver a Gestão de Vila e os Painéis até ter a
  caixa marcada (ou, nos Painéis, ser gestor do pipeline).

**Rolagem (pedido do David em 17/11).** No computador, o quadro (Kanban e Lista) não rola mais
dentro de uma caixa: a página rola, com uma barra de cada tipo. O cabeçalho do quadro fica preso no
topo e na esquerda, e o nome de cada etapa fica preso abaixo dele. O arrastar de cards continua
rolando a página sozinho perto das bordas. No celular nada mudou. A página de Configurações ficou
mais larga e o Cargo saiu da tabela de Usuários para a janela de edição (lápis).

### E.14 "Ver todos os cards" como permissão do papel (código pronto em 17/11)

Pedido do David: poder decidir, no papel (Configurações → Papéis), se o Membro interno vê todos os
cards do pipeline ou só os dele.

- Permissão nova `card:read_all`, "Ver todos os cards do pipeline", no grupo "Quadros e cards".
  **Marcada:** vê todos os cards dos pipelines a que tem acesso (como era). **Desmarcada:** vê só os
  cards em que é responsável ou solicitante. O pipeline, as etapas e as propriedades continuam
  visíveis.
- A regra fica no banco (`can_see_card`, migration `0047_card_read_all.sql`), então vale para o
  quadro, a Lista, Minhas demandas, comentários, checklists, tempo, histórico, tempo real e para as
  gravações do servidor (que consultam o mesmo RLS).
- A migration dá a permissão a todos os papéis existentes, menos o Externo: ninguém perde visão ao
  aplicar. A restrição começa quando a gestão desmarca a permissão de um papel.
- No cabeçalho do quadro, quem está restrito vê "· só os seus" ao lado da contagem.
- Papel novo criado na tela nasce sem a permissão (como as demais): marcar se for o caso.

### E.15 Importação dos quadros do Trello (roteiro pronto em 18/11)

Dois quadros exportados do Trello em JSON: DIAGRAMAÇÃO (119 cards ativos, 1.531 arquivados) e
PEDAGÓGICO (114 ativos, 77 arquivados). Decidido com o David em 18/11: trazer ativos **e**
arquivados; card ativo em lista arquivada vai para a primeira etapa; lista, etiquetas e membros do
Trello ficam no topo da descrição do card.

- Os JSON são convertidos (fora do repositório) num CSV único, `trello_cards.csv`, com uma linha
  por card. Os dados não entram no repositório.
- Roteiro em `infra/import/trello_{1_preparo,2_importar,3_limpeza}.sql`, no mesmo molde da
  importação anterior: tabela de passagem, função com simulação e gravação idempotente, limpeza.
- `import_trello(quadro, pipeline, e-mail, modo, gravar)`. Modo `'ordem'`: a N-ésima lista aberta do
  Trello vai para a N-ésima etapa do pipeline (Diagramação). Modo `'primeira'`: tudo na primeira
  etapa (Pedagógico → Backlog).
- Card arquivado no Trello entra arquivado no sistema, na etapa da lista dele. Vêm título,
  descrição, links anexados (todos do Google Drive/Docs) e checklists com o que já estava marcado.
  Comentários não vêm (não há nenhum nos arquivos). A data de criação é a do Trello.

**Executada em 18/11 pelo David:** Diagramação → Editora Diagramação por ordem (Backlog 82, Em
produção 6, Aguardando aprovação 15, Fechamento 9, Finalizado 7; 1.531 arquivados) e Pedagógico →
Backlog do Editora Pedagógico (114 ativos, 77 arquivados).

Testado em banco local com os dados reais (1.841 cards, menos de 1 segundo): contagens por etapa
conferem com os quadros, simulação não grava, segunda execução não duplica.

### E.3 Ordem sugerida

**Antes de tudo:** publicar no `main` o que já está pronto (blocos A, B e D), decidido em 12/11.
O visual novo mexe em todas as telas e deve partir de uma base já validada.

1. Visual novo no sistema todo (tokens e componentes) — maior, mexe em todas as telas.
2. Lista nova (resumo, filtros rápidos, ordenação, planilha), mantendo o que já existe.
3. Pipeline "Produção Pedagógica" (propriedades, contador de emendas) e o painel dele em Painéis.
4. "Minhas demandas" e tempo por tarefa (migration `time_entry`, cronômetro, bloco "Equipe agora", relatórios de tempo).

---

## F. Triagem das mensagens das famílias (planejado em 27/11/2026)

Agente que lê as mensagens das famílias, classifica e avisa quem precisa agir. Só lê: nunca
responde às famílias. Os avisos saem pelo Luix (número da equipe).

**Fontes**
- **Agenda Edu** (API oficial): webhook `message_sent_by_responsible` e varredura das conversas
  com `answered = false`. Prazo de resposta: o do canal (2 dias úteis; Ouvidoria, 5).
- **WhatsApp da Gestão de Vila** (número institucional, sem grupos): segunda instância da
  Evolution, só leitura. Respondida = a equipe mandou mensagem depois, pelo celular. Prazo:
  **4 horas úteis**. Só conversas individuais; começa do zero (sem histórico).

**Classificação** (modelo, prompt `PROMPT-CLASSIFICADOR` v3): assunto (multi), ação, gravidade,
risco de escalar, queixa formal, confiança, motivo para a direção. O modelo não decide o segmento.

**Prioridade** (regra fixa, sem modelo)
| Prioridade | Regra | Quem | Quando |
|---|---|---|---|
| P1 Grave | gravidade alta, risco alto ou queixa formal | coordenação do segmento **na hora**; direção **só no resumo das 7h30** | na hora / resumo |
| P2 Coordenação | **sem resposta** e: passou do prazo, risco médio ou exige escalonamento | coordenação do segmento | na hora + resumo diário |
| P3 Acompanhar | atenção, ou convivência, saúde e socioemocional | coordenação do segmento | resumo semanal (segunda) |

Horário útil: segunda a sexta, **7h às 17h**. Resumos às **7h30** dos dias úteis (diário para
coordenação e direção; semanal, na segunda, para a coordenação).

**Segmento** pela turma do aluno (telefone ou aluno → cadastro de responsáveis/ActiveSoft):
Little Kids, Kids e **Junior 1** → Infantil (coordenação da Vila 1, também o pipeline do Infantil);
Junior 2–5 → Fundamental 1; Junior 6–12 → Fundamental 2 e Médio.
Exceções: Ouvidoria também para a direção; Psicologia para a psicóloga do segmento; Financeiro e
Secretaria para a secretaria.

**Revisão humana**: só confiança baixa, ou "nenhuma" com sinal forte no texto; no máximo 10 por
dia. Reincidência, conflito entre alunos e doença não mandam para revisão.

**Janela**: o resumo olha 30 dias; o resto é histórico para calibrar.

**Fechamento**: cada P1/P2 avisado traz "1 - Abrir card na coordenação; 2 - Já resolvido;
3 - Classificação errada". As correções formam o conjunto-ouro.

**Separação entre os dois números** (pedido do David, 27/11): o Luix (instância "Eccoprime Zap")
e a leitura da Gestão de Vila (instância "Gestão Vila-2") rodam separados.
- Workers separados (`ecco-whatsapp` e o da triagem), cada um com os próprios segredos.
- Cada Worker usa a chave **da própria instância** na Evolution, não a chave geral: um não
  consegue ler nem enviar pelo número do outro. A chave geral fica só no `.env` do computador.
- Webhooks com endereços e senhas diferentes; o Luix ignora qualquer aviso de outra instância.
- Tabelas próprias da triagem; o Luix só vê o que as funções da triagem entregam (resumos),
  nunca as conversas.

**Dados**: texto completo guardado por 30 dias; depois só a classificação. Famílias avisadas na
política de privacidade.

## Resumo

| Bloco | Dias | Custo mensal novo |
|---|---|---|
| A. Quadro | ~11 | — |
| B. Mobile | ~12,5 | — |
| D. MCP | ~7,5 | Possível plano pago do Cloudflare (US$ 5) se o segundo Worker exigir |
| C. WhatsApp (agente) | ~13,5 | Twilio (número + mensagens) + uso do modelo de linguagem. Sem VPS |
| **Total** | **~44** | |

**Decidido (12/11/2026):** ordem A → B → D → C; WhatsApp com um único número dedicado,
atuando como agente; gateway próprio, com os dados no Supabase da Eccoprime.

**Pendente:** (1) provedor do VPS do gateway (o Supabase não hospeda o programa);
(2) quem recebe `report:read` de início.

## Andamento

> Atualizado em **13/11/2026**. Os blocos A, B e D, a seção E até a Lista nova e o tempo por
> tarefa já estão no `main` (PR #3). O que vem depois fica no ramo `claude/fase2-quadro` (prévia
> do Cloudflare) até o próximo envio ao `main`.

> **18/11:** a seção "Trazer propriedades de outro pipeline" (Opções do pipeline) foi retirada a pedido do David, que relatou propriedades sumindo depois de salvar outras opções do mesmo diálogo. A causa não foi reproduzida: no código a cópia só acrescenta e nada no "Salvar" apaga propriedade. Saíram a tela e a action `syncFieldsFromBoard`; `planFieldSync` continua no core, sem uso.

> **26/11:** gateway do WhatsApp mudou para o computador da escola. Versões da Evolution (2.3.7) e do
> túnel (2026.11.1) travadas no `docker-compose.yml`; porta local configurável (`EVOLUTION_LOCAL_PORT`).
> A falha de envio (HTTP 400 sem corpo) era a `EVOLUTION_API_KEY` gravada com um caractere só; o log
> do Worker agora diagnostica isso sem expor valores. No site: fundo branco, cards com profundidade
> e acentos limão; "Painéis" passa a se chamar **Relatórios**, com Fila de prioridade (RICE) e
> Planejamento de gastos como abas; atalhos do Início renomeados (Quadros de demandas, Relatórios).

> **26/11 (Luix):** um lançamento por vez (um pedido ou um aluno por resposta; o Worker barra o
> segundo). Pedido repetido comparado pelo sentido: texto livre escrito de outro jeito pede
> confirmação à pessoa em vez de abrir outro card (caso Demanda TI #4 e #5); `buscar_pedidos`
> traz o início da descrição. Migration `0060_whatsapp_same_request_text.sql` (testada em Postgres local).

> **26/11 (fotos e anexos):** o Luix confirma com a pessoa para qual pedido é a foto antes de anexar;
> `criar_pedido`/`reforcar_pedido` só anexam com `anexar_fotos = true` (migration `0061`, testada em
> Postgres local). No card, anexos ganham botões visíveis de Editar e Excluir; excluir uma foto guardada
> pelo sistema apaga também o arquivo, se nenhum outro anexo o usa.

> **27/11 (Reuniões):** pesquisa de satisfação depois da reunião (migration `0062`, testada em Postgres
> local). Em Opções do pipeline: etapa que dispara, etapa de espera, etapa de resposta, propriedade do
> telefone (e do nome) e quem confirma. Ao entrar na etapa, o Luix pede a confirmação do telefone; com o
> sim, o participante recebe um link único (`/pesquisa/<token>`, página pública) e o card vai para a
> espera; ao responder, as respostas viram comentário e o card vai para a etapa de resposta (CardService).
> Nos testes, o envio ao participante sai pelo número do Luix (Evolution); depois, pela API da Meta.
> Fica para depois: telefone puxado do ActiveSoft e sincronização com as agendas dos coordenadores.

> **27/11 (responsáveis):** cadastro de responsáveis dos alunos (até 3 por aluno, com telefone), migration
> `0063` (testada em Postgres local). O Luix busca os responsáveis ao registrar uma reunião
> (`buscar_responsaveis`); o pedido de confirmação à secretaria ganhou o texto novo, com o nome dela, o
> aluno e a turma; card sem telefone usa o do cadastro. Importação: junto com a de alunos do ano corrente
> (Gestão de Vila → Alunos → ActiveSoft), juntando `/lista_alunos/` (ids: principal, secundário,
> filiação 1 e 2, adicionais) com `/lista_responsaveis/` (celular, 5 máscaras, normalizado para +55).
> Ordem do relatório do ActiveSoft: filiação 1, filiação 2 e, só se forem outras pessoas, responsável
> financeiro (`responsavel_id`) e pedagógico (`responsavel_secundario_id`); até 4 (migration `0064`).
> Aparecem, discretos e com celular, na ficha do aluno da Gestão de Vila.

> **27/11 (triagem):** migration `0065` (testada em Postgres local) e Worker `ecco-triagem`
> (`apps/triagem`, só leitura da instância "Gestão Vila-2"; 5,6 KiB). Quem recebe fica em
> `triage_recipient` (infantil, fund1, fund2em, direcao). Agenda Edu entra depois como outra fonte.
> Modo de teste (`0066`, ligado por padrão): avisos e resumos saem marcados "[TESTE DA TRIAGEM]";
> desliga com `update triage_setting set test_mode = false`.
> Relatório sob pedido pelo Luix (`0067`, `relatorio_triagem`): quem recebe a triagem pede "os
> últimos 15 dias" (1 a 90); direção vê tudo, coordenação o seu segmento; sem texto das mensagens.
> Consulta avulsa fica no banco (SQL Editor); não há tela no site, por decisão do David.
> **01/12 (calibração):** 23 P2 em 72 conversas nos primeiros 15 dias. `0068`: P2 só sem resposta
> (passou de 4 h úteis, risco médio ou escalonamento); confiança baixa não avisa; respondida vai no
> máximo a P3. Áudios das famílias transcritos (Webhook Base64 ligado na Gestão Vila-2); prompt v3.1.
> **01/12 (madrugada):** avisos P2 saíram às 21h, 23h, 2h e 3h. `0069`: avisos P1/P2 só em horário
> útil (fora dele esperam as 7h do próximo dia útil, `whatsapp_outbox.not_before`) e pausa dos avisos
> na hora (`triage_setting.paused`, ligada ao aplicar); o resumo das 7h30 continua.

> **01/12 (cronômetro):** pausa automática no fim do expediente (`0070`, padrão 7h–17h, Recife,
> ajustável em `time_setting`): ligado antes das 17h para às 17h em ponto; religado depois das 17h só
> para às 23h59. Rotina pelo cron do site (`/api/time/auto-pause`, CRON_SECRET), a cada 5 minutos;
> `time_entry.auto_stopped` marca o que foi pausado pela rotina.
> Mini cronômetro flutuante em Minhas demandas (janela flutuante de documento, Chrome/Edge no
> computador): tempo, play/pausa e, depois da pausa automática, "continuar". Não exercitado em
> navegador antes do envio.

> **02/12 (fichas de matrícula):** Ficha 1 (Cadastro de Matrícula 2027) no sistema. Formulário como dado
> (`lib/enrollment/form1.ts`: seções, condições, PT/EN, nível família/criança); um link por família
> (`/matricula/<64 hex>`, 30 dias), salva sozinho, vários filhos com os dados da família compartilhados,
> CEP preenche o endereço, anexo em bucket privado, comprovante por e-mail. Equipe: Gestão de Vila →
> Matrículas (criar com dados da anamnese, ver respostas, renovar prazo, baixar JSON para o script do
> ActiveSoft). Migration `0072`. Pendente: texto oficial do termo do Requerimento; Ficha 2.

> **02/12 (WhatsApp oficial):** envio pela API da Meta (conta 1601213172009376, número 1161345477056367;
> token `META_WA_TOKEN` como segredo do ecco-sistema). Configurações → WhatsApp oficial: criar templates
> (enviados para aprovação), atualizar situação, escolher o template de cada envio (Ficha 1, Ficha 2,
> pesquisa) e de onde vem cada variável; o link único vai no botão. Matrículas ganhou "Enviar pelo
> WhatsApp"; a pesquisa pós-reunião sai pela Meta quando tiver template escolhido (senão, pelo Luix).
> Migration `0073` (templates, usos, registro de envios).

> **02/12 (Agenda Edu, fase 1):** credenciais como segredos do `ecco-triagem`; rotas atrás da senha do
> webhook: `/agendaedu/<senha>/diagnostico` (estrutura dos canais, conversas, mensagens e atendimentos,
> sem valores) e o recebimento de avisos (não cadastrado). **Decisão do David:** o Agenda Edu não tem
> aviso em tempo real nem aviso na hora à coordenação; a leitura é feita antes das 7h30 e entra só no
> resumo matinal. O WhatsApp da Gestão de Vila segue com os avisos em horário útil.

> **02/12 (triagem v3, regras do David):** níveis P0 (máxima), P1 (grave), P2 (ciência) e, à parte,
> "atrasada" (WhatsApp: 4 h úteis sem resposta; Agenda Edu: sem resposta desde o dia anterior). Na hora
> (horário útil): coordenação só P0; direção só mensagem nova na Ouvidoria. Resumo das 7h30: direção
> P0–P1, coordenação P0–P2 do segmento; semanal desligado. Agenda Edu lido pelo `ecco-triagem` em rodada
> própria (cron 2-59/5): Ouvidoria sempre; demais canais das 5h às 7h, em partes, só conversas sem
> resposta. Migration `0074` (testada em Postgres local).

> **01/12 (triagem, de hora em hora):** a Ouvidoria é lida uma vez por hora, só no horário comercial
> (dia útil, 7h57 às 16h57); a coordenação recebe P0 e P1 numa mensagem só, de hora em hora (7h55 às
> 16h55), e o que já foi no resumo das 7h30 não se repete. Caso P1 que vira P0 é avisado de novo.
> Migration `0075` (testada em Postgres local).

> **02/12 (Matrículas, edição pela equipe):** botão "Editar ficha" abre o formulário da família em modo
> equipe (`?equipe=1`, só para quem tem `salas:manage`); deixa editar também a ficha já enviada, salvando
> sozinho, sem repetir o envio nem o comprovante.

> **03/12 (Fichas):** Ficha 2 (Ficha do Estudante) no ar em `/matricula/<token>/estudante`, com a
> identificação pré-preenchida da Ficha 1; Matrículas com abas Ficha 1/Ficha 2. Termos oficiais do
> Requerimento e LGPD na Ficha 1. Histórico de edições (migration `0076`): quem (família pelo link ou
> usuário da equipe), quando e quais campos, sem os valores; mudanças seguidas em até 30 min viram uma
> linha. Pendente: texto oficial do termo de transporte e retirada (Ficha 2).

> **03/12 (Matrículas, arquitetura combinada com o David):** Matrículas saem de Gestão de Vila e viram o
> primeiro submenu de Novos alunos (acesso: quem acessa Novos alunos; por transição, também quem tem Gestão
> de Vila). Plano: (1) menu ✔; (2) Banco de Responsáveis em Gestão de Vila (pessoa + vínculo com aluno com
> vários tipos: pai, mãe, legal, financeiro, pedagógico; fora de Gestão de Vila só aparece como busca ao
> cadastrar, com trava contra duplicidade por CPF/celular e confirmação forte por nome parecido; entra do
> ActiveSoft e da Ficha 1); (3) Quadro de Matrículas, 1 card por aluno, etapas Fichas → Documentos
> (checklist de 11 documentos) → Pagamento → Anamnese agendada → Devolutiva → Concluído; ordem editável;
> (4) etapas NÃO lineares: o card pode avançar à mão e cada etapa tem situação própria (feita/pendente); a
> automação marca a tarefa como feita e só empurra o card para frente, nunca para trás; pendências de
> etapas puladas aparecem no card; (5) anamnese com irmãos opcional (só se mesmo horário/psicóloga);
> (6) travas depois. Ficha 2: termos oficiais de atualização (48 h úteis) e de retirada.

- **Banco de Responsáveis (03/12, migration 0077).** Tabelas `guardian` (pessoa: nome, CPF, celular, e-mail; pode não ter aluno), `student` (aluno do ActiveSoft ou da matrícula) e `guardian_student` (papéis por ligação, vários: pai, mãe, responsável legal, financeiro, pedagógico). Fontes: a sincronização do ActiveSoft (`guardian_sync_activesoft`, chamada depois de cada importação; casa pelo id do responsável no ActiveSoft, guardado em `student_guardian.guardian_key`) e a Ficha 1 enviada (mãe, pai e financeiro, com os papéis tirados da guarda e de "quem é o financeiro"). Nada é apagado: aluno que sai do ActiveSoft fica inativo. Tela em Gestão de Vila → Responsáveis (busca por nome, aluno, celular ou CPF; filtro por papel; edição; papéis por aluno; ligar a aluno; arquivar). Quem não tem Gestão de Vila usa o banco só pelo autocompletar (`GuardianPicker`, hoje em Novos alunos → Matrículas → Nova ficha), com celular mascarado. Trava de duplicidade: CPF ou celular repetido bloqueia (com "usar este cadastro"); nome parecido exige marcar "é outra pessoa".

- **Quadro de Matrículas (03/12, migration 0078).** Novos alunos → Quadro de Matrículas (a aba das fichas passou a se chamar "Fichas"). Um card por aluno (`enrollment_process`, criado por gatilho a cada filho novo de uma família). Colunas e tarefas em `lib/enrollment/process.ts`: Fichas (Ficha 1 e 2, marcadas pelo envio) → Documentos (11 itens, cada um feito ou "não se aplica") → Pagamento → Anamnese (agendada, realizada) → Devolutiva → Concluído. Mover à mão vai para qualquer coluna; a automação (envio de ficha, marcação de tarefa) só empurra para frente enquanto a etapa atual estiver completa. Tarefas pendentes de etapas anteriores aparecem no card em amarelo. O card abre as fichas no modo equipe. A 0078 também libera a leitura das fichas para quem tem Novos alunos. **Documentos no Google Drive (03/12):** botão de clipe em cada documento do card → `POST /api/matricula/documento` → pasta do aluno criada no primeiro envio dentro da pasta-raiz do drive compartilhado (`DRIVE_ENROLLMENT_FOLDER_ID`, padrão a pasta indicada pelo David); o arquivo entra com o nome do documento, do aluno e a data, a tarefa fica feita e o card pode avançar. Conta de serviço: a mesma do Luix, com o JSON inteiro no segredo `GOOGLE_DRIVE_SA_KEY` do `ecco-sistema` (posto com `wrangler versions secret put`). Não testado contra o Google real. Anexos das fichas passam a aceitar até 10 MB (`serverActions.bodySizeLimit`). Pendente: marcar a anamnese pelo agendamento.

- **Ficha de negociação e nova ordem do Quadro (03/12, migration 0079).** Etapas: Negociação → Documentos → Fichas → Contrato (emitido no ActiveSoft; aqui só acompanhamento) → Pagamento (1ª mensalidade) → Anamnese → Sondagem (prova; só do Fundamental em diante, na Educação Infantil fica "não se aplica" sozinha) → Devolutiva → Concluído. Card novo nasce em Negociação. `enrollment_negotiation`: a ficha (valores guardados como dados: 12x/13x/outro plano, 1ª parcela, % e período do desconto, forma e valor do pagamento, vencimento, Prime e valor, oficinas, autorizado por, observações), com versões (editar depois de enviada cria versão nova e cancela a anterior, sem apagar). Qualquer pessoa com acesso às matrículas cria e envia (decisão do David, por enquanto). "Enviar à família": link `/negociacao/<token>` por e-mail ao responsável financeiro (e para copiar no WhatsApp) e PDF timbrado na pasta do aluno no Drive (HTML convertido pelo próprio Google Docs, sem biblioteca de PDF no Worker). Aceite: uma caixa por termo (validade anual com convite da escola; comportamento; desempenho sem reensino; contrato com valor integral; os dois do meio com "o descumprimento poderá levar à revisão ou à suspensão do desconto, a critério da Direção"), nome e CPF do responsável financeiro (tem de bater com o da ficha); grava data, hora, CPF, IP e navegador; gera o PDF com o selo do aceite e manda o link da cópia por e-mail; a tarefa fica feita e o card anda. Alternativa: anexar a ficha assinada à mão na tarefa (vale como aceite). Ficha 1: mostra o resumo da negociação aceita com a caixa de ciência obrigatória; com negociação ainda não aceita, a Ficha 1 não pode ser enviada. Ano letivo: o corrente ou o seguinte (padrão: o seguinte a partir de agosto). Não testado contra o Google real.

- **Caminho da família no link** (sem migration nova; depende de 0078/0079): no link da matrícula a família vê as etapas 1. Negociação (link para o aceite) → 2. Documentos (envio de cada documento direto para a pasta do aluno no Drive, por `/api/matricula/familia-documento`; "não se aplica" para os documentos da escola anterior e a declaração do pastor) → 3. Fichas. As fichas abrem quando todos os documentos estão resolvidos ou quando a equipe clica em "Liberar fichas sem esperar os documentos" no card do Quadro (`tasks.fichas_liberadas`). Envio pela equipe e pela família usam o mesmo `storeEnrollmentDoc`.

- **Quadro de Matrículas virou pipeline em Quadros** (migration 0080): pipeline "Matrículas" por organização (`board.system_kind='matriculas'`), colunas ligadas às etapas por `stage.system_key` (não podem ser removidas; renomear pode). Cada `enrollment_process` tem um card comum (`card_id`), criado por gatilho; mover o card muda a etapa da matrícula e vice-versa; arquivar um arquiva o outro; o título acompanha o nome do aluno enquanto não for renomeado à mão. Dentro do card, o painel "Matrícula" (`components/enrollment/ProcessPanel.tsx`, via `EnrollmentSlot`) traz etapa, fichas, pasta do Drive, negociação, documentos e tarefas. O card não pode ser enviado a outro pipeline. "Quadro de Matrículas" em Novos alunos virou atalho para o pipeline. Membros iniciais: quem tem acesso a Novos alunos.

- **Nova matrícula e anamnese na matrícula** (migration 0081): em Novos alunos, "Fichas" virou **Matrículas**, com o botão **Nova matrícula** (responsável do Banco de Responsáveis, aluno, turma, ano letivo; irmão pode entrar no mesmo link da família; pode puxar uma anamnese já marcada). Cria família/aluno, o processo e o card, e abre o card. O "+ Novo card" do pipeline Matrículas abre o mesmo formulário (`creation_form = custom:matricula`), sem card vazio. A anamnese liga-se ao processo (`enrollment_process.appointment_id`): no card, "Agendar anamnese" (segmento pela turma: Infantil, Fundamental I, Fundamental II/Médio; dados da ficha) ou "Ligar a uma anamnese já marcada"; no link da família, etapa 4 "Anamnese", aberta depois da 1ª mensalidade paga ou quando a equipe libera (`tasks.anamnese_liberada`). Ligar marca "Anamnese agendada"; realizada na Central marca "Anamnese realizada"; cancelada desliga. O "Novo agendamento pela equipe" ganhou a escolha da matrícula (dados vêm da ficha) e o /agendar liga sozinho à matrícula aberta do mesmo celular/e-mail com nome de aluno parecido.

- **Revisão das matrículas (04/12, migration 0082):** CPF parcial na ficha de negociação (link e PDF) e versões substituídas sem conteúdo; aceite só vale se a versão ainda estava aberta. Todas as gravações de tarefas do card passam por `patchTasks` (process-auto.ts): relê, aplica e só grava se ninguém mexeu no meio (fim das gravações que se apagavam); desmarcar não perde os arquivos; o "não se aplica" da família faz o card andar e não desfaz decisão da equipe. Pasta do Drive sem duplicar em envios simultâneos. Nova matrícula liga a anamnese de verdade (marca "agendada") e recusa anamnese já ligada. Falta da família na anamnese desliga e reabre o agendamento. Ano letivo da Ficha 1 = o mesmo par da Nova matrícula. Família não cria mais filhos/cards pelo link (irmão entra pela Nova matrícula). Agendamento manual só liga matrícula com permissão de matrículas. E-mails com valores escapados; erros internos não chegam à família. Painel da matrícula só consulta nos cards do pipeline Matrículas. 0082: leitura de enrollment_family/child/edit_log filtrada pela organização. Código morto removido (toCard/pendingBehind, checkGuardian, fileUrl/folderUrl, addChild, fallbacks de migrations antigas).

- **Triagem da direção (04/12, migration 0083 + Worker ecco-triagem com prompt v3.2-wa):** novo eixo do classificador `risco_integridade` (nenhum, físico, sexual); P0 passa a ser só risco físico ou sexual (com confiança baixa, P1); o resto do antigo P0 vira P1. Resumo das 7h30 da direção: só P0 e P1 com mensagem da família desde o resumo anterior (dia anterior; segunda, sexta a domingo), cada item atrasada / sem resposta no prazo / respondida, sem repetir dias passados. Segunda: segunda mensagem à direção com as pendências P0/P1 sem resposta (30 dias). Todo item diz a origem (WhatsApp ou Agenda Edu e o canal), também no resumo e no aviso de hora em hora da coordenação (regras da coordenação iguais). Andressa e Gabriel entram na direção pela 0083 (se houver um usuário só com cada nome; a conferência no fim da migration mostra).

- **Segunda revisão das matrículas (04/12, sem migration):** Negociação marcada à mão no card ("não se aplica" ou feita) cancela/aceita a ficha em aberto (a família não fica presa esperando aceite). Anamnese cancelada ou com falta não é oferecida nem ligada, e uma ligação velha assim é trocada. Anamnese marcada à mão no card aparece no link da família e impede novo agendamento. A turma da negociação vale para o card enquanto a Ficha 1 não foi enviada. O link da família não vence enquanto houver matrícula em andamento (`family-link.ts`, usado pelo link, pelo envio de documento e pelo WhatsApp oficial). Textos do card e do link dizem que as fichas também esperam o aceite da negociação; comentários antigos de "Gestão de Vila" corrigidos. Guia de treinamento atualizado (prazo do link e quatro situações novas em Problemas comuns).

- **Agenda Edu sem data falsa (04/12, migration 0084 + prompt v3.3-wa):** o Agenda Edu não informa a data de cada mensagem; na primeira leitura de uma conversa, as últimas 30 eram gravadas com a hora da leitura e o resumo da direção juntou uma reclamação de 2025 com uma de ontem. Agora o classificador recebe a conversa do Agenda Edu na ordem real (número da mensagem), sem "quando", só as 15 últimas, com o canal; o prompt manda classificar só o pedido mais recente da família e usar o resto como contexto. A 0084 reclassifica o Agenda Edu dos últimos 3 dias (aplicar depois do deploy do Worker).
- **Decisões pendentes do David (04/12, cobrar):** (1) Empresa e Profissão/cargo dos responsáveis e do responsável financeiro na Ficha 1 (hoje opcionais) talvez passem a obrigatórios; (2) já resolvido: pergunta do português; falta "Não se aplica" nas três perguntas de escola anterior e a faixa compacta das etapas acima das fichas.
- **Ficha 2, Desenvolvimento e acompanhamento (04/12, texto do David):** texto de abertura (preparação para a anamnese e a sondagem); a pergunta passa a "Tem alguma necessidade específica?" com exemplos (dislexia, discalculia, TDAH, TEA, deficiência intelectual, deficiência visual ou auditiva, outra condição). Mesmo id do campo (respostas antigas ficam); versão 2027-v3.
- **Ficha 1, pergunta do português (04/12, decisão do David):** sai de "Termo e idioma" (agora "Termos") e vai para "Dados do estudante", logo depois de "Quais idiomas são falados em casa?"; só aparece se a família marcar English ou Outro. Texto novo: "O estudante fala e entende português?" (Sim, com facilidade / Entende, mas ainda fala pouco / Ainda não fala). Mesmo id; respostas antigas ficam. Versão 2027-v3.
- **Ficha 1 e link da família (04/12):** caixinha "Não se aplica" (campo `allowNA`, grava "Não se aplica") em "Quais escolas já frequentou…", "Qual o motivo da mudança?" e "Como foi a adaptação?". Com as fichas liberadas, as etapas da matrícula viram uma linha só acima da ficha (negociação, documentos x de y, fichas, anamnese) com "Ver etapas" para abrir tudo. Empresa/profissão obrigatórias: o David ainda vai decidir.
- **Negociação: termo de Pontualidade (04/12, opção 1 do David):** novo termo, entre Validade anual e Comportamento: o desconto vale só para a mensalidade paga até o vencimento; paga depois, perde o desconto daquela mensalidade e é cobrada pelo valor integral com os encargos do contrato. A ciência da Ficha 1 cita a pontualidade. Negociações já enviadas ou aceitas mantêm os termos que a família viu; rascunhos recebem o termo novo ao salvar.
- **Repescagem do resumo das 7h30 (04/12):** em 04/12 ninguém recebeu o resumo (nenhuma linha em `triage_digest`). O Worker ecco-triagem passa a tentar de novo a cada 5 minutos, em dia útil, das 7h35 às 11h59, se faltou alguém (o banco não repete o resumo de quem já recebeu); falha do `triage_digests` vai para o log.
- **Fase 1 (dez/2026)**: link da família com mapa de etapas (Negociação · Documentos · Ficha do Estudante · Saúde e Rotina · Contrato · Anamnese) e aviso de etapa concluída com botão para a próxima ficha. Pagamento deixou de ser coluna: vira o selo "1ª mensalidade pendente" no card (contrato feito, pagamento não); a anamnese abre quando "Contrato" é marcado. Selo "Atrasado" para card com mais de 3 dias úteis na mesma etapa. Migration 0085 tira a coluna Pagamento do pipeline Matrículas.
- **WhatsApp automático da família (Fase 1)**: fila `enrollment_message` (0085), rotina a cada 5 min em `/api/matricula/cron` (worker.ts). Regras em `lib/enrollment/family-plan.ts`: próximo link 30 min depois da etapa (7h–21h), lembrete de etapa parada 2 dias úteis (dias úteis 8h–18h, um por etapa), anamnese liberada ao marcar Contrato, confirmação e lembretes do agendamento (véspera 18h, dia 7h, 1h antes; remarcar/cancelar cancela os pendentes). Antes de enviar, confere se a família já seguiu. Liga/desliga em Configurações → WhatsApp oficial (começa desligado; ao ligar, só contam etapas daqui em diante). Novos usos de template: matricula_inicio, anamnese_liberada, devolutiva_liberada, agendamento_confirmado, agendamento_lembrete (os dois últimos sem botão). "Sincronizar" agora só atualiza a situação dos templates já registrados.
- **Arquivar, excluir e Envios do WhatsApp (Fase 1)**: em Novos alunos → Matrículas, aluno com card arquivado sai da lista (caixa "Ver arquivados" mostra só eles). Lixeira ao lado do aluno, só para o administrador (user:manage): apaga criança, processo, negociação, mensagens e card (se o card não puder ser apagado, fica arquivado); a família também, se não tiver outro filho. Drive e agendamento da Central ficam. Configurações → Envios do WhatsApp (só administrador): últimos 7 dias do número interno (outbox) e do oficial (wa_send_log + fila da família), filtros Triagem/Famílias/Com erro, e alerta quando o resumo das 7h30 não saiu num dia útil.
- **Variáveis de cada template**: em Configurações → WhatsApp oficial, cada template mostra "{{n}} vem de [campo]" e salva ao escolher todas (setTemplateVariables). Sem todas escolhidas, o envio é recusado com aviso claro em vez de ir errado para a Meta.

- **Fase 2: anamnese, sondagem e devolutiva (dez/2026, migration 0086)**: agendamento ganha tipo (`Appointment.kind`: ANAMNESE ou DEVOLUTIVA), `meetUrl` e `sondagemAt`; horários e regras de disponibilidade também têm tipo (Disponibilidade → Tipo). Na tela do agendamento, a psicóloga tem botões grandes que salvam no clique: Tipo (some na Educação Infantil), Situação (Confirmado, Realizado, Não compareceu) e, no Fundamental, depois da anamnese realizada, "Prova de sondagem feita". Na lista, botões rápidos Realizado/Faltou nos agendamentos passados. Efeitos no card: anamnese realizada → `anamnese_realizada`; sondagem → tarefa `sondagem` e a devolutiva abre no link da família (WhatsApp devolutiva_liberada); devolutiva agendada → `devolutiva_agendada` (`enrollment_process.devolutiva_appointment_id`); devolutiva realizada → `devolutiva` e o card vai para Concluído. Infantil: sondagem e devolutiva "não se aplica". A família agenda a devolutiva no link (horários de 30 min do tipo Devolutiva, de preferência da mesma psicóloga da anamnese); é online: o Google Agenda cria o Meet sozinho (`conferenceDataVersion=1`), o link fica no agendamento, no link da família, no e-mail e no WhatsApp de confirmação (que espera até 30 min pelo link). Título do evento no Google: "Anamnese – segmento" ou "Devolutiva (online) – segmento". Tipo na lista, filtro "Tipo", relatório "Por tipo" e coluna no CSV.
- **Triagem sem mensagem no fim de semana (07/12, migration 0087)**: chegou mensagem da triagem no fim de semana. O Worker só gera resumo e aviso de segunda a sexta, mas a fila do WhatsApp entregava com até 1 dia de atraso (mensagem de sexta que falhou saía no sábado). Agora `whatsapp_outbox_take` só entrega `kind like 'triagem%'` de segunda a sexta, 7h–18h (São Paulo); como a validade continua 1 dia, a de sexta que não saiu expira. A 0087 termina com a conferência das mensagens da triagem enviadas no fim de semana.
- **Causa real do resumo no domingo (07/12, Worker ecco-triagem)**: a conferência da 0087 mostrou o resumo GERADO no domingo 06/12 às 7h30. No Cloudflare, o dia da semana do cron começa em 1 = domingo, então `30 10 * * 1-5` rodava de domingo a quinta (e explica a sexta 04/12 sem resumo). Cron trocado para `30 10 * * MON-FRI` e o Worker confere de novo, pela data de Recife, que é dia útil antes de mandar o resumo.
- **PLANEJADO, não feito (07/12, pedido do David): etapa "Aguardando transferência definitiva"**. A transferência definitiva (histórico escolar, hoje `doc_historico`) só sai no fim de dezembro/janeiro, então não pode travar a etapa Documentos. Ideia: o documento continua opcional em Documentos; nova coluna no pipeline Matrículas, "Aguardando transferência definitiva", onde o card fica (em vez de ir para Concluído) enquanto o histórico não chegou; só para turmas a partir do Junior 2 (Junior 1 e Infantil: não se aplica). Em janeiro, duas cobranças automáticas por WhatsApp oficial (texto do David: "ainda não recebemos sua transferência definitiva; se já enviou por outro canal, desconsidere; se não, atualize pelo link abaixo"), com novo uso de template. Recebido o documento (família pelo link ou equipe no card), o card segue para Concluído. Decisões pendentes: posição da coluna, datas das cobranças, se "não se aplica" continua valendo para Junior 2+. Decisões de 07/12 (ainda planejamento): Declaração de quitação e Declaração de vínculo passam a OBRIGATÓRIAS (sem "não se aplica" da família); "não se aplica" fica só na Declaração de Pastor e Missionário; na Transferência / histórico escolar o botão vira algo como "Ainda não tenho (envio depois)", que leva à coluna e às cobranças de janeiro. Prazo informado pelo David: em geral, 3 meses para pegar a transferência numa escola e entregar na outra (a definir a partir de quando conta e se as cobranças seguem esse prazo). Termo (07/12): o botão vira "Ainda não está disponível"; ao clicar, a família aceita um termo de ciência: tem até 60 dias após o fim do ano letivo do aluno (na escola anterior) para entregar a transferência definitiva; o aceite fica registrado (quem, quando). Proposta: a equipe configura a data de fim do ano letivo uma vez por ano, o prazo (fim + 60 dias) aparece no termo e as cobranças saem antes do prazo e no dia. A confirmar: o que fazer com aluno sem escola anterior (ex.: primeira escola no Infantil) diante de quitação/vínculo obrigatórios.
- **PLANEJADO, não feito (07/12, pedido do David): atalho do card para a ficha**. No card da matrícula, seção Fichas (Ficha 1 / Ficha 2, com o "enviada"), um botão "Abrir ficha" que leva a Novos alunos → Matrículas já aberto na família e na ficha daquele aluno (precisa de link direto na página de Matrículas, ex.: `?familia=<id>&aluno=<id>&ficha=1|2`, porque hoje a família é escolhida só na tela).
- **Transferência definitiva: decisões do David (07/12, ainda planejamento)**:
  - Coluna "Aguardando transferência definitiva" logo antes de Concluído; card vai sozinho para Concluído quando o documento chega (família pelo link ou equipe no card).
  - Só do Junior 2 em diante. Junior 1 e Infantil: não se aplica.
  - Quitação e vínculo: obrigatórios do Junior 2 em diante (sem "não se aplica" da família); a equipe pode dispensar no card. Pode ser o mesmo documento para os dois, se a quitação indicar a turma: explicar num botão de informação (i) no formulário. "Não se aplica" da família fica só na Declaração de Pastor e Missionário.
  - Botão da transferência: "Ainda não foi emitido pela escola anterior" (o David também aprovou "Ainda não está disponível"; confirmar um). Ao clicar: aviso "Sem problema. Esse documento costuma sair no fim de dezembro ou em janeiro. Não se esqueça de cobrar da escola anterior. Esse documento é indispensável para o andamento escolar do(a) estudante." + termo de ciência aceito e registrado: "Declaro ciência de que a transferência definitiva (histórico escolar) ainda não foi emitida pela escola anterior e de que tenho até 15/02 para entregá-la. Vou enviá-la por este mesmo link." (prazo configurável por ano).
  - Cobranças automáticas (WhatsApp oficial, novo uso `transferencia_pendente`): 20/01 e 11/02 (configuráveis por ano), só se o documento ainda não chegou.
  - Matrícula de fevereiro em diante: o documento vai junto com os outros (sem o botão). A confirmar a janela do botão (proposta: agosto a janeiro).
- **Fichas no card (07/12)**: os botões "Ficha 1" / "Ficha 2" do card abrem hoje a ficha da família em modo equipe, editável (`/matricula/<token>?equipe=1`). O David acha perigoso: trocar por uma visualização só leitura (a mesma de Novos alunos → Matrículas, já na família/aluno), deixando a edição só pelo "Editar ficha" de lá.
- **Transferência definitiva: FEITO (07/12, F3.2, migration 0088)**:
  - `doc_historico` virou "Transferência definitiva (histórico escolar)". Quitação, vínculo e transferência têm `junior2`: com turma abaixo do Junior 2 (ou Infantil) ficam "não se aplica" sozinhos; do Junior 2 em diante (ou sem turma) são obrigatórios, sem "não se aplica" da família (a equipe pode marcar no card). Botão (i) em quitação e vínculo explica que a mesma declaração serve para os dois se disser a turma.
  - Botão "Ainda não foi emitido pela escola anterior" (sempre disponível, decisão do David: sem janela de meses): aviso + termo + "Li e concordo" → `tasks.transferencia_prazo` (feito, data, "família (ciência...)"). O documento conta como resolvido para liberar as fichas; a família continua podendo enviar pelo link.
  - Prazo: 15/02 do ano letivo da Ficha 1 (`cadastro_matricula.ano_letivo`); se o aceite for depois disso, aceite + 60 dias. Cobranças (uso `transferencia_pendente`, variáveis responsável, aluno, prazo): 26 e 4 dias antes do prazo (20/01 e 11/02), 9h, só se o documento ainda não chegou.
  - Coluna nova `transferencia` antes de Concluído (tarefa automática que espelha o documento). Card do Junior 2+ sem o documento para nela; chegando (família ou equipe), vai sozinho para Concluído.
  - 0088: cria a coluna nos pipelines Matrículas existentes, atualiza `enrollment_board()` e aceita o uso `transferencia_pendente`. Aplicar ANTES de publicar.

- **Psicólogas internas (07/12, migration 0089)**: e-mail fora do domínio deixava as psicólogas "externas" e o acesso a Novos alunos (dados das famílias) é recusado a externos. A 0089 marca como internas as usuárias cujo e-mail é de psicóloga ativa na Central de Agendamentos; o acesso a Novos alunos é marcado depois, em Usuários. Papéis de gestão continuam só para o domínio (checagem por domínio). Psicóloga nova que ainda não entrou no sistema: rodar a 0089 de novo depois do primeiro login.

- **Prime obrigatório na Ficha 1 (07/12)**: regra da escola: Junior 1 a 4, terça; Junior 5 a 8, quinta (Prime 1); Junior 9 a 12, segunda e quarta (Prime 2). Infantil: sem dia obrigatório. Na ficha, "Participa do Prime?" fica "Sim" travado e os dias da turma marcados e travados; a família pode marcar mais dias. `primeFixedDays`/`applyPrimeRule` (form1.ts); `Field.fixed` trava as opções na tela; `derive` aplica a regra nas respostas (Fichas 1 e 2) e `saveChild` grava na Ficha 1.

- **Ajustes do processo de matrícula (09/12, OpenSpec `ajustes-processo-matricula`, migration 0090)**:
  - Arquivar a matrícula (card ou tela) cancela na hora as mensagens de WhatsApp pendentes (gatilho em `enrollment_process.archived_at`) e, no cron de 5 min, a anamnese/devolutiva futuras confirmadas, sem e-mail à família (`cancelAppointment({notify:false})`). O aviso de arquivar no card diz isso.
  - Retenção (LGPD): arquivadas há mais de 12 meses e nunca concluídas são apagadas às 3h (Recife): criança, processo, negociação, mensagens, card, família sem outro filho, documentos do bucket; pasta do Drive para a lixeira (`purgeChild` em purge.ts, `trashFile`). Termo LGPD da Ficha 1 informa o prazo.
  - Ficha 1: `aluno_cor_raca` (Censo Escolar, com "Não declarada"). Ficha 2, conforme parecer do advogado (07/12): ajuda sem "atenção especial", "Qual?" opcional; sem consentimento separado (o termo LGPD da Ficha 1 cobre). Cor/raça vem "Não declarada" por padrão.
  - Card: aviso de idade × turma (Junior N pede N+5 anos em 31/03; `ageVsTurma`, com testes em apps/web) e tarefa `contrato_assinado` sem trava.
  - Lançamento no ActiveSoft (vídeo de 07/12 transcrito): change separada, a planejar.

- **Lançamento no ActiveSoft (09/12, OpenSpec `lancamento-activesoft`; código pronto, não publicado)**:
  - `toActiveSoft` (lib/enrollment/activesoft.ts, com testes): pacote do aluno no formato das telas do ActiveSoft. Aluno sem e-mail (quebra o Agenda Edu); datas dd/mm/aaaa; Filiação 1 = pai, 2 = mãe; responsável financeiro; plano negociado (Prime + 12x/13x) só como referência; modelo de contrato pela % (até 30%, o principal; acima de 30%, só o de descontos especiais, decisão do David em 09/12); desconto "Migração / não condicionado" com o período da negociação (vazio = ano inteiro); vencimento; "não aglutinar"; documentos (feito → Entregue, n/a → Dispensado, pendente → Aguardando; transferência definitiva pendente = Aguardando). Pendências: falta responsável financeiro, e-mail ou nascimento dele.
  - Rotas `GET /api/matricula/activesoft/alunos` (alunos na etapa Contrato) e `GET /api/matricula/activesoft?aluno=<id>`: só com login e acesso às matrículas; sem login, 401 em JSON (o middleware não redireciona essas rotas).
  - Card, etapa Contrato: caixa "Conferência para o contrato" (`ContractCheck`): documentos com link, pendências com atalho para "Editar ficha", modelo de contrato indicado pelo sistema e o plano negociado (a escolha do plano no ActiveSoft é da secretaria; correção do David em 09/12).
  - Extensão do Chrome em `extensions/activesoft/` (fora do workspace pnpm; ver README): preenche Novo aluno, Novo responsável e os passos da Nova matrícula; nunca salva. Mapeamento do ActiveSoft: a busca de filiação é pelo nome e mostra o CPF mascarado (`060.XXX.XXX-33`), então a extensão confere 3 primeiros e 2 últimos dígitos; listas são react-select; o CEP completa rua, bairro, cidade e um complemento "de X a Y" (a extensão troca pelo da ficha); "Não aglutinar" e o dia do vencimento ficam em Simulação da cobrança → Operações (Alterar vencimento, Alterar aglutinação).
  - Contrato no ActiveSoft: Turmas → Relatórios → Contratos ("Ver contrato(s)"). "Gerar contrato" usa o modelo principal da turma, sem escolha. O de descontos especiais é o modelo "CONTRATO EDUCACIONAL ECCOPRIME 2027 (DESC. ESPECIAIS)" em "Gerar contrato avulso/aditivo"; a extensão abre essa janela e escolhe o modelo, sem gerar (gerar manda o PDF por e-mail para as assinaturas).
  - Testado no ActiveSoft real sem salvar (aluno inativo de teste e cadastros fictícios cancelados). Falta: instalar no Chrome da secretaria, testar as rotas e o card no preview com login, conferir numa matrícula real.
- **Decisões no início da matrícula (09/12, OpenSpec `decisoes-no-inicio-matricula`; código pronto, não publicado)**:
  - Validado pela gravação oficial de 09/12 (sem áudio): a secretaria perguntou o Prime no WhatsApp no meio do lançamento. Agora tudo vem decidido do sistema.
  - Negociação: dias de Prime (os da turma travados, extras marcáveis; Prime N = nº de dias), "Aluno especial (sem Prime)" só no Fundamental, e "Plano escolhido pela família" 12x (plano normal) ou 13x ("c/ Rematr Antec") quando houver os dois valores. Regra dos dias em `lib/enrollment/prime.ts`.
  - Ficha 1: com negociação aceita, o sistema grava `prime_negociado` nas respostas (`prime-sync.ts`, chamado nos três aceites e quando uma versão nova cancela a aceita) e os dias ficam travados com "para mudar os dias, fale com a escola" (`Field.locked`).
  - Catálogo dos planos: importação anual do `.planopagamento` do ActiveSoft em Configurações → Integrações (só `novos:manage`), com o 1º dia letivo do ano (data da primeira presença no passo 2). Parser e `resolverPlano` puros em `planos.ts`, com o arquivo de 2027 como fixture. Migration `0091` (tabelas `activesoft_payment_plan` e `activesoft_year`, colunas `decisoes*` no processo, RPC `activesoft_plans_replace`).
  - Card, etapa Contrato: caixa "Decisões para o ActiveSoft" sugere turma, plano exato e contrato; a secretaria corrige e clica em "Confirmar decisões" (grava quem e quando). Mudança depois (Prime, 12x/13x, desconto, turma, nova versão) pede nova confirmação; só leitura depois de "Contrato emitido".
  - Pacote v2: `turma`, `situacao` ("Cursando (Ativo)"), `primeiraPresenca`, `plano.nome` e `decisoes.ok`. Extensão 0.2: com `decisoes.ok`, segue sozinha clicando em "Próximo" e salvando as janelas de desconto, vencimento e aglutinação depois de conferir; para antes de "Confirmar" e de "Gerar contrato". Também preenche a janela "Cadastro de Responsável" do Novo aluno.
  - Nomes suspeitos nos planos de 2027 (avisar a gestão): "Prime 3 - 207" (ano errado no nome) e parcelas de 2026 nos planos "Prime 0 (Alunos Esp)".
  - Falta: aplicar a migration 0091, verificar no preview (importação, negociação, Ficha 1, card) e testar o modo contínuo no ActiveSoft real (ele clica em "Próximo" e salva janelas do assistente; precisa de autorização).

#### Cenários de planejamento da Gestão de Vila (10/12)

- O "Simulado" da gestão (Gestor, Gestor de área, Gestor Master) passa a ser um **cenário salvo** (`sala_scenario`, migration 0092): cópia das salas e da equipe de hoje com os alunos de um ano letivo. Fica gravado e é o mesmo para toda a gestão. O Real nunca é tocado. Quem não é da gestão continua com o rascunho local de antes.
- Pode haver mais de um cenário por ano (ex.: otimista e pessimista), até 8 no total. "Resetar" recopia do Real.
- Dentro do cenário, o botão ActiveSoft pergunta o que atualizar: **só os alunos** (ninguém muda de sala, nenhuma sala é criada) ou **alunos e salas** (volta a ser igual ao ActiveSoft).
- No modo só alunos, aluno de turma que não existe no cenário vira pendência: a pessoa escolhe a sala aluno por aluno, deixa sem sala para depois ou **traz a sala** (ela vem só com esses alunos; quem já foi remanejado fica onde está). Troca de turma feita no ActiveSoft também vira pendência, com padrão "manter".
- O painel de Salas mostra o **Resumo do planejamento**: turmas e equipe por função contra o Real, quem ficou sem sala e quem sai do quadro.
- Ainda não existe "transformar o cenário no Real" na virada do ano: fica para quando o planejamento for fechado.

#### Matrículas importadas: fluxo manual (14/12)

- Família com `data.mensagens = "so_lembretes"` (as 10 das fichas antigas e as do DataCrazy): o sistema não manda link de etapa, link da anamnese nem lembrete de parada. A equipe agenda à mão; saem só a confirmação e os lembretes do agendamento. `"so_anamnese"` (anterior) ainda vale: libera também o link da anamnese.
- Pendente (etapa 2): editar os dados básicos e não sensíveis da matrícula (telefone e e-mail da família, nome do aluno, nomes dos pais, talvez outros) direto no card, sem abrir a ficha na visão da equipe — hoje ela para no aceite dos termos.


### Busca ativa da psicologia (14/12)

- Menu **Psicologia** (`/psicologia`), visível só com o acesso pontual "Psicologia" (Usuários → Acessos) ou a permissão `psicologia:access` no papel. A migration 0094 já dá o acesso às psicólogas ativas da Central de Agendamentos.
- A psicóloga ou a coordenação escolhe o aluno (alunos ativos da Gestão de Vila) e inicia a busca. Meta: 5 contatos em que conseguiu falar, idealmente em 5 dias úteis seguidos. Tentativa sem sucesso fica registrada, mas não conta. Fecha sozinha no 5º contato, ou antes com motivo.
- Aviso "N dias úteis sem contato" no card. Sem aviso por WhatsApp por enquanto.
- Tabelas `psy_busca` e `psy_busca_contato` sem leitura pela sessão (só pelo servidor, que confere o acesso).
- Pendente: alerta de faltas pela catraca (depende de saber a marca/sistema da catraca e se ela alimenta o ActiveSoft).


### Busca Ativa por faltas pela catraca (15/12)

- O ActiveSoft expõe as marcações da catraca em `GET /listar_frequencia_aluno/?aluno_id=` (campos `data_marcacao`, `hora_marcacao` em minutos, `tipo_marcacao` E/S, `comentario` "registro pela catraca"). Mesma permissão do `acesso/alunos`.
- O cron do Worker (a cada 5 min) chama `/api/salas/presenca/cron`, que consulta 25 alunos ativos por vez (cada aluno revisto a cada ~3 h) e guarda em `presenca_aluno` (migration 0095) só os dias com marcação, últimos 60 dias.
- Dia letivo da turma = dia útil, antes de hoje, em que ≥30% da turma (mín. 2) passou na catraca. Falta = dia letivo sem marcação do aluno. Níveis: 3 atenção, 5 alerta, 7 crítico. Tela: Gestão de Vila → Busca Ativa.


### MCP: alocação da equipe nas vilas (15/12)

- Nova ferramenta `alocacao_vilas` (migration 0097, função `report_vila_allocation`): por turma, as pessoas alocadas (função, horário, dias, horas semanais) e as horas por função; por pessoa, as turmas e a `parcela` (fração das horas semanais da pessoa em cada turma), para o rateio da DRE gerencial; e quem está sem alocação. Sem salário e sem dado de aluno. Exige `salas:manage` ou `user:manage`.
- O Worker `ecco-mcp` precisa ser republicado (`npx wrangler deploy` em `apps/mcp`) para a ferramenta aparecer.


### Contrato só libera a anamnese com assinatura e pagamento (17/12)

- Etapa Contrato: "Contrato assinado" e "1ª mensalidade paga" passam a segurar o card (antes `nonBlocking`). O card vai para Anamnese, e a família pode agendar pelo link, só com as três marcações ("não se aplica" conta como resolvido). A liberação da equipe antes do pagamento (`anamnese_liberada`) continua valendo.
- `contractCleared`/`contractClearedAt` (process.ts) usados em `familyMayBook`, no passo da família, na mensagem "Anamnese liberada" (sai na última das três marcações) e na jornada do link.
- A sugestão do modelo de WhatsApp "Anamnese liberada" mudou o texto; o modelo aprovado na Meta continua com o texto antigo até ser trocado lá.

### Banco

| Migration | O que faz | Situação |
|---|---|---|
| `0035_board_realtime_and_completion.sql` | Publica `card` e `stage` no Realtime; cria `card.completed_at` (gatilho) | ✅ Aplicada em 12/11 |
| `0036_report_overview.sql` | Função `report_pipeline_overview` (Painel e, depois, MCP) | ✅ Aplicada em 12/11 |
| `0037_push_subscription.sql` | Tabela `push_subscription` (uma linha por aparelho; RLS: cada um lê só as suas; escrita só pelo servidor) | ✅ Aplicada (conferida em 13/11). O push segue desligado até as chaves VAPID entrarem no Cloudflare |
| `0038_lock_definer_functions.sql` | Restringe `conversation_list` e `sala_state_set` (security definer) à chave de serviço | ✅ Aplicada em 12/11. Antes: executáveis por `anon` e `authenticated` (confirmado por consulta); depois: só `service_role` (confirmado) |
| `0039_mcp_reports.sql` | Permissão `report:read`; tabelas `api_token` e `api_token_call`; funções `report_*`; `mcp_call` | ✅ Aplicada em 12/11 |
| `0040_transfer_card.sql` | Função `transfer_card`: envia um card para outro pipeline numa transação | ✅ Aplicada em 12/11 |
| `0041_time_tracking.sql` | Opções `board.my_tasks` e `board.time_tracking`; tabela `time_entry` (um período aberto por pessoa); permissão `time:read`; funções `time_start` / `time_stop` | ✅ Aplicada em 13/11 (cronômetro funcionando) |
| `0042_rework_and_panels.sql` | `stage.counts_rework` (etapa de emenda), `card.rework_count` com gatilho que soma a cada entrada nela, `board.own_panel` (painel próprio) | ✅ Aplicada em 16/11 (testada na prévia) |
| `0043_area_time_read.sql` | Concede `time:read` ao papel Gestor de área (vê o tempo só nos pipelines dele) | ✅ Aplicada em 16/11 |
| `0044_user_phone.sql` | Tabela `user_phone`: telefone (E.164) por usuário, único, base do agente do WhatsApp | ✅ Aplicada em 16/11 |
| `0045_checklist_templates.sql` | Tabela `checklist_template`: modelos de checklist por pipeline | ✅ Aplicada em 17/11 |
| `0046_user_access.sql` | Acessos pontuais (`user_grant`, `has_access`) e leitura da Vila restrita a quem tem acesso | ✅ Aplicada em 17/11 |
| `0047_card_read_all.sql` | Permissão `card:read_all` nos papéis existentes e `can_see_card` passa a conferi-la | **A aplicar** |
| `0048_mcp_reports_v2.sql` | MCP: `report_time` (horas), `atividades` paginada com lotes agrupados e hora local, detalhe do card com emendas e tempo, alcance respeitando `card:read_all`. Só troca funções | **A aplicar** (depois, republicar o Worker `ecco-mcp`) |
| `0049_whatsapp_base.sql` | Tabela `whatsapp_message` (90 dias, sem leitura pelo navegador) e funções `whatsapp_inbound`/`whatsapp_outbound` (só chave de servidor) | ✅ Aplicada em 18/11 |
| `0050_whatsapp_agent.sql` | `board.whatsapp_enabled`/`whatsapp_instructions` e a função `whatsapp_agent` (porta única do agente, só chave de servidor, age como a pessoa) | ✅ Aplicada em 18/11 |
| `0051_whatsapp_audio.sql` | Função `whatsapp_set_transcript` (guarda o texto do áudio transcrito; só chave de servidor) | ✅ Aplicada em 18/11 |
| `0052_whatsapp_flow.sql` | `board.release_required` e `whatsapp_reminder_days`; fila `whatsapp_outbox` com gatilho em `activity`; funções de fila e de lembrete; `whatsapp_inbound` e `whatsapp_agent` atualizadas | **A aplicar** |
| `0053_whatsapp_reinforce.sql` | `whatsapp_agent`: o reforço de pedido entra no fim da descrição e num comentário com o nome de quem reforçou (solicitante original mantido) | **A aplicar** |
| `0054_whatsapp_same_request.sql` | `whatsapp_agent`: `reforcar_pedido` exige os campos obrigatórios e só aceita se forem iguais aos do card; com mais de um card aberto igual, devolve a lista e exige a escolha da pessoa | **A aplicar** |
| `0055_whatsapp_images.sql` | `whatsapp_message.kind` aceita 'image'; tabela `whatsapp_media`; `whatsapp_media_add` e `whatsapp_attach_media`; `whatsapp_agent` anexa fotos pendentes ao abrir/reforçar e ganha `anexar_imagens` | **A aplicar** |
| `0056_drive_archive.sql` | `board.drive_archive`; tabelas `drive_folder` e `card_drive`; fila `whatsapp_drive_take` e confirmações (`_folder`, `_card`, `_image`) para gravar evidências no Google Drive | **A aplicar** |
| `0057_whatsapp_routine.sql` | Função `whatsapp_routine` (Luix na rotina da Gestão de Vila: buscar aluno e registrar falta, atraso, +time e observação; só chave de servidor, exige `has_access('salas')`) | **A aplicar** |
| `0058_whatsapp_routine_search.sql` | `buscar_aluno` tolerante: ignora espaços e acentos, aceita nome mal transcrito, entende siglas de turma (K, LK, J); a turma ordena em vez de excluir | **A aplicar** |
| `0059_whatsapp_routine_by_name.sql` | `registrar_rotina` aceita o nome completo confirmado e a turma no lugar do id (o histórico da conversa não guarda o id) | **A aplicar** |

### Bloco A — Quadro (código completo)

| Item | O que ficou | Situação |
|---|---|---|
| A1 tempo real | Cards e etapas em canais Realtime separados; mudança em card conhecido é aplicada direto na tela. Plano B: se o canal falhar, recarrega a cada 20 s | ✅ Confirmado na prévia (duas janelas, ~1 s) |
| A2 busca e "Meus cards" · A5 face do card · A6 etapas · A7 visão lembrada · A10 · A11 | Como descrito na tabela da seção A | Na prévia; falta conferência item a item |
| Histórico enriquecido | `card_created`, `card_moved` com origem e tempo na etapa, `completed_at` | Na prévia; será validado pelos relatórios (bloco D) |
| A3 card com link | `?card=<id>` na URL; painel lateral largo (tela cheia no celular) com o mesmo `CardContent` da página `/card/[id]`; o modal antigo (`CardDetail`) saiu | Na prévia |
| A4 ordem na coluna | `@dnd-kit/sortable`; posição calculada por `placeInColumn` (`core/ranking.ts`) no navegador e no servidor; cards antigos empatados em 1000 são renumerados na primeira reordenação; card novo entra no fim | ✅ Arrastar grava (confirmado após F5) e chega às outras janelas |
| A8 "+ Adicionar card" | Pé de cada coluna, só no formulário `simple`; nasce na 1ª etapa e vai à coluna pelo `CardService.move` | Na prévia |
| A9 atualização local | As actions de card do dia a dia não chamam mais `revalidatePath`; a tela muda na hora (`lib/board/localState.ts`); `router.refresh()` só em erro, card novo cujo solicitante a tela não conhece, etapas e dados velhos; a Lista abre com 1 ida ao servidor em vez de 4 | Na prévia |

### Bloco B — Mobile (PWA)

| Item | O que ficou | Situação |
|---|---|---|
| Instalação e navegação | Manifesto e ícones; barra inferior (Início, Quadros, Conversas, Avisos + **Menu**); tela `/avisos`; convite de instalação com passo a passo do iPhone | Na prévia; falta testar no celular |
| Quadro e card no celular | Uma etapa por vez (abas + deslizar), sem arrastar e sem Lista; "Mover para" no topo do card (também no computador); comentários por último com campo fixo no rodapé | Na prévia; falta testar no celular |
| Conversas no celular | Lista → conversa, uma tela por vez; `/canais?conversa=<id>`; botão voltar | Na prévia; **não foi exercitado em navegador antes do envio**: testar com atenção |
| Painel (`/painel`) | Por pipeline: em aberto, atrasados, parados (+7 dias na etapa), concluídos e criados em 7 dias, "meus" e contagem por etapa. Atalho no menu lateral e no Início | Na prévia (0036 aplicada); falta conferir os números com os quadros |
| Push | Menção, card atribuído e mensagem direta (grupos não). Web Push sem biblioteca (`core/webpush.ts`), envio em `lib/push/send.ts`, service worker `public/sw.js` (só push, sem cache), botão de ativar por aparelho em `/avisos` | Código pronto; criptografia e migration testadas localmente; **entrega real não testada**. Falta: aplicar a 0037 e cadastrar `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` como segredos no Cloudflare (`node infra/gen-vapid.mjs`). Sem as chaves, o botão não aparece e nada é enviado |
| Passada de acessibilidade | Janelas modais com foco preso, Esc e retorno do foco, num lugar só (`components/shell/DialogA11y.tsx`); cinza-claro de texto trocado por tom que passa no contraste AA; letras de 10–11 px subiram para 12 px (ficam em 10 px só as iniciais dos avatares); campos com 16 px no celular; "reduzir movimento" respeitado; foco visível no teclado; botões que só apareciam no *hover* ficam visíveis no toque | Código pronto; teclado testado em navegador. **Não cobre** Gestão de Vila e Novos alunos (fora do escopo, B.2). Alvos de 44 px aplicados nas telas do celular (barra, quadro, card, conversas, avisos), não em todo botão do computador |

**Bloco B: código completo.** Falta a validação no celular e ativar o push (0037 + chaves).

### Bloco D — MCP (código completo)

| Item | O que ficou | Situação |
|---|---|---|
| Funções `report_*` | As 7 ferramentas de D.2, em SQL. O alcance é decidido num lugar só (`report_scope_cards`: `can_see_board` / `can_see_card`). Tempo por etapa de movimentações antigas é reconstruído pela sequência de `card_moved` | Testadas em Postgres local com o esquema real (38 migrations) e dados de exemplo: números, alcance por pessoa e bloqueios conferidos. **Falta aplicar a 0039 e conferir com dados reais** |
| Tokens | Configurações → Integrações: gerar (mostrado uma vez; no banco só o hash sha-256), listar, revogar; validade opcional; até 5 ativos por pessoa | Código pronto; não exercitado em navegador |
| Worker `ecco-mcp` (`apps/mcp`) | Streamable HTTP sem estado e sem biblioteca (4 KiB comprimido); `Authorization: Bearer` ou `/mcp/<token>`; 11 testes | Empacota (`wrangler deploy --dry-run`); **falta publicar** e testar com um assistente de verdade |
| Auditoria e limite | Cada chamada vai para `api_token_call`; 60 chamadas por minuto por token | Testado localmente |

**Como o MCP sabe quem pergunta (resolve a dúvida de D.3):** o Worker não tem chave secreta. Ele
manda o *hash* do token para `mcp_call`, que valida, assume a identidade do dono **só naquela
transação** (`request.jwt.claims`), confere `report:read` e executa. As funções `report_*` filtram
explicitamente pelo alcance, então não dependem do RLS (que a função dona ignora). Elas não são
executáveis por `anon`/`authenticated` direto; só `mcp_call` é.

Diferenças em relação a D.2/D.3: `produtividade_usuario` sem filtro devolve todas as pessoas para
quem tem `user:manage` e só a própria para os demais; `atividades` filtrada por outra pessoa também
exige `user:manage`. Descrição do card vai sem formatação e limitada a 2.000 caracteres.

Depois de D: **C (WhatsApp agente)**, sem nada iniciado. As ferramentas de escrita de C reusam `mcp_call`
como modelo, mas passando pelo servidor (`CardService.move`), não por SQL.

### Decisões e ajustes tomados durante a execução

- **Barra inferior com 5 itens**, não 4: o item **Menu** abre a barra lateral completa. Sem ele,
  Gestão de Vila, Novos alunos, Configurações e "Sair" ficariam sem caminho no celular.
- **"Mover para" é um seletor nativo no topo do card**, em vez de um botão no card do quadro. Atende
  o celular (B.3) e o teclado (B.5) com um controle só.
- **Criar numa coluna não pula regra de fluxo**: o card nasce na 1ª etapa e é movido pelo
  `CardService.move`; se um gate barrar, fica na 1ª etapa e a tela avisa.
- **Nome e marca (12/11):** o sistema passa a se chamar **Sistema de Gestão Eccoprime** (grafia do logo oficial). Logo oficial no login (colorida), no menu lateral (branca; só o símbolo com o menu recolhido) e nos ícones do aplicativo (símbolo colorido sobre branco). Arquivos em `apps/web/public/brand` e `public/icons`, gerados dos PDFs enviados.
- **Relatórios com `security invoker`**: `report_*` rodam com o RLS de quem chama. Para o MCP
  (token, sem sessão do Supabase) será preciso definir como o usuário é informado à função (D.3).
- **Web Push sem biblioteca**: implementado sobre WebCrypto em `packages/core`, para não aumentar
  o Worker (perto do limite de 3 MiB).

### Como trabalhamos (operação)

- **Migrations pelo SQL Editor do Supabase.** O computador de trabalho não tem `.env` com
  `DATABASE_URL`, e as chaves do Cloudflare não são legíveis de volta. O SQL de cada migration é
  colado no editor do projeto **Gestão Ecco SP**; todas são idempotentes.
- **O banco não é compartilhado com o assistente** (decisão de 12/11): diagnósticos são feitos com
  consultas que o David roda e devolve.
- **Testar sempre na prévia do ramo**, não em produção: o endereço normal mostra o `main`, sem
  nada desta fase. Sinal de que é a prévia: campo "Buscar card…" e "Meus cards" no topo do quadro.
- **Lição do tempo real (12/11):** o quadro não atualizava entre janelas até `card` e `stage`
  constarem em `pg_publication_tables` para `supabase_realtime`. O Supabase recusa o canal
  inteiro quando uma tabela assinada não está publicada. Conferência:
  `select tablename from pg_publication_tables where pubname = 'supabase_realtime';`
- **Antes de cada envio:** `pnpm typecheck` e `pnpm -r test`; o que é de tela é conferido num
  navegador local com dados de exemplo quando não depende de login.

### Segurança (achados durante a fase)

- **Conversas sem checagem de participação (corrigido no ramo, 12/11).** `postMessage` aceitava
  qualquer canal; `setChannelMember`, `loadChannelMembers` e `renameChannel` aceitavam conversas
  diretas e canais de outra organização (quem tem `channel:manage` podia se incluir numa DM
  alheia). Agora: postar exige ser membro; gestão vale só para grupos da própria organização.
  **O `main` (produção) continua com a falha até este ramo ser publicado.**
- **Funções `security definer` abertas (migration 0038).** `conversation_list(p_user)` e
  `sala_state_set(p_org, …)` confiam num parâmetro de quem chama e eram executáveis por
  `authenticated`/`anon` via `/rest/v1/rpc` (confirmado em 12/11). A 0038, já aplicada, restringe
  a `service_role`; vale para produção e prévia, que usam o mesmo banco.
- **Escritas sem checagem de escopo (corrigido no ramo, 16/11).** As telas já escondiam do Gestor
  de área os pipelines dos quais ele não é membro, mas as gravações do servidor (mover, editar
  card, comentar, checklist, anexo, responsável, propriedades, etapas, priorização) usavam a chave
  de serviço e só conferiam a permissão do papel, não o pipeline. Quem tivesse o id de um card ou
  de uma etapa de outro pipeline podia mexer nele. Agora toda escrita passa por
  `lib/board/scope.ts`, que consulta o mesmo RLS das telas (`can_see_board` / `can_see_card`) e
  responde "não encontrado" fora do escopo. Gestor e Gestor Master (`board:configure`) seguem vendo
  tudo. **O `main` continua com a falha até este ramo ser publicado.**
- **Revisão de segurança de 16/11.** Conferidos: login e provisionamento, middleware, rotas de API,
  todas as ações do servidor (permissão e escopo), HTML e links vindos de dados, segredos no
  repositório e dependências. Corrigido no ramo:
  - *Login só pelo Google* (`lib/auth.ts`): a sessão só vale se a identidade veio do Google. O acesso
    interno é decidido pelo domínio do e-mail; uma conta criada por e-mail e senha direto na API do
    Supabase poderia declarar um e-mail da organização. Complemento no painel do Supabase: deixar
    ligado só o provedor Google (Email e anônimo desligados).
  - *Cabeçalhos de segurança* em todas as respostas (`next.config.ts`): `X-Frame-Options: DENY` e
    `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, HSTS, `Permissions-Policy`; sem
    `X-Powered-By`.
  - *Fora dos buscadores:* `X-Robots-Tag: noindex, nofollow` em tudo, meta `robots` no layout e
    `/robots.txt` com `Disallow: /` (também no Worker do MCP).
  - *Dependências:* Next 15.5.20 → 15.5.29 (três avisos críticos de execução remota de código),
    Tiptap/ProseMirror (XSS ao colar) e zod 3 atualizados. Restam avisos "altos" só em ferramentas
    de build (glob, postcss, sharp, prisma config), que não rodam no Worker, e um do zod que só
    fecha na versão 4 (troca maior, fica para depois).
  - Sem achados: redirecionamento aberto no login (destino só interno), `dangerouslySetInnerHTML`
    (não há), segredos versionados (não há), cron (segredo com comparação em tempo constante).
  - Fica como está, por decisão anterior: imagens coladas na descrição ficam num bucket público com
    nome aleatório (quem tem o link vê a imagem sem login).
- Regra daqui para frente: toda função `security definer` nasce com
  `revoke all … from public, anon, authenticated` e só recebe o `grant` de quem precisa.

### Pendências com o David

0. Decidir quando publicar o ramo no `main`: a correção das Conversas só chega à produção com isso.
1. Testar no celular, pela prévia: instalação, barra inferior, quadro, card, Conversas e Painel.
2. Conferir se o teclado do celular não cobre o campo de comentário nem o de mensagem (iPhone).
4. Push: aplicar a migration 0037; rodar `node infra/gen-vapid.mjs` e cadastrar os dois valores como segredos do Worker (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`); testar em Avisos → "Ativar notificações".
5. MCP: aplicar a migration 0039; publicar o Worker `ecco-mcp` (`apps/mcp`, `npx wrangler deploy`); gerar um token em Configurações → Integrações e conectar um assistente.
6. `report:read` começa com Gestor Master e Gestor; ajustar em Configurações → Papéis se quiser.
7. Pendência antiga: provedor do VPS do WhatsApp (bloco C).
