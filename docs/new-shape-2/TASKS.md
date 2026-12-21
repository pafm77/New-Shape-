# Registo de tarefas

IDs iniciais propostos; reconciliar com os IDs já usados pelo Control Center antes de adotar.

| ID | Prioridade | Área | Tarefa | Estado |
|---|---|---|---|---|
| NS-TASK-001 | P0 | DEVOPS | Impedir deploy automático da branch | Regra autorizada; validar após escrita |
| NS-TASK-002 | P0 | CONTROL CENTER | Criar branch e documentação | Em execução |
| NS-TASK-003 | P0 | CODE/DEVOPS | Configurar Firebase de teste com falha segura sem credenciais de produção | Isolamento testado localmente. Falta validar o APK no dispositivo. |
| NS-TASK-004 | P0 | SECURITY | Auditar autenticação, autorização e isolamento | Ensaios sintéticos de acesso e recuperação concluídos. Auditoria integral pendente. |
| NS-TASK-005 | P1 | DATABASE | Medir consumo real e mapear consultas | Medições sintéticas web e Android. Consumo global por validar. |
| NS-TASK-006 | P1 | QA | Criar matriz de regressão Android/web | Web e JVM verificadas localmente. Dispositivo Android pendente. |
| NS-TASK-007 | P2 | DESIGN | Inventário de ecrãs e proposta de UX | Pendente |
| NS-TASK-008 | P0 | DEVOPS/QA | Preparar backup e ensaiar recuperação | Cópias intermédia e final validadas em emuladores. Recuperação integral por demonstrar. |

## Atualização de 2026-12-11

- NS-TASK-001: proteções confirmadas por leitura de vercel.json e configuração Custom fornecida pelo proprietário; teste local do comando aprovado. Produção READY no SHA de referência; nenhum deployment listado para a branch antes deste registo. Validação de eventos reais futuros ainda pendente; não provocar deployment de teste.
- NS-TASK-002: branch e 12 ficheiros documentais confirmados no SHA 5dcad7c94741ef495e1013d2b5380080fcd427cb. Concluída quanto à criação.
- NS-TASK-003: próxima prioridade P0; preparação técnica descrita em FIREBASE.md. Execução e testes ainda pendentes; não iniciar aplicações de desenvolvimento antes do isolamento.
- Utilizar os IDs deste registo para as operações seguintes; eventuais referências históricas divergentes devem ser reconciliadas sem apagar informação.

## NS-TASK-003 — execução parcial (2026-12-11)

Candidato de isolamento web e configuração independente de emuladores preparados. Testes locais de configuração 10/10; execução real e compilação por validar. Android continua bloqueado para execução até variante isolada. Não considerar NS-TEST-001 concluído. Acompanhar CI e validar ausência de publicação.

## NS-TASK-003 — candidato Android (2026-12-11)

Preparada variante Android de teste e CI de compilação debug. Workflow 48875270333, SHA 0354ed44c7cdfdcc8f0cfc0bb439c95a8a344000 concluído com sucesso nos jobs web e firestore. Android por compilar e validar; NS-TEST-001 continua aberto.

## NS-TASK-003 — builds validados

CI 48876019306 concluído com sucesso nos três jobs. Próximos critérios: smoke test web real com Auth/Firestore local, PIN sintético e ecrã de entrada; manifest do APK e execução Android em emulador. Sem aprovação final de isolamento.

## NS-TASK-003 — execução web e APK aprovados

CI 48878146060 aprovado; resta validação Android dinâmica. Adicionado teste instrumentado com emulador e restrição de saída de rede. NS-TASK-007: proposta UX preparada sem alteração visual; aprovação do proprietário necessária antes de implementar design. NS-TASK-004 permanece seguinte prioridade de implementação.

## Atualização — 2026-12-11

- NS-TASK-007: conceito aprovado pelo proprietário; primeira implementação parcial web/Android no painel PT, pesquisa de alunos e portal web. Restantes ecrãs e QA por concluir.
- NS-TASK-003: CI 48879607697 teve quatro jobs aprovados, mas android-runtime falhou no arranque do emulador (timeout, ligação recusada à porta 5554). Teste instrumentado não confirmado. Adicionado diagnóstico de arranque e ajustado modo gráfico para nova tentativa; proteção de rede preservada. NS-TEST-001 permanece aberto e segurança P0 continua prioritária. Não publicar.

## NS-TASK-003 — correção de localização AVD

CI 48881520500 no SHA 9835f60: quatro jobs aprovados, android-runtime falhou antes do arranque (Unknown AVD name; ns_sandbox.ini não encontrado). Definido ANDROID_AVD_HOME persistente entre etapas, criação com caminho explícito e validação de existência/listagem antes de arrancar. Reforçada falha segura da configuração de rede do dispositivo virtual. Novo CI necessário; teste Android ainda pendente. NS-TASK-007: primeira implementação UX compila nas duas plataformas; QA visual e funcional pendente.

- NS-TASK-006: adicionados testes de regressão unitários de compatibilidade PIN em Android e web (vetor independente idêntico, três casos por plataforma). Resultados CI pendentes. Não alterados formatos, algoritmos nem dados reais.

- NS-TASK-005: inventário estático Android/web atualizado em FIREBASE.md. Identificado carregamento integral dos planos/itens PT como primeiro candidato, preservando cache e carregamento diferido existentes. Sem alteração funcional ou redução medida; depende de NS-TASK-003 e NS-TASK-004.

- NS-TASK-003: correção do arranque AVD e testes de execução Android/web aprovados em CI 48902120768 (cinco jobs). Ambiente validado para os cenários executados; conservar proteções, aprofundar cobertura e prosseguir para NS-TASK-004. NS-TASK-006: suite PIN web aprovada e tarefa de testes unitários Android concluída; regressão integral ainda pendente.

- NS-TASK-004: primeira alteração defensiva da sincronização web e cinco testes de ciclo de vida preparados. Revisão das permissões continua aberta; regras, autenticação e formatos de dados não alterados. CI pendente.

- NS-TASK-004: CI 48904331675 (cde92bf) confirmou 18/18 testes web e build; quatro jobs aprovados, android-runtime ainda em curso no momento da verificação. Candidato seguinte reforça estado PT e subscrições principais; CI e regressão por validar.

- NS-TASK-004: candidato independente de política de leitura individual e seis testes de autorização sintética preparados. Sem integração na aplicação, sem mudança das regras atuais. Próximos critérios: CI, desenho do provisionamento autenticado, compatibilidade, cobertura de escrita, migração/reversão e validação de custo zero.

- NS-TASK-004: primeira suite experimental 6/6 aprovada em CI 48906060329. Acrescentado critério de separação de faturação e teste; candidato parcial, não integrado. NS-TASK-003: duas execuções recentes de android-runtime falharam na resolução do plugin Foojay, antes de executar a app; removida dependência do resolvedor automático apenas da branch sandbox, que usa JDK 21 já instalado. Compilação e execução Android a confirmar.

- NS-TASK-004: CI 48906296809 aprovou cinco jobs. Candidato de leitura individual ampliado a cinco categorias de registos, com dois casos adicionais. Sem alteração às regras atuais; CI novo pendente. Autorização integral, provisionamento e compatibilidade da atualização ainda pendentes.

- NS-TASK-008: ensaio automatizado de exportação/importação Firestore fictícia preparado. Oito documentos de teste e comparação pós-recuperação; CI pendente. Backup real, Auth e plano de recuperação integral ainda não validados. Sem acesso a dados reais.

- NS-TASK-008: CI 48953225141 aprovou os cinco jobs e o ensaio de recuperação de oito registos sintéticos. Backup real e Auth ainda pendentes.
- NS-TASK-004: protótipo independente de validação PIN compatível e transição de limite de tentativas; seis testes novos. Integração, armazenamento atómico, serviço de confiança e custos pendentes; CI por confirmar.

- NS-TASK-004: 6/6 testes PIN do CI 48954799515 aprovados. Preparado protótipo transacional e quatro testes isolados adicionais; resultado pendente. Sem alteração do login existente. NS-TASK-008: recuperação sintética voltou a passar.

- NS-TASK-004: quatro testes de concorrência aprovados no CI 48955290820; candidato de associação de identidade com cinco testes novos. Sem integração de produção.
- NS-TASK-005: primeira otimização de refrescamentos web implementada com quatro testes de agendamento. Medição real ainda pendente.
- NS-TASK-003: falha Android-runtime em 48955290820 na resolução do plugin Compose 2.4.21; quatro outros jobs aprovados. Mantida versão de dependência; repetição única e condicionada à mensagem de resolução, sem ignorar erros de build ou testes. CI novo pendente.

- NS-TASK-005: CI 48956148857 confirmou quatro testes novos web (26/26) e build. Candidato Android estende agendamento a cinco módulos, corrige estado após falha parcial e acrescenta cinco testes JUnit; CI pendente. Medição faturada e regressão funcional por fazer.
- NS-TASK-004: restrição de custo e termos do serviço de confiança documentada. Não escolher/publicar infraestrutura sem validar custo, segurança, termos e obter autorização quando necessária.

- NS-TASK-005: CI 48956148857 concluiu cinco jobs com sucesso. CI 48956426672: quatro jobs aprovados, incluindo execução Android; job android falhou antes dos unitários por HTTP 429 Maven ao obter dependência Robolectric. Adicionada repetição única após 20 s condicionada à resolução/429 nos dois builds Android, sem alterar dependências ou ignorar falhas. Novo CI pendente.
- NS-TASK-008: extensão do ensaio de recuperação para Auth+Firestore, conta fictícia e verificação de UID e credenciais após importação. CI pendente. Backup real continua por validar.

- NS-TASK-004: ampliado o protótipo experimental aos itens de planos e quatro novos testes. Integração e limites/custos de consultas dependentes pendentes; CI por confirmar.

- NS-TASK-008: recuperação sintética Auth+Firestore aprovada em CI 48963420884 e 48963564061, incluindo UID e verificação de credenciais. Backup real pendente.
- NS-TASK-004: 13/13 testes experimentais de leitura aprovados em CI 48963564061. Política não integrada; limites, autorização completa e custos por validar.
- NS-TASK-005: job android em 48963420884 aprovou build e testDebugUnitTest; 48963564061 voltou a falhar na resolução Compose 2.4.21 mesmo após retry. Preparado benchmark comparativo de consultas PT, dois testes novos. Resultado pendente; sem alteração funcional.

- NS-TASK-005: CI 48964168430 cinco jobs aprovados e benchmark seletivo 252 vs 21 documentos com igualdade de resultados. Candidato web evita treino/avaliações na mera navegação da lista PT, carrega na ficha e protege relatório PDF contra dados iniciais incompletos. Quatro novos testes unitários; CI/UI pendentes. Cópias e atribuições continuam a usar dados globais; nenhuma alteração a dados ou produção.

- NS-TASK-005: CI 48967347637 concluiu os cinco jobs com sucesso (30/30 testes web). Candidato Android de carregamento diferido de avaliações e treino na ficha, com proteção do PDF e três testes JUnit. CI e regressão funcional pendentes. Sem mudanças de regras, dados ou produção.

- NS-TASK-007: corrigido atalho ficha/treino Android para preservar a seleção do aluno ativo, sem novas consultas. Quatro novos testes unitários; CI pendente. 48968422526: quatro jobs aprovados, android-runtime em curso na verificação.

- NS-TASK-006/P0-P1: CI 48969076966 cinco jobs aprovados, 30/30 web e 52/52 Node Firestore, Android unitários/execução aprovados. Candidato de regressão funcional web com PT fictício aprovado e pendente, navegação da ficha para treino, disponibilidade PDF e troca de conta; CI pendente. Sem alteração de regras, dados ou código funcional.

- NS-TASK-006/P0: CI 48992825775 aprovou os cinco jobs do candidato anterior. Acrescentado cenário de regressão de alternância entre dois PT aprovados fictícios, com IDs locais coincidentes e dados distintos, verificando a ficha e o treino em cada sessão. CI novo pendente; não representa validação de autorização integral. Sem alteração de código funcional, regras, produção ou dados reais.

- NS-TASK-007: decisão NS-DEC-008; suspender alterações estéticas adicionais e preservar o tema atual. NS-TASK-006/P0: CI 48997229991 do SHA 56c44df aprovou web, web-runtime (incluindo alternância de PT aprovados), firestore e android; android-runtime falhou antes dos testes por resolução do plugin Compose, mesmo após retry interno. Resultado global não aprovado. Não alterar versões sem diagnóstico; nova validação Android necessária.


- 2026-12-12 — NS-TASK-006/P0: CI 48997229991 do SHA 56c44df00da63f55cc14364b7c3983144d1687c8 concluiu cinco jobs com sucesso na reexecução. SHA bd1d40bc2e99067e30c6080f86cc54d0b3efb51c sem CI próprio: comparação direta, um commit à frente, zero atrás, cinco ficheiros exclusivamente Markdown autorizados; equivalência técnica, não execução CI nesse SHA. Novo cenário browser verifica conta PT fictícia rejeitada após sessões aprovadas, ausência de navegação e dados anteriores, e saída. CI próprio pendente. Não comprova autorização integral no servidor. Sem alterações funcionais, estéticas, regras ou dados reais.

- 2026-12-12 — NS-TASK-006: CI 49017388811 (1deafcabe3587f6ef66ac678be2f0f871dff54b7), cinco jobs aprovados. Candidato amplia regressão web de dois PT fictícios: abre relatório real, verifica identidade, ausência de nomes alheios, três secções e estado sem avaliações, gera PDF em memória no Chromium. CI pendente; sem alterações funcionais, estéticas ou dados reais. Não valida conteúdo integral do PDF nem impressão nativa.

- 2026-12-13 — NS-TASK-005/006: CI 49029556645 (349673f) cinco jobs aprovados, incluindo relatório sintético. Candidato funcional web: durante atualização secundária, marca apenas o módulo em atualização como não pronto, mantém registos já apresentados e só restaura disponibilidade após sucesso no contexto ativo; falha permite nova tentativa pela navegação existente. Protege a disponibilidade do PDF e estado de carregamento sem novas consultas automáticas, alteração estética ou regras. Dois testes unitários de transição; novo CI pendente; regressão de falha/recuperação na UI por validar.

- 2026-12-13 — NS-TASK-009/P2: proprietário aprova exclusivamente Conquistas entre as cinco novas funcionalidades propostas. Candidato Android/web: atalho Conquistas no início da Agenda do aluno, expansível, reutilizando as oito medalhas existentes da Avaliação, sem retirar o acesso anterior. Abrir/recolher não chama Firestore. Se treino/avaliação não estiverem prontos, botão explícito reutiliza os carregadores existentes, sem force; pode gerar leituras quando falta cache. Aviso de histórico parcial; sem persistir medalhas, sem rankings, sem consulta histórica adicional. Corrigida contagem de sessões futuras e duplicadas para medalhas de assiduidade; mantém critério existente de confirmadas sem falta. Três testes unitários em cada plataforma, CI e QA visual pendentes. Não implementar as restantes quatro propostas. Tema e dados preservados.

- 2026-12-14 — NS-TASK-009/006: CI 49110581710 do SHA 93097690bf91cb25bf7a81640aa97f123d78c3f5 aprovado nos cinco jobs após reexecução Android; 35/35 testes web. Candidato de teste funcional browser usa Vista Aluno de dois PT fictícios em emuladores, verifica estado fechado, abertura, oito medalhas, ausência de histórico, carregamento complementar se disponível, fecho, reabertura e reset após troca de conta. CI novo pendente; não valida login externo, PIN real, interface Android nem consumo faturado. Sem mudanças de código funcional, regras, produção ou tema.

## Ponto de situação de 15 de dezembro de 2026

O [registo da intervenção](INTERVENCAO-2026-12-15.md) reúne alterações, commits, ficheiros, medições e resultados do CI. Este quadro atualiza as entradas históricas iniciais.

| Tarefa | Estado | Próxima verificação |
|---|---|---|
| NS-TASK-001 e 002 | Branch isolada e bloqueio no repositório confirmado | Reconfirmar o remoto antes de integrar qualquer alteração e manter a publicação bloqueada. |
| NS-TASK-003 | Compilação e execução isoladas demonstradas no CI | Isolamento testado localmente. Falta validar o APK no dispositivo. |
| NS-TASK-004 | [Acesso autónomo aprovado](DECISIONS.md) e [implementado no emulador](ACESSO-AUTONOMO.md) | Ensaios sintéticos de acesso e recuperação concluídos. Auditoria integral pendente. |
| NS-TASK-005 | Medições sintéticas parciais | Medições sintéticas web e Android. Consumo global por validar. |
| NS-TASK-006 | Testes de regressão ampliados | Web e JVM verificadas localmente. Dispositivo Android pendente. |
| NS-TASK-007 | Tema atual mantido | Sem alterações estéticas autorizadas. |
| NS-TASK-008 | [Procedimento de recuperação isolada](RECUPERACAO-ISOLADA.md) | Cópias intermédia e final validadas em emuladores. Recuperação integral por demonstrar. |
| NS-TASK-009 | Agenda e oito medalhas verificadas nas duas plataformas com dados fictícios | Validar usabilidade em diferentes tamanhos de ecrã e a compreensão do aviso de histórico parcial. |

Nenhum dos resultados anteriores autoriza uma publicação.

- 2026-12-15 — NS-TASK-006/P1: confirmado SHA 1a668e4 e cinco jobs aprovados no CI 49548399629. Candidato amplia SDK web isolado: submissão semanal sem rede, ausência de efeitos no servidor, recuperação da ligação, nova submissão única, confirmação pelo PT, rejeição de cancelamento com seleção desatualizada e cancelamento com estado atual. Apenas dados fictícios e autenticação do proprietário do estúdio de teste; não prova autorização do portal externo nem reconexão Android. CI próprio pendente.

## 15 de dezembro de 2026 — integridade das marcações

O [registo da agenda](AGENDA-CONCORRENCIA.md) reúne alterações, ficheiros, commits, testes, falhas corrigidas e limites do ensaio. A reconexão web de `13de0b3` passou nos cinco trabalhos do GitHub Actions.

| Tarefa | Progresso | Próxima verificação |
|---|---|---|
| NS-TASK-004 · P0 | A política experimental liga a nova resposta à semana e ao aluno autenticado. | Completar a matriz de autorização das escritas. Confirmar a viabilidade da verificação autónoma de identidade sem custos. |
| NS-TASK-005 · P1 | A consulta semanal devolveu 2 documentos num histórico fictício com 24. | Medir o consumo de todo o percurso, incluindo transações e subscrições. |
| NS-TASK-006 · P0/P1 | Confirmações, remoções, trocas e lista de espera com validação do estado atual. Comparadas 23 051 decisões em Kotlin e TypeScript. | Ensaiar combinações adicionais de ações do aluno e do PT em simultâneo. |
| NS-TASK-008 · P0 | Recuperação de 28 documentos principais, cinco de controlo e uma identidade de teste. | Verificar cobertura e custo de uma cópia integral antes de qualquer proposta que envolva dados reais. |

O [CI 49607551337](https://github.com/pafm77/New-Shape-/actions/runs/49607551337) de `3d98d517d69303f8426eac9e81048fe288771557` terminou com os cinco trabalhos aprovados. O ensaio de reconexão no dispositivo Android virtual e os testes das oito medalhas passaram. Os resultados continuam limitados ao ambiente isolado.

## 15 de dezembro de 2026 — portal, agenda e continuidade com a versão atual

| Tarefa | Progresso demonstrado | Trabalho pendente |
|---|---|---|
| NS-TASK-001 e 003 | Confirmado o bloqueio de publicação automática. A instalação web, os testes sem rede e o registo seguido de entrada no Auth local passaram. | O acesso ao ficheiro oficial do emulador Firestore foi recusado pela rede da máquina de desenvolvimento. Usar os emuladores descartáveis do GitHub Actions enquanto se aguarda a configuração de rede. |
| NS-TASK-004 · P0 | A política experimental passou a testar as escritas pessoais, a separação de perfis e o autor dos avisos. A semana do aluno é validada pelo serviço isolado. | Completar a revisão de autorizações, a recuperação de conta e a viabilidade da confirmação de identidade sem custos fora dos emuladores. |
| NS-TASK-005 · P1 | Medidas 11 ações semanais. Nas 10 830 combinações, 489 decisões foram aceites sem mudanças e 4 776 recusadas sem escrita. | Medir o consumo total incluindo reabertura, reconexão, subscrições e regras, com o mesmo volume de dados. |
| NS-TASK-006 · P0/P1 | Ensaios de lotação, simultaneidade entre PT e aluno, troca de dispositivo, aviso individual, pesquisa e mudança de domingo. As medalhas mantêm-se acessíveis no início. | Repetir a transição de sábado para domingo na interface Android com o dispositivo ligado. |
| NS-TASK-008 · P0 | O procedimento de recuperação continua a usar apenas Auth e Firestore fictícios. | Verificar a cobertura integral, o custo e as condições de recuperação antes de qualquer proposta que envolva dados reais. |
| Inventário funcional · P2 | Identificadas [três remoções anteriores](FEATURES.md). | Aguardar indicação do proprietário antes de repor qualquer uma. |

O [registo técnico](ESCRITAS-PORTAL.md) distingue os resultados por commit e a adaptação da pesquisa e da agenda de `c11acf1`. Não houve publicação, alteração de regras reais ou contratação de serviços. A versão candidata continua pendente.

O [CI 49671931428](https://github.com/pafm77/New-Shape-/actions/runs/49671931428) de `f33a4590b0aad2584fa2407e9c6919a3bd19bb87` terminou com os cinco trabalhos aprovados, incluindo o dispositivo Android virtual. O GitHub continua a indicar a descontinuação de Node 20 numa ação de checkout já executada em Node 24.

## 21 de dezembro de 2026 — trabalho local de continuidade

Base de `development/new-shape-2` em `227318beec4794ec6ee186d892ef35575da57bf5`. Após reposições da máquina, o checkout limpo em `abbf948` avançou 37 commits por fast-forward até à base confirmada no remoto. O trabalho local foi reconstruído e depois recuperado a partir de um patch. Na reconstrução foi corrigida a definição do estúdio de teste e repetido o inventário de 44 documentos em 21 subcoleções nomeadas. Os resultados de execuções anteriores estão identificados separadamente. Não foi possível comparar todos os ficheiros com o primeiro pacote.

- Integridade da agenda em Android e na web, prevenção de pedidos repetidos e limites das medições documentados em [AGENDA-CONCORRENCIA.md](AGENDA-CONCORRENCIA.md) e [FIREBASE.md](FIREBASE.md).
- Validações e riscos em [TESTS.md](TESTS.md) e [RECUPERACAO-ISOLADA.md](RECUPERACAO-ISOLADA.md). O workflow mantém os cinco trabalhos e a permissão `contents: read`.
- Custo adicional de 0 €. Dados fictícios em emuladores. Sem alteração de `main`, permissões, regras de produção, tema ou bloqueio de publicação automática. Sem envio para o remoto nem publicação do ambiente.
- Falta a execução dos APK em Android virtual. A máquina local não disponibiliza KVM. O envio para a branch pública de desenvolvimento para iniciar o workflow depende da autorização do proprietário e avançaria o SHA dessa branch.

### Ficheiros do pacote local

- `.github/workflows/new-shape-isolated.yml`
- `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`
- `app/src/main/java/com/example/data/BookingChanges.kt`
- `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`
- `app/src/test/java/com/example/BookingChangesTest.kt`
- `docs/new-shape-2/AGENDA-CONCORRENCIA.md`
- `docs/new-shape-2/FIREBASE.md`
- `docs/new-shape-2/RECUPERACAO-ISOLADA.md`
- `docs/new-shape-2/TASKS.md`
- `docs/new-shape-2/TESTS.md`
- `scripts/synthetic-auth-recovery.cjs`
- `scripts/synthetic-recovery-checks.cjs`
- `scripts/synthetic-recovery.cjs`
- `scripts/synthetic-recovery.test.cjs`
- `web/src/services/bookingChanges.ts`
- `web/src/services/firestoreRepository.ts`
- `web/tests/booking-changes.test.mjs`
- `web/tests/browser-smoke.mjs`
- `web/tests/portal-probes.mjs`
- `web/tests/sdk-smoke.ts`
