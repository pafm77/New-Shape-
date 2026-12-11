# Firebase — otimização

Objetivo: reduzir operações faturáveis sem perder funcionalidades, frescura dos dados ou segurança; 0 € adicionais. Nenhuma redução medida até ao momento.

Ficheiros iniciais: web/src/services/firestoreRepository.ts, app/src/main/java/com/example/data/FirestoreStudioRepository.kt, app/src/main/java/com/example/ui/NewShapeViewModel.kt, web/src/firebase.ts, firebase.json.

Observações de código: existem consultas abrangentes de planos e itens, subscrições em tempo real, históricos sem limite em alguns fluxos, filtros por aluno e cache prevista/implementada em partes. O ficheiro firebase.json prevê emulador Firestore; o isolamento efetivo não foi validado. Não executar a app de desenvolvimento até validar o isolamento.

Plano: obter métricas agregadas reais, mapear fluxos de alto consumo, medir leituras/escritas por cenário, aplicar paginação, filtros, carregamento seletivo, deduplicação e cache por utilizador com invalidação adequada; preservar sincronização crítica. Testar com dados sintéticos, estimar e medir separadamente. Não alterar regras nem faturação de produção.
