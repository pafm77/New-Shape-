# Design e UX

Estado: inventário visual por completar. Preservar identidade atual até nova aprovação.

Direção proposta: interface moderna, minimalista, acessível, rápida durante o treino e consistente entre Android e web. Priorizar agenda, portal do aluno, gestão de planos, pagamentos e avaliações.

Processo: inventário de ecrãs e fluxos → problemas de usabilidade → proposta → protótipo → aprovação → implementação → QA. Não apresentar protótipos como capturas reais; não remover funções nem aumentar consumo desnecessariamente.

## NS-TASK-007 — proposta visual para aprovação (2026-12-11)

Direção: preservar logótipo editorial dourado com corte diagonal, paleta existente (#121214, #1B1B1E, #EAB308, #FACC15, #F4F4F5, #A1A1AA), tipografia Plus Jakarta Sans/Playfair Display na web e identidade Android. Não criar nova marca. Simplificar hierarquia, espaçamento, botões de ação, estados e navegação. Painel PT: pedidos por confirmar em destaque, agenda e ações frequentes; alunos: pesquisa e acesso a planos, avaliações e pagamentos; portal aluno: próximo treino, agenda, planos e progresso. Manter funcionalidades e acessos atuais, incluindo administração e chat onde existentes. Dados das pré-visualizações exclusivamente fictícios; protótipos não são capturas reais. Layout proposto não aprovado e não implementado. Validar acessibilidade, toque e fluxos existentes antes de alterações.

## Aprovação e primeira implementação — 2026-12-11

Pedro aprovou a proposta visual de três ecrãs (painel PT, alunos, portal aluno). Implementação incremental: resumo PT com contagens de sessões da agenda já carregada e pedidos por confirmar, atalhos existentes, pesquisa e botão de novo aluno, saudação no portal web, indicadores de navegação e foco/ movimento reduzido. Preserva menus, fluxos, logótipo, regras e dados. Sem novas subscrições ou consultas Firestore. Primeira etapa parcial: agenda detalhada, ficha de aluno, atalhos de plano/progresso e harmonização completa do portal Android ainda pendentes. Não confundir com reprodução integral do mockup. Compilação e QA do novo commit pendentes.

## NS-TASK-007 — navegação ficha/treino Android

Candidato preserva o aluno ativo selecionado ao navegar da ficha para Treino e ao atualizar a lista; mantém escolha entre subabas e regressos ao ecrã. Para ficha de aluno inativo, mantém as operações existentes na ficha e impede que o atalho abra silenciosamente outro aluno, com aviso explicativo. Sem novas consultas, alteração de identidade ou permissões. Quatro testes JUnit de seleção; CI e aceitação UI pendentes.

## Decisão do proprietário — 2026-12-12

Manter o tema atual da aplicação. As 20 propostas alternativas não são aprovadas para implementação. Suspender alterações estéticas adicionais; conservar logótipo, paleta, tipografia, menus e composição visual. Não reverter automaticamente trabalho anterior nem remover funcionalidades. Qualquer alteração estética futura requer autorização expressa. Prosseguir segurança, desempenho e funcionalidades.

## Reconciliação de âmbito — 2026-12-22 (Web profissional vs. App móvel)

Duas experiências distintas integradas no mesmo projeto e base de dados Firebase:
- **Aplicação móvel:** manter o tema, identidade visual e navegação móvel aprovados (incluindo barra flutuante e *Conquistas* na página inicial do aluno).
- **Versão web profissional (autorizada para PC e tablet):** layout, organização e produtividade inspirados em `https://elitetrainer.fit/`, **mantendo exclusivamente as cores, logótipo e identidade da New Shape** (sem copiar a identidade visual da referência). Tarefas detalhadas em `TASKS.md` (`NS-AG-007a` a `NS-AG-007f`). **Fora de âmbito:** inteligência artificial e integração com smartwatches/wearables. Custo adicional obrigatório: **0 €**.
