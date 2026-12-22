# Tarefas — New Shape 2.0
- P0 NS-AG-001: confirmar isolamento de deploy e testes; bloqueia execução remota.
- P0 NS-AG-002: reconciliar main e desenvolvimento seletivamente; consultar issue #1; preservar todos os dados e funcionalidades.
- P0 NS-AG-003: validar entrada, leitura e histórico de repetições/cargas Android e web; testar campos omitidos e regras no emulador.
- P0 NS-AG-004: validar agenda, seleção de semana, pesquisa e sessões privadas; testar regressões e isolamento.
- P0 NS-AG-005: preparar e validar backup/recuperação com dados fictícios; bloquear publicação se inviável.
- P1 NS-AG-006: medir e reduzir leituras/escritas Firestore (objetivo indicativo 50–80%); cache isolada, paginação, listeners seletivos.
- P1 NS-AG-007: concluir web profissional com identidade New Shape (inspirada em https://elitetrainer.fit/ sem copiar identidade visual) e preservar visual móvel aprovado.
  - P1 NS-AG-007a: layout responsivo dedicado a computadores e tablets (sidebar colapsável/adaptada a `md:`/`lg:`/`xl:`, vistas lado a lado sem alterar o tema móvel).
  - P1 NS-AG-007b: dashboard executivo do PT no Início (indicadores consolidados de dados já carregados: sessões do dia, pedidos pendentes, lista de espera, alertas de inatividade, aniversários e feedbacks recentes, sem consultas redundantes).
  - P1 NS-AG-007c: perfil individual do aluno em vista *split-pane* para PC/tablet (resumo lateral + separadores de planos, histórico, avaliações, assiduidade e pagamentos).
  - P1 NS-AG-007d: evolução do editor de planos de treino para experiência desktop/tablet (templates reutilizáveis, edição rápida em grelha/painel duplo e reordenação visual, preservando biblioteca e formato de dados atual).
  - P2 NS-AG-007e: **Modo de acompanhamento presencial (PT)** — permitir ao PT abrir o treino de um aluno em tablet/PC/telemóvel durante a sessão presencial, consultar última carga/reps, registar séries/cargas/reps em tempo real em nome do aluno e fechar com resumo da sessão (reutilizando `workout_plan_items` / `workout_load_logs` sem IA nem smartwatches).
  - P2 NS-AG-007f: revisão de mensagens e notificações PT/aluno (avisos, confirmações de leitura e templates WhatsApp em vista web profissional; manter chat 1:1 e nutrição fora de âmbito salvo nova autorização expressa).
- P2 NS-AG-008: validar conquistas na página inicial do aluno, sem consultas redundantes.
- P0 NS-AG-009: regressão integral, segurança, builds Android/web e relatório para aprovação. Nunca publicar automaticamente.

Restrições permanentes do plano: mesma base Firebase sincronizada entre app móvel e web (sem novo projeto de produção), objetivo indicativo de redução de 50–80% das operações Firebase, zero IA, zero smartwatches/wearables, 0 € de custos adicionais, não alterar `main` nem publicar sem autorização expressa de Pedro Machado.
