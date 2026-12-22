# Firebase — otimização

Objetivo: reduzir operações faturáveis sem perder funcionalidades, frescura dos dados ou segurança; 0 € adicionais. Há medições em emuladores para operações específicas. O impacto na faturação continua por determinar.

Ficheiros iniciais: web/src/services/firestoreRepository.ts, app/src/main/java/com/example/data/FirestoreStudioRepository.kt, app/src/main/java/com/example/ui/NewShapeViewModel.kt, web/src/firebase.ts, firebase.json.

Observações de código: existem consultas abrangentes de planos e itens, subscrições em tempo real, históricos sem limite em alguns fluxos, filtros por aluno e cache prevista/implementada em partes. O ficheiro firebase.json prevê emulador Firestore; o isolamento efetivo não foi validado. Não executar a app de desenvolvimento até validar o isolamento.

Plano: obter métricas agregadas reais, mapear fluxos de alto consumo, medir leituras/escritas por cenário, aplicar paginação, filtros, carregamento seletivo, deduplicação e cache por utilizador com invalidação adequada; preservar sincronização crítica. Testar com dados sintéticos, estimar e medir separadamente. Não alterar regras nem faturação de produção.

## NS-TASK-003 — plano de isolamento (P0)

Proposta técnica a implementar exclusivamente na branch de desenvolvimento:

1. Usar projeto local fictício demo-new-shape e configuração de emuladores Auth e Firestore independente; comandos com projeto explícito, sem credenciais reais. Garantir regras e identificador da base de teste compatíveis com o código.
2. Web: configuração de teste explícita, sem fallback para produção; ligar ambos os emuladores antes das operações de autenticação ou dados; falhar de forma segura se a configuração for inválida. Isolar cache e integrações externas, incluindo Sheets e notificações.
3. Android: variante de teste com applicationId distinto, assinatura de teste e inicialização de Firebase local antes de qualquer acesso; manter identificador e assinatura de produção. Validar emulador Android e autenticação fictícia, sem contas reais.
4. Fixtures sintéticas com dois alunos e dois treinadores, incluindo PINs fictícios e formatos existentes. Não copiar dados reais nem alterar telefones, PINs, IDs ou históricos de produção.
5. Critérios: configuração inválida bloqueia execução; nenhuma ligação a produção; fluxos essenciais e testes de regras em emulador; testes e evidências por SHA. Impedir acessos externos durante testes. Ambiente local observado com Node, npm e Java; Firebase CLI e Android SDK ainda por validar/provisionar. Sem faturação ou serviços pagos.

Estado: plano preparado; implementação, builds e teste NS-TEST-001 não executados.

### Implementação parcial — ambiente web (2026-12-11)

- Bootstrap da branch passa a usar exclusivamente o projeto fictício demo-new-shape, Auth/Firestore em loopback, base (default) e cache em memória. Sem fallback para produção. Apenas origens locais fixas aceites. CSP restringe ligações do browser; não constitui isolamento de todo o sistema operativo. Google real, integrações externas e PWA ficam fora dos testes locais. Este bootstrap não deve ser levado para produção.
- firebase.test.json é independente da configuração de produção. Testes existentes das regras passam a recusar projeto ou endereço não fictício/local. Configuração Android ainda não isolada: não compilar/instalar/executar a app Android desta branch. Próxima etapa: variante dedicada, autenticação fictícia e validação no emulador.
- Testes locais de configuração: 10/10 em Node 22.16.0. Compilação web e testes do SDK/emuladores ainda por confirmar. Ambiente local sem DNS externo, Firebase CLI e Android SDK; proposto workflow de CI sem deploy nem segredos. Não foi iniciada a aplicação.

### Candidato Android isolado — 2026-12-11

Variante debug exclusiva com sufixo .sandbox, assinatura debug padrão, release desativada, remoção da inicialização Firebase automática e configuração manual do projeto fictício. Auth e Firestore são ligados aos emuladores pelo alias fixo 10.0.2.2. Entrada apenas com duas identidades de teste predefinidas; cache Firestore em memória; backup Android desativado na variante. Alterações específicas da branch, não transportar para release. Não instalar/executar antes de validar build, manifest final, tráfego e testes de integração. Aprovação dos PT de teste e fixtures completos ainda pendentes.

### Validação seguinte — 2026-12-11

O workflow 48876019306 (SHA 7b44d528a63403ca146d766c90d6e02d5d6af866) confirmou build web, 10 testes de configuração, 15 testes de regras em emulador, build Android debug e execução dos testes unitários Android. Adicionados testes de execução web com Auth/Firestore local e dados sintéticos e verificação do manifest do APK compilado. O teste de browser limita pedidos HTTP observados a origens locais e bloqueia service workers; não prova isolamento de todo o sistema operativo. Execução dos novos testes pendente. Android em emulador e NS-TEST-001 integral permanecem por validar.

### Evidência de execução web e APK — 2026-12-11

CI 48878146060 no SHA acc23467f363924641a0e0c7f5637a6260b064de: quatro jobs aprovados; logs confirmam Auth/Firestore local, escrita/leitura de aluno e PIN fictícios, ecrã de entrada e ausência de pedidos HTTP não locais encaminhados no browser. Manifest do APK confirma identificador sandbox, Application, backup desativado, debug, política de rede e ausência do FirebaseInitProvider. Novo teste Android instrumentado preparado para dispositivo virtual descartável com saída IPv4/IPv6 restringida antes da execução. Resultado pendente; não instalar em dispositivo real. Isolamento integral ainda não concluído.

## NS-TASK-005 — inventário preliminar de consumo (análise estática)

Referência c8a9dd80801748a267aac823708e110138c0a5ad. Nas duas plataformas, o carregamento PT de treino consulta todas as coleções workout_plans e workout_plan_items. O conjunto inclui exercícios personalizados, histórico recente de cargas (limite 300) e feedback (limite 120). A web já possui filtragem por aluno no portal, agrupamento de planId e carregamento diferido/deduplicação de módulos; Android possui carregamento diferido de módulos e catálogo local. Preservar essas otimizações. Prioridade: selecionar planos/itens do contexto ativo, paginar históricos com acesso a páginas antigas, medir refrescamentos após escritas e subscrições de agenda. Não alterar regras nem reduzir a consistência das marcações. Critério de medição: mesmos dados sintéticos e sequência de ações, contagem de pedidos, documentos devolvidos, escritas e latência separadamente; distinguir estas métricas de operações faturadas e validar posteriormente com métricas agregadas autorizadas. Não foi medida redução nem alterado código funcional. Implementação depende da validação de isolamento e da revisão de segurança.

## 2026-12-12 — execução isolada Android/web aprovada

CI 48902120768, SHA c8a9dd80801748a267aac823708e110138c0a5ad: cinco jobs concluídos com sucesso. Logs confirmam 13/13 testes web, 15/15 regras Firestore, smoke test web com Auth/Firestore local e PIN/telefone fictícios, build e verificação do APK Android, execução da tarefa testDebugUnitTest, e um teste Android instrumentado concluído com sucesso no emulador API 34. O log confirma a configuração de saída IPv4/IPv6 antes da instalação (loopback e portas locais 8085/9099). A correção AVD também passou na execução anterior 48901975324. O teste instrumentado cobre autenticação, escrita/leitura de aluno sintético e PIN, não todos os fluxos de UI. NS-TASK-003: ambiente de teste validado para os cenários executados; não equivale a prova de isolamento integral de todos os fluxos nem a autorização de publicação. NS-TEST-003 a 009 continuam a exigir cobertura própria. Próxima prioridade NS-TASK-004, segurança em ambiente isolado.

## NS-TASK-005 — redução de refrescamentos redundantes (candidato)

Web: serialização de atualizações forçadas por módulo com um refrescamento posterior quando ocorrem escritas durante o pedido ativo. Preserva pedidos pendentes durante o carregamento inicial e invalida-os ao mudar de contexto. Quatro novos testes unitários de agendamento; cenário de dez eventos durante um pedido deve executar apenas dois pedidos lógicos no total, em vez de onze caso todos disparassem pedidos independentes. Não é uma medição de leituras faturadas; falta validar no CI e no fluxo real de UI/emulador, sem alterar consultas ou formatos de dados. Sem estimativa de redução global.

## NS-TASK-005 — Android e atualização web

CI 48956148857: 26/26 unitários web e build aprovados; quatro novos testes de agendamento confirmados. Candidato Android: fila independente por cinco módulos (pagamentos, treino, avaliações, modelos, anúncios), um pedido ativo por módulo e um refrescamento posterior quando necessário. Resultados parciais de consultas continuam a atualizar os respetivos estados; falhas deixam o módulo elegível para nova tentativa em vez de assinalá-lo carregado. Cinco novos testes JUnit da fila. Sem alteração de consultas, limites históricos, dados ou funcionalidades. Compilação, execução Android e impacto faturado ainda por validar.

## NS-TASK-005 — comparação de consultas de treino

Preparado benchmark em emulador, perfil PT sintético, 12 alunos fictícios, três planos por aluno e seis itens por plano. Compara a consulta global seguida de filtragem local com a consulta seletiva para o mesmo aluno; igualdade integral de IDs e valores é obrigatória. Cenário previsto: 252 vs 21 documentos devolvidos, dois pedidos em ambos; aluno sem planos: 252 vs 0, dois pedidos vs um. Resultados ainda por confirmar no CI; não são leituras faturadas. Não inclui dependências de regras por aluno, índices, catálogo, histórico, latência ou alterações de UI. A implementação seletiva na app exige validar todos os fluxos PT que consomem os dados globais, sem perder planos nem funcionalidades.

## NS-TASK-005 — carregamento diferido da ficha PT

CI 48964168430: cinco jobs aprovados; benchmark sintético confirmou igualdade dos resultados do aluno selecionado, 252 vs 21 documentos (dois pedidos em ambos) e 252 vs 0 sem planos (dois pedidos vs um). Não são leituras faturadas. Implementação web incremental: abrir apenas a lista de alunos não desencadeia consultas de treino/avaliações; abrir ficha solicita os módulos existentes, preservando todos os planos globais necessários a cópias/atribuições e relatórios. PDF indisponível até carregamento inicial bem-sucedido de ambos, com nova tentativa disponível. Pagamentos, marcações, historial, dados e regras atuais inalterados. Quatro testes unitários de critérios de carregamento; CI e regressão UI pendentes. Não integrar consulta seletiva global sem rever dependências dos fluxos.

## NS-TASK-005 — carregamento diferido Android

CI 48967347637: cinco jobs aprovados, 30/30 testes unitários web e build. Candidato Android adia avaliações até abrir ficha, solicita treino e avaliações nesse contexto e distingue carregamento inicial/falha de coleção vazia. A exportação PDF fica indisponível até ambos concluírem com sucesso; permite nova tentativa, e mostra estado de carregamento dos planos. Pagamentos, agenda, planos globais, cópias e atribuições preservados. Três testes JUnit de disponibilidade do relatório. CI e regressão UI pendentes; não há medição de poupança faturada.

## 15 de dezembro de 2026 — NS-TASK-005

A medição do portal externo com um aluno fictício confirmou 30 documentos na consulta anterior e 9 no conjunto seletivo das medalhas. As consultas complementares evitam o catálogo de planos e os respetivos itens. A comparação de treino já existente usa 12 alunos e devolve 21 documentos para a seleção de um deles. São cenários distintos. Ver [método e limitações](INTERVENCAO-2026-12-15.md).

A reconciliação de vagas verifica as divergências por agregação no servidor. A gravação é condicional e a comparação evita aplicar um valor quando a sessão já mudou. Esta proteção acrescenta consultas nos casos de divergência. Uma escrita em lote continua a contabilizar operações por documento.

Na próxima medição distinguir abertura, sessão já carregada, reconexão, alteração de conta e atualização manual. Comparar resultados equivalentes, separando leituras iniciais, atualizações de subscrições, agregações, escritas e custos da política de acesso. Não extrapolar poupança global nem prometer cumprimento de uma quota a partir dos testes atuais.

## 15 de dezembro de 2026 — operações de acesso ao portal

O teste `security/student-access-emulator.test.cjs` usa um adaptador em memória e um relógio controlado. A contagem soma as leituras de documentos por identificador, os resultados da consulta de telemóvel e as escritas pedidas pelo serviço. Foram repetidos os mesmos passos com um aluno fictício e uma única ficha correspondente. A reserva de tentativas mantém-se em ambas as versões.

| Passo isolado | Leituras em `ecdee5b` | Leituras em `22051bf` | Escritas do serviço antes | Escritas do serviço depois |
|---|---:|---:|---:|---:|
| Começar pelo telemóvel | 5 | 5 | 0 | 0 |
| Submeter um PIN incorreto | 5 | 2 | 1 | 1 |
| Submeter o PIN correto | 7 | 7 | 2 | 3 |
| Bloquear, voltar pelo atalho e confirmar o PIN | 13 | 13 | 3 | 3 |
| Total do serviço | 30 | 27 | 6 | 7 |

Antes, a aplicação web pedia uma escrita da associação após cada uma das duas entradas válidas, fora do serviço. Essas duas chamadas foram identificadas na revisão do fluxo e estão excluídas da coluna de escritas anterior. Agora a associação é gravada pelo serviço na transação de confirmação da primeira entrada. Uma segunda entrada com a mesma associação não volta a gravá-la. O teste no navegador compara a data de atualização das duas entradas.

A validação do convite, da conta do treinador e do membro é feita dentro da transação que concede o acesso. O exemplo poupou três leituras na tentativa incorreta. O ensaio não mede faturação, leituras das regras, autenticação, apresentação do perfil, agenda ou subscrições. Faltam medições completas antes de estimar uma percentagem para toda a aplicação.

## 15 de dezembro de 2026 — consulta semanal de marcações

O [ensaio da agenda](AGENDA-CONCORRENCIA.md) devolveu 2 documentos em vez de 24 ao pedir ao servidor a semana de um aluno fictício. Os dois identificadores coincidiram com os do filtro local. O total de operações do portal continua por medir. A validação de ocupação lê dados adicionais em transações, que o SDK pode repetir se houver alterações simultâneas. O histórico usado pelas conquistas mantém o seu âmbito anterior.

### Limite de custo para a versão candidata

A verificação de telemóvel e a exportação foram exercitadas em emuladores. O acesso às páginas públicas de preços e condições do Firebase e do Google Cloud a partir deste ambiente devolveu HTTP 403 em 15 de dezembro. Ficaram por verificar os [limites de autenticação](https://firebase.google.com/docs/auth/limits), os [preços](https://firebase.google.com/pricing) e as [condições de exportação](https://firebase.google.com/docs/firestore/manage-data/export-import). Não se pressupõe a existência de SMS ou cópias integrais gratuitas. Não foi iniciada sessão num projeto real nem ativada faturação.

## 15 de dezembro de 2026 — consumo por ação no portal de ensaio

Em `web/tests/student-week-service.test.mjs`, o serviço real de decisão da semana é chamado com um repositório em memória. Em cada linha, executa uma consulta por aluno e semana e uma tentativa de transação. As leituras da transação incluem documentos inexistentes. O teste verifica que, dentro da tentativa, cada caminho é lido no máximo uma vez e escrito no máximo uma vez. Um documento devolvido pela consulta pode ser relido na transação para validar o seu estado atual.

| Ação | Documentos devolvidos pela consulta | Leituras dentro da transação | Escritas |
|---|---:|---:|---:|
| Primeiro pedido com um horário | 0 | 6 | 1 |
| Primeiro pedido com dois horários | 0 | 8 | 2 |
| Guardar sem mudanças | 1 | 7 | 0 |
| Retirar um pedido pendente | 1 | 7 | 1 |
| Cancelar uma confirmação | 1 | 7 | 2 |
| Trocar um treino confirmado por um pedido noutro horário | 1 | 8 | 3 |
| Indicar indisponibilidade com um treino confirmado | 1 | 7 | 3 |
| Repetir a indisponibilidade sem treinos | 0 | 5 | 0 |
| Voltar a pedir um treino após a indisponibilidade | 0 | 6 | 2 |
| Usar uma seleção anterior à confirmação pelo PT | 1 | 7 | 0 |
| Ficar indisponível com um treino público e outro privado | 2 | 9 | 3 |

As cinco leituras comuns verificam a ficha do aluno, as definições do estúdio, a semana, a resposta e a possível criação simultânea da primeira nova marcação. O horário privado fica intacto no último cenário. A contagem exclui autenticação, leituras das regras, pedidos de rede, novas tentativas, subscrições e notificações. Uma consulta vazia pode ter custo. Antes de concluir sobre a meta global de redução é preciso comparar percursos completos em condições equivalentes.

O portal usa a mesma leitura da resposta para rejeitar uma seleção que apagaria uma indisponibilidade mais recente. Também aproveita a leitura do horário para verificar a lotação. Na pré-visualização do treinador em Android e na web, a transação lê ainda o possível identificador de cada novo pedido, com o mínimo de um, para detetar uma inserção concorrente. Estas leituras adicionais da pré-visualização não entram na tabela do portal. Ler o contador em falta mantém o tratamento anterior dos horários antigos.

A [matriz de 10 830 combinações](TESTS.md) verifica também as operações sem efeito. Os 489 casos aceites sem escritas e as 4 776 recusas sem escritas correspondem à seleção de cenários no teste. A sua proporção não estima a frequência real de utilização.

Na web, a criação de um aviso pelo treinador passa a depender de uma transação com ligação ao servidor. Acrescenta uma leitura por tentativa para impedir a substituição de um aviso existente. A data da primeira leitura de cada aluno é preservada. A atualização do calendário ao domingo e o filtro de pesquisa trabalham com os dados já carregados.

## NS-TASK-005 — marcação manual repetida, 21 de dezembro de 2026

Medição local com o SDK ligado a emuladores e dados fictícios, recolhida antes da reposição da máquina. A amostra web incluiu 24 registos de outra semana fora da consulta e `n` registos anteriores do aluno na semana de destino. Repetiu-se `addManualBooking` uma vez ou com dois pedidos simultâneos na mesma instância. A comparação parte da correção de concorrência de 16 de dezembro.

| Web | n | Pedidos | Consultas | Documentos devolvidos | Tentativas de transação | Leituras na transação |
|---|---|---|---|---|---|---|
| Antes e depois | 0, 2 ou 7 | 1 | 1 | n | 1 | n + 3 |
| Antes do bloqueio local | 0, 2 ou 7 | 2 | 2 | 2 × n | 3 | 7 + 3 × n |
| Com bloqueio local | 0, 2 ou 7 | 2 | 1 | n | 1 | n + 3 |

Com sete registos e dois pedidos, as leituras dentro da transação passaram de 28 para 10. As consultas passaram de duas para uma, devolvendo sete documentos no total em vez de catorze.

| Android em Robolectric, sete registos | Consultas | Documentos devolvidos | Tentativas | Leituras na transação |
|---|---|---|---|---|
| Um pedido | 1 | 7 | 1 | 10 |
| Dois pedidos na mesma instância | 1 | 7 | 1 | 10 |
| Dois repositórios com o mesmo SDK e sessão | 2 | 14 | 3 | 21 |

No ensaio Android observou-se uma confirmação e preservaram-se os sete registos anteriores. Depois da remoção, a ocupação do destino voltou a zero. Os totais de `tx.get` incluem documentos inexistentes e repetições. As consultas estão contabilizadas à parte. Excluem-se a preparação, a autenticação, as leituras das regras e as subscrições. A ordem de execução pode alterar as repetições. A amostra não permite estimar poupança global nem leituras faturadas.

## NS-AG-006 — atualizações direcionadas pós-escrita, 22 de dezembro de 2026 (`development/antigravity`)

Identificada a causa principal de leituras redundantes após ações de treino e edição nas duas plataformas: cada gravação individual em módulos secundários (`training`, `workoutLogs`, `feedback`, `assessments`, `templates`, `payments`) disparava `notifyBundleDirty(...)` (web) ou `ensure*Loaded(force = true)` (Android), relendo coleções inteiras do servidor (incluindo `exercises`, `workout_plans`, `workout_plan_items` e todos os `workout_load_logs` do aluno na web, ou até 300 logs no PT).

Alteração aplicada (sem mudar `firestore.rules`, índices, formatos de dados ou funcionalidades):
- **Web:** criado `web/src/services/secondaryBundlePatch.ts` (funções puras e imutáveis com ordenação idêntica à do repositório); `web/src/services/firestoreRepository.ts` emite `notifyBundlePatch` apenas **após** confirmação do servidor nas 16 operações pontuais/limitadas (exercício personalizado criar/apagar, prazo do plano, apagar plano/plataforma, adicionar/remover exercício, ligar/separar superset, registar carga/repetições, avaliação física criar/apagar, feedback criar/apagar, corpo de template, apagar pagamento). `web/src/App.tsx` aplica o patch localmente se o módulo já estiver carregado e sem pedido em curso; se houver pedido em curso, faz refrescamento de segurança (`loadSingleBundle(bundle, true)`); se ainda não estiver carregado, preserva o carregamento diferido. Operações multi-coleção/complexas (`deleteClientAccount`, pagamentos multi-mês, clonagem em lote de planos e avisos) mantêm `notifyBundleDirty`.
- **Android:** `SecondaryRefreshGate.kt` expõe `isLoaded`/`isRunning`; criado `app/src/main/java/com/example/ui/SecondaryBundlePatch.kt`; `FirestoreStudioRepository.kt` devolve os registos/IDs confirmados pelo servidor e `NewShapeViewModel.kt` aplica o patch em memória com a mesma salvaguarda de 3 estados (carregado sem pedido ativo → patch; pedido ativo → refrescamento posterior; não carregado → ignora).
- **Testes:** `web/tests/secondary-bundle-patch.test.mjs`, `app/src/test/java/com/example/SecondaryBundlePatchTest.kt` e benchmark em emulador `scripts/ns-ag-006-benchmark.test.cjs` (ligado ao workflow isolado).

### Medição sintética no emulador local (`demo-new-shape`, `firestore.rules` reais)

Estúdio fictício: 12 alunos, 6 exercícios personalizados, 36 planos, 216 itens, 180 registos de carga, 48 feedbacks e 36 avaliações (522 documentos secundários). Igualdade integral de estado confirmada contra leitura fresca do servidor após cada cenário:

| Cenário sintético | Antes (consultas / docs devolvidos) | Depois (consultas / docs devolvidos) | Redução de docs devolvidos | Escritas |
|---|---:|---:|---:|---:|
| Aluno regista 6 exercícios num treino | 21 / 273 | 3 / 36 | −86,8% | 12 = 12 |
| PT regista cargas de 6 exercícios numa sessão | 28 / 3 087 | 4 / 438 | −85,8% | 12 = 12 |
| PT edita um plano (7 alterações) | 24 / 2 074 | 3 / 258 | −87,6% | 9 = 9 |
| Aluno envia 1 feedback + 1 avaliação | 4 / 16 | 2 / 7 | −56,3% | 2 = 2 |
| **Total combinado nos 4 cenários** | **77 / 5 450** | **12 / 739** | **−86,4%** | **35 = 35** |

**Limitações e transparência:**
- Estes valores são contagens de consultas e documentos devolvidos no emulador local (`demo-new-shape`), **não** leituras faturadas de produção (excluem autenticação, leituras das regras de segurança, listeners em tempo real, retries e padrões reais de utilização).
- **Trade-off de frescura entre dispositivos:** como os módulos secundários não têm listener em tempo real, se o PT alterar um plano enquanto o aluno tem o separador Treino aberto, o aluno vê a alteração ao premir **Atualizar** ou ao reabrir a app (antes, uma gravação de carga relia o catálogo inteiro apenas como efeito secundário).
- **Índices em produção:** não existe `firestore.indexes.json` no repositório; por segurança, **não** foram adicionadas consultas compostas (`where` + `orderBy`) que pudessem falhar em produção sem índice criado.
- Custo adicional: **0 €**.

