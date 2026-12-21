# Matriz inicial de testes

Todos os testes abaixo estão por executar. Usar dados fictícios e ambiente isolado.

| ID | Teste | Critério de aceitação |
|---|---|---|
| NS-TEST-001 | Isolamento | Nenhuma chamada de teste a produção; configuração inválida falha de forma segura |
| NS-TEST-002 | Build web e Android | Compilação e testes de ambas as plataformas aprovados |
| NS-TEST-003 | Autorização | Acessos de outros alunos e treinadores negados |
| NS-TEST-004 | Agenda/marcações | Criar, alterar, cancelar e sincronizar sem perda ou duplicação |
| NS-TEST-005 | Planos e histórico | Atribuição, edição, histórico e feedback consistentes |
| NS-TEST-006 | Pagamentos e avaliações | Registos consistentes e permissões corretas |
| NS-TEST-007 | Cache e reconexão | Sem fuga de dados nem reenvio indevido; mudanças relevantes atualizadas |
| NS-TEST-008 | Consumo Firestore | Comparar cenários equivalentes antes/depois; distinguir operações e chamadas |
| NS-TEST-009 | Atualização/rollback | Dados preservados, versões compatíveis e recuperação ensaiada |

Registar SHA, ambiente, execução, evidência, resultado e falhas. Não inventar resultados.

## Evidência de 2026-12-11 — proteção de compilação (NS-TASK-001)

Teste de shell local, sem rede e sem credenciais, do comando fornecido pelo proprietário: main=1, development/new-shape-2=0, outra branch=1, variável vazia=1. Resultado: 4/4 comportamentos esperados. SHA de referência da branch: 5dcad7c94741ef495e1013d2b5380080fcd427cb. Não constitui execução de NS-TEST-001 (isolamento Firebase) nem prova de publicação bloqueada de ponta a ponta. Restantes testes por executar.

## 2026-12-11 — testes unitários de configuração web

Node 22.16.0: 10/10 testes da configuração pura de origens e projeto fictício. Não inicializam SDK, não usam rede, não demonstram isolamento de execução. Repetir no CI com o SHA publicado. Build web, suite Firestore, Android e NS-TEST-001 ainda sem resultado. O teste shell de quatro cenários da Vercel foi também repetido localmente nesta intervenção.

## 2026-12-11 — CI web e Firestore

Workflow 48875270333, SHA 0354ed44c7cdfdcc8f0cfc0bb439c95a8a344000: execução concluída com sucesso. Job web inclui testes de configuração, npm ci e build; job firestore inclui os testes existentes das regras no emulador. Candidato Android: compilação debug e testes unitários configurados no CI; ainda sem evidência de execução. Nenhum teste dinâmico da aplicação Android/web foi confirmado.

## 2026-12-11 — segunda execução CI

SHA 7b44d528a63403ca146d766c90d6e02d5d6af866, workflow 48876019306: jobs web, firestore e android concluídos com sucesso. Logs confirmam 10/10 testes configuração, 15/15 regras, build web e BUILD SUCCESSFUL para assembleDebug/testDebugUnitTest. Novos testes de browser/SDK e manifest APK ainda pendentes; não contar como aprovados. Não executar Android em dispositivo real.

## Ajuste CI — 2026-12-11

Workflow 48877966120: job web-runtime falhou na preparação das ferramentas: Playwright 1.56.1 não suporta o runner Ubuntu 26.04; teste SDK não executado. Job web aprovado. Corrigido runner do browser para ubuntu-24.04 e argumento de timeout do teste. Reexecução necessária; não considerar o teste aprovado.

## 2026-12-11 — execução web e inspeção APK

CI 48878146060, SHA acc23467f363924641a0e0c7f5637a6260b064de: quatro jobs aprovados. Logs confirmam smoke test real de Auth/Firestore e PIN/telefone fictícios, ecrã de entrada, ausência de pedidos HTTP não locais encaminhados e manifest APK conforme. Novo teste Android instrumentado em preparação/CI; sem resultado nesta anotação. Não equivale a teste integral de regressão ou segurança. Não houve acesso a produção.

## CI 48879607697 — 2026-12-11

Web, Firestore, Android build/manifest e web-runtime aprovados. Android-runtime falhou antes do teste instrumentado: timeout do arranque e ligação recusada. Nova tentativa com diagnóstico e modo gráfico software; resultados pendentes. Alterações UX exigem builds e testes de navegação, pesquisa, pedidos, acessibilidade e regressão; não foram ainda validadas.

## CI 48881520500 — evidência

SHA 9835f60eda26e9210b5defabcfe2a37438861094: web, firestore, web-runtime e android aprovados. Android-runtime falhou antes da execução instrumentada: Unknown AVD name, ficheiro ns_sandbox.ini ausente da localização pesquisada. Novo candidato fixa ANDROID_AVD_HOME e verifica ficheiros e listagem; mantém e reforça a restrição de saída IPv4/IPv6 antes de instalar. Resultado por confirmar. NS-TEST-001 aberto.

## Regressão de PIN Android/web

Adicionados três casos em cada plataforma para verificar o mesmo vetor PBKDF2 sintético, zeros iniciais, PIN incorreto, formato inválido e geração de hash compatível. Vetor calculado independentemente com Python hashlib; algoritmos de produção não alterados. Execução das suites em CI pendente; não prova preservação de todos os registos reais. O teste de escrita/leitura de telefone fictício anterior permanece. A validação de atualização sem perda de dados integra NS-TEST-009.

## 2026-12-12 — execução isolada Android/web aprovada

CI 48902120768, SHA c8a9dd80801748a267aac823708e110138c0a5ad: cinco jobs concluídos com sucesso. Logs confirmam 13/13 testes web, 15/15 regras Firestore, smoke test web com Auth/Firestore local e PIN/telefone fictícios, build e verificação do APK Android, execução da tarefa testDebugUnitTest, e um teste Android instrumentado concluído com sucesso no emulador API 34. O log confirma a configuração de saída IPv4/IPv6 antes da instalação (loopback e portas locais 8085/9099). A correção AVD também passou na execução anterior 48901975324. O teste instrumentado cobre autenticação, escrita/leitura de aluno sintético e PIN, não todos os fluxos de UI. NS-TASK-003: ambiente de teste validado para os cenários executados; não equivale a prova de isolamento integral de todos os fluxos nem a autorização de publicação. NS-TEST-003 a 009 continuam a exigir cobertura própria. Próxima prioridade NS-TASK-004, segurança em ambiente isolado.

## Testes de ciclo de vida de pedidos web

Cinco novos testes unitários: estado inativo, deduplicação por módulo, atualização concorrente, invalidação e separação de ciclos de vida. Incluídos no job web. Execução ainda por confirmar. Não substituem teste funcional de mudança de sessão nem testes de autorização de servidor.

## NS-DEVOPS-003 — proteção adicional dos testes (2026-12-12)

Candidato: validação independente e estrita do alvo fictício e endpoints locais antes de importar o SDK; cinco testes unitários sem rede e dois testes de regras sobre revogação de associação e negação por omissão, apenas com dados sintéticos. Nenhuma regra Firebase alterada. Resultados desta alteração pendentes de CI. A autorização individual por aluno continua em auditoria P0; não publicar detalhes sensíveis neste repositório público.

## Estado PT e subscrições web

CI 48904331675: 18/18 unitários web e build aprovados; web-runtime, firestore e android concluídos com sucesso, android-runtime ainda em curso na verificação. Acrescentados quatro casos de estado PT por identidade; ainda sem resultado no novo commit. Teste funcional de troca de sessão, aprovação/revogação e carregamento de histórico por executar. Não substitui autorização de servidor.

## Política experimental de leitura individual (2026-12-12)

Seis testes de autorização em emulador descartável, usando dois alunos e dois estúdios fictícios. Regras experimentais carregadas apenas pela suite independente, após a suite de regressão existente em execução separada do emulador. Validação CI pendente. Não equivale à validação do portal atual ou de uma atualização de produção.

## CI 48906060329 e ajuste Android

Job firestore aprovado: 5/5 testes da configuração de alvo, 17/17 testes de regras existentes, 6/6 testes do protótipo de leitura individual. Job web aprovado. Android-runtime de 48905181522 e 48905398237 falhou ao resolver plugin org.gradle.toolchains.foojay-resolver-convention 1.0.0 antes de executar instrumentação. Candidato remove o resolvedor automático JDK apenas da branch sandbox; os jobs fornecem JAVA_HOME do JDK 21 e o módulo não declara toolchain. Nova execução por confirmar. Acrescentado teste sintético de separação de faturação (7.º do protótipo), ainda pendente.

## CI 48906296809 — 2026-12-12

SHA af31658391129f5d273d00dfec160e57fb75d598: cinco jobs concluídos com sucesso. Logs: web 22/22, guarda alvo 5/5, regras existentes 17/17, política experimental 7/7. Android-runtime aprovado. Candidato seguinte amplia os testes da política de leitura a cinco categorias e acrescenta dois casos, incluindo negação de escrita e dados sem associação. Resultados novos ainda pendentes. Não confundir a suite experimental com regras em produção.

## NS-TEST-009 — ensaio de recuperação sintética

Novo teste de exportação/importação do emulador Firestore entre duas instâncias descartáveis. Oito documentos fictícios em sete caminhos de coleção, comparação integral dos valores, IDs e contagens; preservação de hash PIN e strings de telefone. CI pendente. Não prova backup da produção, recuperação de Auth ou compatibilidade de uma migração real.

## CI 48953225141 — recuperação sintética aprovada

SHA a1a42c1fbf1d65679d888c2152911f2b91356821: cinco jobs aprovados. Logs confirmam 5/5 guardas, 17/17 regras existentes, 9/9 política experimental; exportação e importação em instâncias separadas e oito registos recuperados com valores e tipos coincidentes. Sem dados reais. Acrescentados seis testes de primitivas PIN no lado de confiança, sem rede; resultado do novo CI pendente.

## CI 48954799515 — 2026-12-12

Logs confirmam 6/6 primitivas PIN, 5/5 guardas, 17/17 regras existentes, 9/9 política experimental e recuperação de oito registos. Jobs web, firestore, web-runtime e android aprovados; android-runtime em curso na verificação. Quatro novos testes transacionais preparados para execução exclusivamente local, ainda sem resultado. Não representam autenticação integral.

## CI 48955290820 e candidato seguinte

Firestore aprovado: 5/5 guardas, 6/6 primitivas PIN, 17/17 regras existentes, 9/9 leitura experimental, 4/4 reserva transacional e recuperação de oito registos. Web, web-runtime e android aprovados. Android-runtime falhou antes de executar a app na resolução do plugin Compose 2.4.21. Candidato acrescenta cinco testes de associação e quatro testes de refrescamento de módulos, e repete uma vez o build de instrumentação somente perante falha de resolução de plugin. Resultado pendente. Não confundir protótipo com integração real.

## Candidato Android — refrescamentos de módulos

CI 48956148857: job web 26/26 e build aprovado; restantes jobs ainda em curso no momento da verificação. Cinco novos testes JUnit de agendamento Android: cache, dez eventos concorrentes, recuperação após falha, preservação de pedido pendente e módulos independentes. CI novo pendente. Não representa medição de consumo faturado nem teste de UI integral.

## CI 48956148857 e 48956426672 — evidência

Primeiro CI: cinco jobs aprovados, 26/26 unitários web e 46/46 Node no job firestore, incluindo 5/5 associação experimental. Segundo CI: web, firestore, web-runtime e android-runtime aprovados; android falhou antes de executar unitários devido a HTTP 429 Maven (nativeruntime-dist-compat 1.0.18). Não contar os cinco novos unitários Android como aprovados. Candidato seguinte amplia ensaio Auth+Firestore e acrescenta repetição única de build perante falha de resolução/429. Resultados pendentes.

## Extensão de autorização dos itens de plano

Quatro casos adicionais no protótipo independente: acesso herdado, consulta de dois planos próprios, negação de grupo misto, relação ausente/revogação e negação de escrita. CI pendente. Não demonstra compatibilidade com agrupamentos maiores nem valida a política completa.

## CI 48963420884 e 48963564061 — 2026-12-12

Logs confirmam recuperação Auth+Firestore, oito documentos e uma conta fictícia com UID e credenciais preservados. 48963420884: job android aprovou :app:testDebugUnitTest e build; 48963564061: job firestore aprovou 5/5 guardas, 6/6 primitivas PIN, 17/17 regras existentes, 13/13 leitura experimental, 4/4 reservas e 5/5 associações. Android desse último CI falhou duas vezes na resolução Compose 2.4.21; não é aprovação do CI integral. Novo benchmark de consultas com dois casos preparado, CI pendente. Não confundir contagens do emulador com consumo faturado.

## CI 48964168430 e candidato de carregamento diferido

Cinco jobs aprovados; benchmark confirmou 252/21 documentos, dois pedidos em ambos, e 252/0 documentos com dois/um pedidos para aluno sem planos. Recuperação Auth+Firestore aprovada. 26 testes web e 52 Node no job firestore, total 78 Node. Candidato acrescenta quatro testes de critérios de carregamento treino/avaliações web. Necessário testar em UI: lista sem carregamento, abertura de ficha, nova tentativa, relatório, cópia/atribuição e navegação entre alunos. Resultado pendente; não equiparar documentos a leituras faturadas.

## CI 48967347637 e candidato Android

Cinco jobs aprovados, 30/30 testes web e build confirmados. Candidato acrescenta três testes JUnit de disponibilidade do relatório (estado inicial, parcial, completo e perda de disponibilidade), adia avaliações da lista Android e carrega treino/avaliações na ficha. Necessário testar UI de abertura, falha/repetição e relatório, incluindo cópia/atribuição. Novo CI pendente.

## Candidato de navegação Android

CI 48968422526: android, web, web-runtime e firestore aprovados; android-runtime em curso na verificação. Quatro novos testes JUnit de seleção de aluno no treino: seleção explícita, reordenação, desaparecimento e lista vazia. Validação UI do atalho e seleção entre abas ainda pendente.

## CI 48969076966 e regressão funcional web

Cinco jobs aprovados, 82/82 testes Node e build/testes Android. Novo cenário Playwright na app real: autenticação PT pendente, aprovação previamente semeada apenas no emulador para outro PT, abertura de ficha, plano fictício, disponibilidade do botão PDF (não gera PDF), atalho treino e nova sessão pendente sem dados do PT anterior. Fixtures exclusivamente locais e bloqueio de rede não local mantido. CI pendente. Não comprova autorização de produção, contagens de consultas, relatório completo ou todos os fluxos.


- 2026-12-12 — NS-TASK-006/P0: CI 48997229991 do SHA 56c44df00da63f55cc14364b7c3983144d1687c8 concluiu cinco jobs com sucesso na reexecução. SHA bd1d40bc2e99067e30c6080f86cc54d0b3efb51c sem CI próprio: comparação direta, um commit à frente, zero atrás, cinco ficheiros exclusivamente Markdown autorizados; equivalência técnica, não execução CI nesse SHA. Novo cenário browser verifica conta PT fictícia rejeitada após sessões aprovadas, ausência de navegação e dados anteriores, e saída. CI próprio pendente. Não comprova autorização integral no servidor. Sem alterações funcionais, estéticas, regras ou dados reais.

- 2026-12-12 — CI 49017388811: cinco jobs aprovados, incluindo rejeição PT. Novo teste de relatório em duas sessões fictícias: janela real, identidade, ausência de nomes alheios, três secções, estado vazio de avaliações e assinatura PDF em memória. Sem artefactos persistidos; CI pendente. Não comprova conteúdo integral do PDF ou impressão nativa.

- 2026-12-13 — CI 49029556645: cinco jobs aprovados, incluindo relatório sintético. Candidato: dois testes de transição de disponibilidade independente durante refrescamento/falha/sucesso. Verificar no novo CI build, testes anteriores e navegação; a suite unitária não simula uma falha Firestore real. Sem alteração de dados ou produção.

- 2026-12-13 — NS-TASK-009: três casos unitários por plataforma para contagem de sessões próprias confirmadas não ausentes, exclusão de futuras/duplicadas/estranhas e sequência semanal. Validação CI e teste funcional do botão Conquistas (abrir, fechar, troca de perfil, dados parciais e carregamento explícito) pendentes. Não são medições faturadas.

- 2026-12-14 — NS-TASK-009: cinco jobs do CI 49110581710 aprovados. Adicionado cenário browser para Conquistas na Agenda, com duas contas PT fictícias e Vista Aluno; verificar oito medalhas, histórico vazio, estado expansível e reinicialização de contexto. Carregamento adicional testado se o botão estiver disponível. Execução pendente no novo SHA; não representa autorização integral nem teste do portal externo ou Android.

## 15 de dezembro de 2026 — NS-TASK-006 e 009

O [registo da intervenção](INTERVENCAO-2026-12-15.md) identifica o SHA de cada execução, os ficheiros e os resultados observados. Os testes locais sem rede passaram em ambiente sem credenciais externas. Os resultados da web, Android e Firebase Emulator estão discriminados por trabalho do CI.

| Área | Evidência | Limite |
|---|---|---|
| Abertura das medalhas | Navegador com dois treinadores fictícios e portal externo. Componente Compose na Agenda, fecho, reabertura e mudança de aluno e estúdio. | A instrumentação Compose monta o componente com dados fictícios. Não percorre todo o arranque da aplicação com contas reais. |
| Cálculo | Os mesmos limiares em React e Compose, incluindo registos alheios, progressão de carga, avaliações e feedback. Casos unitários para faltas, duplicados e sessões futuras. | Posição e legibilidade em todos os formatos de ecrã não verificadas. A contagem depende do histórico carregado. |
| Contas e acesso | Sessão do aluno, desativação no navegador, revogação individual, expiração e isolamento na política experimental. | Sem serviço de identidade implementado em produção. |
| Integridade | Alteração concorrente do PIN e divergências da ocupação com SDK Android e web. [Ensaio de restauro](RECUPERACAO-ISOLADA.md) separado. | Faltam operações concorrentes em maior escala, cobertura de falhas de rede e recuperação integral. |

### Portal do aluno e acesso autónomo

A [matriz de acesso autónomo](ACESSO-AUTONOMO.md) complementa os testes da política experimental. As provas locais exercitam expiração, consentimento e concorrência. O navegador e o emulador verificam que cada aluno só recebe os registos autorizados. Os testes utilizam exclusivamente números e identidades fictícios.

A verificação do portal inclui duas falhas provocadas no navegador de teste. Na primeira, verifica-se diretamente no emulador o estado da sessão anterior depois de interromper o pedido de saída ao serviço local. Na segunda, desliga-se também o SDK Firestore do dispositivo fictício. O teste exige a remoção dos dados da página, um aviso sobre a falta de confirmação remota e nova autenticação ao voltar a ligar. O trabalho web inspeciona ainda os ficheiros JavaScript gerados para detetar identificadores exclusivos do serviço de teste.

- 2026-12-15 — NS-TASK-006: novo cenário SDK web para agenda e reconexão. Consulta vazia inicialmente carregada; desativação da rede do SDK, submissão rejeitada, reconexão e verificação de documentos/ocupação/resposta semanal, nova tentativa, confirmação, cancelamento desatualizado recusado e cancelamento atualizado. A executar no CI; não equivale a teste de dois dispositivos independentes ou produção.

## 15 de dezembro de 2026 — agenda e reconexão

O [registo da agenda](AGENDA-CONCORRENCIA.md) associa a cada commit os testes e os resultados do GitHub Actions. O cenário web de reconexão introduzido em `13de0b3` passou no [CI 49565039769](https://github.com/pafm77/New-Shape-/actions/runs/49565039769). Os testes de dois contextos de navegador e os testes dos SDK do treinador têm identidades e objetivos distintos.

### Comparação local de decisões em `3d98d51`

Um ensaio pontual fora da aplicação comparou, linha a linha, os resultados de `bookingChanges.ts` e `BookingChanges.kt` com Node e Kotlin 2.4.21. Houve 23 051 resultados coincidentes, incluindo as recusas previstas. A comparação avalia a paridade das funções puras. A correção das transações e das permissões precisa dos testes separados nos emuladores.

| Componente | Combinações | Recusas coincidentes |
|---|---:|---:|
| Confirmar, desfazer ou remover | 7 203 | 6 890 |
| Seleção de horários do aluno ou indisponibilidade | 14 406 | 6 192 |
| Contador de lugares | 1 421 | 20 |
| Geração de três identificadores | 21 | 0 |

Para repetir a matriz, formar 49 possibilidades por marcação. Incluir a ausência do documento e o produto dos quatro estados, três valores da compensação (ausente, verdadeiro, falso), duas presenças (vazia, presente) e duas sessões. Usar cada par ordenado como estado apresentado e atual nas três ações do PT. Comparar a operação e a variação do contador, tratando a remoção confirmada como eliminação com variação −1.

Para o aluno, usar os mesmos pares como dois registos de identificadores distintos, ignorar ausências e apresentar a lista pela ordem inversa. Comparar o novo estado, as remoções, as indicações de cancelamento e as adições. Usar seleção vazia, cada sessão isolada, ambas pela ordem inversa, uma terceira sessão e indisponibilidade sem seleção. Para o contador, variar o valor observado de −1 a 201 e a variação de −3 a 3. Para os identificadores, variar de 0 a 20 os documentos existentes, com nomes `old-0`, `old-1` e seguintes em ordem inversa. Esta matriz foi executada em memória, sem operações Firestore.

## 15 de dezembro de 2026 — decisões da semana em dois dispositivos

A [intervenção no portal](ESCRITAS-PORTAL.md) separa a validação da decisão, a autorização no emulador e a utilização da aplicação. Para repetir os ensaios sem rede na raiz do repositório, usar Node 22 atualizado ou Node 24, sem credenciais externas.

```sh
node --experimental-strip-types --test web/tests/*.test.mjs scripts/check-android-build.test.cjs scripts/firestore-test-target.test.cjs security/pin-verification-prototype.test.cjs security/student-access-emulator.test.cjs
```

O último ensaio local passou os 98 testes Node. Inclui os sete testes de compilação simulada com substitutos locais de Gradle e da espera. Estes cobrem o sucesso imediato, a falha de compilação, a mudança de erro e a recuperação ou persistência de dois erros de dependências. A compilação real e o dispositivo virtual são trabalhos independentes no GitHub Actions.

Em `web/tests/student-week-service.test.mjs`, cada um dos dois horários admite cinco estados da marcação e quatro situações do contador. Exclui-se a combinação de confirmação com ocupação zero. Cruzam-se as 19 possibilidades de cada horário com cinco decisões do aluno, três estados da resposta guardada e duas indicações de disponibilidade no ecrã.

| Resultado em memória | Casos |
|---|---:|
| Aceite com escrita | 5 565 |
| Aceite sem alteração | 489 |
| Recusado sem escrita | 4 776 |
| Total | 10 830 |

A matriz verifica a decisão, as operações, as marcações ativas, os identificadores conservados, a disponibilidade e a ocupação final. Cada combinação usa uma nova cópia dos registos fictícios. A medição de [11 ações individuais](FIREBASE.md) permite identificar o custo em operações de cada percurso. Estes testes não simulam as repetições automáticas do SDK nem a faturação do Firestore.

Antes da respetiva correção, falharam os testes da última vaga e do pedido enviado com a disponibilidade antiga. A nova seleção após atualização continua a ser aceite. A verificação de integração usa o projeto descartável `demo-new-shape` e as etapas de `.github/workflows/new-shape-isolated.yml`. O teste do navegador separa os contextos dos dois dispositivos do aluno e a sessão do treinador. O teste instrumentado Android cobre o repositório do treinador no modo de pré-visualização do aluno.

### Pesquisa e semana de treino ao domingo

Os testes de `BookingSelectionTest.kt` e `booking-selection.test.mjs` usam fichas fictícias com acentos, números separados por espaços, pesquisas sem resultados e seleções que deixaram de estar visíveis. Os três testes de cada plataforma passaram em `Europe/Lisbon`, `Atlantic/Azores`, `Europe/London` e `UTC`. As repetições em fusos diferentes não são somadas aos totais de 98 testes Node e 12 JUnit.

Para as semanas, a amostra inclui os domingos 29 de março e 25 de outubro de 2026, 3 de janeiro de 2027 e 31 de dezembro de 2028. Em cada caso verifica a semana do treinador, a semana seguinte para o aluno, o caso sem oferta futura, uma publicação posterior e os seis dias anteriores. O ensaio cobre as funções de decisão. A passagem pela meia-noite foi testada separadamente no portal web. A transição com a aplicação Android aberta continua por verificar no dispositivo.

### Ensaios adicionais de interface e de sessão

Em Chromium local, a 390 e 1 280 píxeis de largura, compilámos os componentes React com esbuild em memória. Substituímos o acesso à base de dados por um adaptador que recusa operações e intercetámos o tráfego do navegador. Estes ensaios temporários usaram formulários reais e registos fictícios. Não integram a contagem dos testes automáticos.

- Na pesquisa das marcações de grupo e no formulário de treino personalizado, começar com a primeira ficha selecionada. Procurar a segunda ficha pelo nome sem acentos e por um segmento do telefone com espaços. Procurar uma ficha inativa e uma expressão inexistente. Nenhuma das duas pesquisas pode selecionar alguém. Voltar à segunda ficha e validar os filtros de estado. Confirmar no formulário privado que o botão fica inativo sem resultados e que só a segunda ficha chega à função de submissão. Passaram os quatro ensaios.
- No portal do aluno, abrir a agenda às 23 h 59 min 30 s de sábado, 28 de março de 2026, no fuso de Lisboa. Avançar o relógio de ensaio 40 segundos. Repetir com a semana seguinte publicada e por publicar. Confirmar que aparece a semana seguinte ou a indicação de indisponibilidade de horários, abrir as conquistas e consultar a marcação anterior com a semana de origem. Passaram os quatro ensaios.
- Com a função de criação de avisos de `f33a459` e um adaptador Firestore em memória, testar uma gravação válida, um autor incorreto, a perda de sessão antes da leitura, a troca de conta durante a leitura, um documento já existente, uma falha de ligação e um título vazio. A primeira gravou um documento com duração de um dia. As outras seis terminaram sem gravar. A política do emulador é validada separadamente.

Executámos também os mesmos dois ensaios de interface sobre o código de `0d9e31a`, com os mesmos dados e dependências. A pesquisa no formulário privado manteve a primeira ficha quando devia ter selecionado a segunda. No teste de sábado para domingo, o portal não apresentou a semana seguinte dentro dos quatro segundos após o avanço do relógio. A repetição em `f33a459` passou nos dois tamanhos de ecrã, nas duas vistas de pesquisa e nas duas situações de publicação da agenda.

## 21 de dezembro de 2026 — verificação local

- A bateria Node passou 124 testes, incluindo 24 de recuperação. A verificação de tipos da web, a compilação Vite e o exercício em Chromium com dois contextos de treinador passaram. Duas tentativas concorrentes para o mesmo aluno e horário produziram uma confirmação. O aviso do Vite sobre blocos superiores a 500 kB mantém-se.
- Nos emuladores locais, os 79 testes passaram novamente após a reposição da máquina. Incluem 17 testes das regras, 45 das políticas de acesso, 4 das tentativas de PIN, 11 do vínculo do aluno e 2 das consultas de treino. O procedimento e os resultados das importações novas estão em [RECUPERACAO-ISOLADA.md](RECUPERACAO-ISOLADA.md). O Firestore usou a porta de loopback 18085 numa cópia temporária porque 8085 estava reservada. Auth usou 9099. O destino no projeto manteve-se inalterado.
- Android voltou a passar os 42 testes da JVM, distribuídos por 11 classes, sem falhas, erros ou omissões. Uma repetição anterior ficou interrompida durante a transferência de uma dependência. O espelho oficial do Maven Central em `storage.googleapis.com` permitiu concluir o Gradle na cópia temporária com JDK 21, sem alterar a configuração do projeto.
- `assembleDebug` e `assembleDebugAndroidTest` concluíram. Os ficheiros em `app/src` da cópia de compilação coincidiram com os do diretório de trabalho. O `apksigner` validou ambas as assinaturas. O `aapt2` confirmou os pacotes `com.aistudio.newshape.kxmpzq.sandbox` e `com.aistudio.newshape.kxmpzq.sandbox.test`. No manifesto empacotado da aplicação confirmou-se `SandboxApplication`, a depuração ativa, cópia de segurança automática desativada, configuração de segurança de rede declarada e ausência do fornecedor de inicialização automática do Firebase.

### Ensaios complementares anteriores à reposição da máquina

Foram executados em JVM, com JDK 21, JUnit, `RobolectricTestRunner` e `@Config(sdk = [36])`, dois métodos de `SandboxFirebaseInstrumentedTest.kt` e dois de `StudentHomeAchievementsTest.kt`. Cobriram erros aninhados, Auth, PIN, avisos e agenda do treinador, bem como o isolamento dos perfis e os limiares das medalhas. A cópia temporária do ensaio Firebase usou `LooperMode.INSTRUMENTATION_TEST` e apenas os emuladores locais, substituindo 10.0.2.2 por 127.0.0.1 e 8085 por 18085. A primeira execução conjunta detetou uma inicialização repetida do Firebase. Os ensaios passaram em processos separados, mantendo as verificações.

Dois cenários temporários de Compose avançaram o relógio de Lisboa um minuto a partir de sábado, 28 de março de 2026, às 23h59m40s. Num cenário, a semana seguinte estava publicada. No outro, só ficou disponível após a passagem para domingo. Os dois passaram. Estes seis ensaios adicionais não entram no total de 42 testes.

Falta executar os APK num dispositivo Android virtual com KVM. A execução em JVM não comprova instalação, arranque e interação num dispositivo. A referência publicada anteriormente no GitHub não inclui estas alterações locais.

## NS-TASK-006 — Android 14 e 17, 21 de dezembro de 2026

Na branch `development/new-shape-2`, o [CI 50780482364](https://github.com/pafm77/New-Shape-/actions/runs/50780482364) da base `8399a95971c316945f59fd2e51687e8a040e9968` passou os cinco trabalhos, incluindo quatro testes num dispositivo virtual Android 14. A nova matriz de `.github/workflows/new-shape-isolated.yml` mantém esse dispositivo e acrescenta Android 17. Cada executor confirma no sistema arrancado a versão e a API esperadas (14/34 ou 17/37). Os testes continuam restritos à aplicação de teste e aos emuladores locais com dados fictícios.

No Android 17, `scripts/android-emulator-smoke.sh` instala a versão de teste de `227318beec4794ec6ee186d892ef35575da57bf5`. O teste `app/src/androidTest/java/com/example/SandboxUpdateTest.kt` abre a atividade principal, entra com um treinador fictício e verifica o ecrã de aprovação pendente. Após instalar o novo APK com `adb install -r`, o teste abre a aplicação noutro processo e exige a mesma conta e o mesmo estado sem voltar a iniciar sessão. As duas fases têm de passar. Seguem-se os ensaios de autenticação, agenda e conquistas do aluno.

Os dois APK usam o mesmo identificador de teste, a chave de depuração desse executor e o mesmo código de versão. O ensaio cobre a substituição direta de APK no dispositivo virtual. Não comprova uma atualização distribuída pela loja, a assinatura dos APK em circulação ou o comportamento de todos os aparelhos físicos. Sem alteração do código da aplicação, das permissões do projeto ou da publicação. Custo adicional previsto de 0 € com executores públicos padrão.

No [ensaio 50786673767](https://github.com/pafm77/New-Shape-/actions/runs/50786673767) de `9e99b6247b65c5cdf303ee1d31daa7cc03afa140`, os dois APK passaram a inspeção do manifesto. Os quatro testes Android 14 passaram. O dispositivo Android 17 ficou offline antes de concluir o arranque, sem instalar a app. O perfil genérico indicava 64 MB de memória para a máquina virtual Dalvik. A causa não ficou comprovada. A repetição usa o perfil Pixel 6 com 4 GB de RAM, dois núcleos e 512 MB para a máquina virtual. O workflow tenta restabelecer a ligação a um emulador offline durante o arranque e interrompe o ensaio se não confirmar a versão do sistema.

No [ensaio 50789098419](https://github.com/pafm77/New-Shape-/actions/runs/50789098419) de `b11f4c1`, o Pixel 6 virtual arrancou e confirmou Android 17 e API 37. O instalador recusou o primeiro APK por falta de espaço interno. A matriz reserva agora 6 GiB para a partição de dados do dispositivo Android 17 e regista o espaço antes da instalação. O outro executor não obteve o plugin do Kotlin para repetir o Android 14.

No [ensaio 50844186043](https://github.com/pafm77/New-Shape-/actions/runs/50844186043) de `32a80ab`, o Android 14 voltou a passar os quatro testes. O Android 17 tinha mais de 5 milhões de KiB disponíveis. A instalação por transmissão foi interrompida pelo serviço de pacotes, antes dos testes. Em `scripts/android-emulator-smoke.sh`, o Android 17 passa a copiar primeiro os APK com `--no-streaming`. Depois de confirmar o isolamento da rede, o serviço ADB volta ao utilizador normal do dispositivo. O ensaio exige o mesmo arranque do sistema e valida as duas fases de atualização e os quatro testes diretamente sobre a instalação atualizada. Foram verificados em separado oito cenários simulados do script, incluindo interrupções e contagem incorreta de testes.

No [ensaio 50846234048](https://github.com/pafm77/New-Shape-/actions/runs/50846234048) de `133a31d`, o serviço de definições do sistema Android 17 estava indisponível antes da instalação. O ensaio passa a usar a imagem oficial AOSP de API 37.0 sem Google Play Services. Com a mesma configuração de ADB do Android 14, o programa exige duas respostas consecutivas do gestor de pacotes e volta a verificar o isolamento de rede antes de instalar. Mantêm-se o teste da sessão em duas fases e as quatro verificações funcionais. A cobertura não inclui funcionalidades que dependam de Google Play Services.

No [ensaio 50848487588](https://github.com/pafm77/New-Shape-/actions/runs/50848487588) de `ece41a0`, o Android 17 AOSP aceitou os dois APK, a sessão fictícia foi validada antes da atualização e a substituição sem desinstalar teve êxito. A verificação a seguir falhou sem indicar a causa. Em `SandboxUpdateTest.kt` a sessão permanece aberta até ao fim do ensaio em vez de terminar imediatamente após a verificação. Em `scripts/android-emulator-smoke.sh`, os dois testes de Firebase e agenda e os dois de conquistas passam a correr separadamente mesmo que a verificação da sessão após a atualização falhe. Qualquer falha reprova o trabalho. O diagnóstico limita-se a etapas, categorias de erro e localizações no código.

No [ensaio 50850751200](https://github.com/pafm77/New-Shape-/actions/runs/50850751200) de `59b866e` o instalador concluiu a atualização. A instrumentação foi interrompida e o serviço ActivityManager estava indisponível cerca de 90 segundos após o arranque do emulador. O resultado não permite concluir que a sessão se perdeu. A matriz de Android 17 passa a usar a imagem AOSP 37.2, o motor gráfico SwiftShader e a confirmar a estabilidade do processo do sistema e dos serviços de atividades e instalação para além desse intervalo. Mantêm-se o isolamento, as duas fases e as quatro verificações obrigatórias.

O [ensaio 50853025158](https://github.com/pafm77/New-Shape-/actions/runs/50853025158) de `a40f409` confirmou a instalação por cima da anterior, mas a ligação ao serviço de atividades do dispositivo virtual caiu logo a seguir. A matriz em `.github/workflows/new-shape-isolated.yml` usa dois dispositivos Android 17 independentes para separar a instalação de raiz da atualização. Em `scripts/android-emulator-smoke.sh`, a app anterior é fechada antes da substituição e conserva os dados. Antes de testar verificam-se os serviços e o isolamento de rede. Uma falha após a substituição não apaga o resultado do dispositivo limpo. O teste da atualização só passa se mantiver a conta e o nível de acesso sem novo início de sessão. O teste de raiz exige uma nova entrada e ambos exigem os quatro testes funcionais.

No [ensaio 50855171032](https://github.com/pafm77/New-Shape-/actions/runs/50855171032) de `0695da5`, o Android 17 aceitou a instalação de raiz e a atualização sobre `227318b`. A conta de teste manteve a sessão e a aprovação pendente após a atualização. Ambos os dispositivos passaram os dois ensaios de Firebase e marcações. Nos dois, o Android registou reinícios de serviços e interrompeu a instrumentação das conquistas com `INSTRUMENTATION_ABORTED`. O registo disponível não indica qual o processo que recebeu o sinal 6. Os restantes cinco trabalhos passaram.

Para isolar a interrupção, o emulador Android 17 de `.github/workflows/new-shape-isolated.yml` usa o modo gráfico sem Vulkan. Em `scripts/android-emulator-smoke.sh`, cada método de `StudentHomeAchievementsTest` corre num processo de instrumentação separado, com verificação dos serviços e do isolamento de rede entre ensaios. Exigem-se os dois resultados individuais. Nenhuma falha é repetida ou anulada por um êxito posterior. A verificação local do script passou 20 cenários simulados, incluindo interrupção, falha individual e número errado de testes. As verificações em dispositivo virtual são independentes dessas simulações.
