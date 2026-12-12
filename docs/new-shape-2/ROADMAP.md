# Roadmap

Estado em 2026-12-11: criação da branch documental autorizada com proteção contra deploy automático; verificação remota após escrita.

| Fase | Entrega | Estado |
|---|---|---|
| 0 | Garantir ausência de deploy automático não autorizado; criar branch e documentação | Em execução |
| 1 | Inventário técnico, funcional e de segurança; métricas de referência | Parcial |
| 2 | Ambiente isolado, dados fictícios, builds e testes | Pendente |
| 3 | Otimizar Firestore e validar regressões | Pendente |
| 4 | Recuperar funcionalidades e modernizar interfaces | Pendente |
| 5 | Testes de aceitação, compatibilidade e recuperação | Pendente |
| 6 | Aprovação expressa e publicação controlada | Pendente |

Não estimar poupança real antes de estabelecer métricas. Cada fase depende dos critérios de saída da anterior quando houver risco de produção.

## Estado e critérios de conclusão — 2026-12-12

- Fase 0: branch e proteção contra deploy confirmadas. Fase 2: builds e execução isolada demonstrados nos cenários de teste; instabilidade externa de resolução Android ainda em acompanhamento.
- Fase 1/P0: política e autenticação experimentais parcialmente validadas; serviço de confiança, autorização de escrita, fluxos reais, custo, compatibilidade e segurança integral ainda pendentes.
- Fase 3/P1: deduplicação web/Android implementada em candidato; medição seletiva e regressão por concluir, métricas faturadas ainda não medidas.
- Fase 4/P2: três ecrãs UX parcialmente implementados; inventário de funções removidas/novas ainda não fechado, pelo que não existe estimativa fiável do âmbito completo.
- Fase 5/P0: recuperação Firestore+Auth sintética validada, backup real e teste de atualização/recuperação de produção ainda não realizados. Aceitação integral pendente.
- Fase 6: não autorizada. Nenhuma publicação até cumprir gates e aprovação expressa.

Estimativa de planeamento, não compromisso: 40–80 horas de engenharia/validação para uma primeira versão candidata com segurança, otimizações prioritárias, UX acordada e testes essenciais, assumindo solução segura sem custos, acessos e ausência de grandes regressões. Novas funcionalidades ou recuperação das retiradas ainda sem âmbito fechado, pelo que o total completo deve ser reestimado após inventário. A monitorização não executa desenvolvimento autonomamente.
