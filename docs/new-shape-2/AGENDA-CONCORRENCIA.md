# Marcações, ocupação e recuperação de ligação

**15 de dezembro de 2026 · NS-TASK-004, 005, 006 e 008**

Branch `development/new-shape-2` do repositório `pafm77/New-Shape-`. Base de trabalho `3a5c96d16792c32414fd30cb553fe7bb25475425`. Toda a validação de dados usou o projeto fictício `demo-new-shape` em emuladores descartáveis.

## Critérios e comportamento

| Situação | Comportamento verificado pelos testes |
|---|---|
| O PT confirma duas vezes ou desfaz a confirmação em simultâneo | O repositório relê a marcação e a ocupação na transação. Só a primeira mudança de estado altera o total. Uma duplicação no mesmo pedido conta uma vez. |
| A seleção do PT está desatualizada | Uma divergência de aluno, estúdio, horário, semana, pedido ou presença impede a operação. O teste com dois documentos verifica que o pedido válido do mesmo conjunto fica intacto. |
| Duas reservas confirmadas saem do mesmo horário | Cada remoção desconta uma vaga. Repetir uma remoção já aplicada não altera a contagem. |
| Troca de horário | A operação valida a origem e o destino. Uma confirmação transferida desconta uma vaga na origem e ocupa uma no destino. Na mesma semana mantém o identificador. Entre semanas mantém o procedimento existente de criar a marcação de destino e retirar a anterior numa única operação, pois a semana do documento é imutável. |
| Marcação manual ou promoção da lista de espera | A operação consulta a semana do aluno e rejeita uma marcação ativa no mesmo horário. A promoção compara a entrada que o PT viu com a que ainda existe. Duas tentativas simultâneas produziram uma confirmação por cenário. Continua disponível a opção do PT de marcar um lugar extra. |
| Dois dispositivos do mesmo aluno | Dois contextos independentes do navegador, um com ecrã móvel, entram com o mesmo PIN fictício. Os pedidos simultâneos produzem uma marcação pendente. Um dispositivo indica indisponibilidade, o outro repete, volta a marcar e a resposta desaparece. O segundo dispositivo cancela o pedido. |
| Falha de rede | A consulta semanal exige resposta do servidor. O teste desliga o SDK depois de aquecer a cache, exige rejeição e verifica a semana, resposta e ocupação ao restabelecer a ligação. A nova tentativa cria um pedido. Após confirmação, um cancelamento com a versão anterior falha e o atualizado mantém o ID. |

O teste de dois dispositivos chama os métodos do repositório na sessão do portal após a entrada pela interface. Os ensaios diretos dos SDK de treinador usam uma conta proprietária fictícia. A execução Android nativa usa a aplicação de teste do treinador. A simulação de ecrã móvel no navegador não demonstra autenticação autónoma na aplicação Android nativa.

### Compatibilidade e integridade

- As ações de confirmação, remoção, reposição e indisponibilidade releem os documentos relevantes na transação. Num pedido com várias operações, o repositório agrega a variação por horário. Evita regravar a mesma resposta e contadores sem alteração. Horários antigos sem contador mantêm a reconciliação existente com o servidor.
- Para novas marcações, os dois clientes calculam o mesmo primeiro identificador a partir do estúdio, semana, aluno, identificadores ordenados da semana e posição. O prefixo `ns2_` e o resumo SHA-256 tornam concorrentes as tentativas de acrescentar documentos sobre o mesmo estado. A autorização continua a depender da sessão e das permissões. Nenhuma migração de identificadores existentes foi executada.
- O campo opcional `makeup` distingue uma compensação. As cópias antigas sem esse campo continuam aceites. Os testes cobrem a alteração depois de a marcação ter sido apresentada e a reposição dos valores verdadeiro e falso após desfazer a confirmação de um cancelamento.
- A política do portal é construída em memória para o emulador. Nos testes de resposta semanal, só o aluno autorizado pode iniciar a resposta da sua semana. A indisponibilidade não deve remover marcações de horários privados.
- O diagnóstico Android do repositório inclui apenas o tipo de operação e o código de erro normalizado. As anotações de falha dos testes unitários aceitam apenas nomes simples de classes e métodos do projeto. Um ensaio com XML sintético verificou a exclusão de textos de erros, nomes parametrizados e resultados de testes aprovados.

## Medição de Firestore

A consulta anterior carregava as marcações do aluno para filtrar a semana no dispositivo. A consulta nova inclui `clientId` e `weekKey` no servidor. O ensaio em `web/tests/sdk-smoke.ts` usa dois documentos por semana e confirma que os identificadores selecionados por ambos os métodos coincidem.

| Conjunto fictício | Consulta por aluno | Consulta por aluno e semana | Diferença |
|---|---:|---:|---:|
| 12 semanas, uma semana selecionada | 24 | 2 | 22 documentos a menos |

O resultado aplica-se aos documentos devolvidos por essa consulta. O total de operações depende também das leituras de confirmação, permissões, tentativas repetidas e subscrições. A marcação manual e a promoção passaram a ler o estado do servidor antes de escrever. A redução global pretendida de 50% a 80% continua por demonstrar.

## Provas locais

- 75 testes Node aprovados com as suites de `web/tests/*.test.mjs`, proteção do destino, protótipo de verificação do PIN e serviço de acesso local. A verificação da compensação falhou antes da correção e passou depois.
- TypeScript sem emissão, incluindo o cenário SDK web. Compilação Vite aprovada. A inspeção dos 26 ficheiros JavaScript gerados não encontrou as referências pesquisadas ao serviço privilegiado.
- Compilação local das classes de dados, dos testes selecionados e do teste instrumentado com Kotlin 2.4.21 e um `BuildConfig.DEBUG` temporário fora do repositório. Nove testes JUnit passaram nas classes `BookingChangesTest` e `FirestoreDiagnosticTest`. A compilação Gradle completa do APK de teste e a execução no Android ficaram a cargo do CI.
- O inventário local de recuperação encontrou 21 subcoleções nomeadas e 28 documentos principais. O [procedimento de recuperação](RECUPERACAO-ISOLADA.md) identifica separadamente os registos de controlo e a conta Auth.

## GitHub Actions

Cada execução inclui os trabalhos `web`, `web-runtime`, `firestore`, `android` e `android-runtime`.

| Commit | Execução | Resultado |
|---|---|---|
| `3421775` | [49545416543](https://github.com/pafm77/New-Shape-/actions/runs/49545416543) | Passaram os dois trabalhos web e Firestore. Falharam os testes unitários Android e a preparação do dispositivo. |
| `ebb5e67` | [49546497516](https://github.com/pafm77/New-Shape-/actions/runs/49546497516) | Quatro trabalhos aprovados, incluindo o dispositivo Android. O trabalho de compilação foi interrompido por HTTP 429 na resolução de dependências. |
| `f0217da` | [49547326681](https://github.com/pafm77/New-Shape-/actions/runs/49547326681) | Cinco aprovados. O erro do teste unitário foi reproduzido localmente. A classe de erros do Firebase depende de uma API Android, pelo que o teste correspondente passou a correr no dispositivo virtual. |
| `1a668e4` | [49548399629](https://github.com/pafm77/New-Shape-/actions/runs/49548399629) | Cinco aprovados, incluindo trocas, lista de espera e marcações manuais nas duas plataformas. |
| `13de0b3` | [49565039769](https://github.com/pafm77/New-Shape-/actions/runs/49565039769) | Cinco aprovados. O novo teste de reconexão web encontrado no remoto foi preservado ao retomar o trabalho. |
| `3d98d51` | [49607551337](https://github.com/pafm77/New-Shape-/actions/runs/49607551337) | Cinco aprovados. Passaram a reconexão Android, a proteção de horários privados, a reposição da compensação nas duas plataformas, a política de resposta semanal e a recuperação ampliada. |

A execução de `3d98d51` também voltou a verificar a abertura das conquistas na página inicial, a progressão das oito medalhas e a separação entre perfis. A [comparação local das duas plataformas](TESTS.md) encontrou os mesmos resultados nas 23 051 combinações analisadas.

O GitHub assinalou a descontinuação de Node 20 para uma ação do workflow já executada em Node 24. A compilação local do repositório Android assinalou uma verificação de nulidade redundante. As verificações terminaram com sucesso.

## Isolamento e trabalho pendente

A referência de `main` permaneceu em `b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe`. Verificámos o SHA remoto da branch de desenvolvimento antes de cada envio. A integração de `13de0b3` fez avançar a referência local sem reescrever o histórico. A consulta de publicações pela API do GitHub devolveu uma lista vazia para a branch de desenvolvimento. Mantiveram-se o bloqueio de publicação automática da Vercel, as regras de produção, a configuração Firebase e o tema. O ajuste no ecrã inicial do PT limita-se a passar para o serviço a marcação que o treinador viu.

**Custo adicional contratado de 0 €**. Sem serviços novos, ativação de faturação, dados reais, credenciais de produção ou publicação.

1. Ensaiar mudanças simultâneas de disponibilidade, de sessões privadas e de associação entre aluno e dispositivo. A consulta semanal precede a transação. Esta relê os registos conhecidos, mas não abrange automaticamente todos os documentos que outro processo possa criar entretanto. Os testes cobrem as sequências descritas acima.
2. Medir leituras e escritas do percurso completo, incluindo mudanças de semana, subscrições, reconciliação de horários antigos e tentativas após perda de ligação. Comparar as mesmas ações em históricos de dimensões diferentes.
3. Completar a validação de permissões de escrita e de recuperação de identidade. O acesso autónomo continua a depender de uma solução de confiança que permita verificar o telemóvel a custo adicional zero. O ensaio de recuperação de dados fictícios deixa em aberto a viabilidade da cópia integral real.
4. Manter a versão candidata pendente e a publicação bloqueada. Só o proprietário pode autorizar uma publicação.

## Ficheiros por commit

- [3421775](https://github.com/pafm77/New-Shape-/commit/34217757fa62565b457057c8195b312dfa10bf88) alterou `.github/workflows/new-shape-isolated.yml`, `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/BookingChanges.kt`, `app/src/main/java/com/example/data/FirestoreErrorHandler.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `app/src/test/java/com/example/BookingChangesTest.kt`, `app/src/test/java/com/example/FirestoreDiagnosticTest.kt`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/tests/booking-changes.test.mjs`, `web/tests/sdk-smoke.ts`.

- [ebb5e67](https://github.com/pafm77/New-Shape-/commit/ebb5e67e98b4b10a3e637ab66a699dfeb864056f) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/BookingChanges.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `app/src/main/java/com/example/ui/NewShapeViewModel.kt`, `app/src/test/java/com/example/BookingChangesTest.kt`, `security/student-access-sandbox-rules.cjs`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/tests/booking-changes.test.mjs`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`, `web/tests/pt-browser-fixtures.mjs`, `web/tests/sdk-smoke.ts`.

- [f0217da](https://github.com/pafm77/New-Shape-/commit/f0217da0c3dd6bde615188de728dca0dc15b7a27) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/test/java/com/example/FirestoreDiagnosticTest.kt`, `scripts/check-android-build.sh`.

- [1a668e4](https://github.com/pafm77/New-Shape-/commit/1a668e4a99ae5283978c7a9af792f3f4bad617a6) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `web/src/components/PtHomeSection.tsx`, `web/src/services/firestoreRepository.ts`, `web/tests/sdk-smoke.ts`.

- [13de0b3](https://github.com/pafm77/New-Shape-/commit/13de0b3f4501dcd43200d2fe48b3edf45af77d6d) alterou `docs/new-shape-2/CHANGELOG.md`, `docs/new-shape-2/TASKS.md`, `docs/new-shape-2/TESTS.md`, `web/tests/sdk-smoke.ts`.

- [3d98d51](https://github.com/pafm77/New-Shape-/commit/3d98d517d69303f8426eac9e81048fe288771557) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/BookingChanges.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `app/src/main/java/com/example/data/model/StudioModels.kt`, `app/src/test/java/com/example/BookingChangesTest.kt`, `scripts/synthetic-recovery.cjs`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/src/types/studio.ts`, `web/tests/booking-changes.test.mjs`, `web/tests/sdk-smoke.ts`.

O registo documental seguinte atualiza `AGENDA-CONCORRENCIA.md`, `CHANGELOG.md`, `FIREBASE.md`, `RECUPERACAO-ISOLADA.md`, `SECURITY.md`, `TASKS.md` e `TESTS.md` em `docs/new-shape-2/`.

## 16 de dezembro de 2026 — duas mudanças para o mesmo horário

No ensaio inicial foi possível levar duas marcações antigas do mesmo aluno, com identificadores diferentes, para o mesmo horário. A consulta anterior à transação podia ver o destino livre nas duas sessões.

Na web e em Android, o treinador consulta a semana do aluno no destino. A transação volta a ler a origem, as restantes referências encontradas e o primeiro identificador que seria usado para inserir uma marcação nova. Mantém esta última leitura mesmo se uma mudança conservar o identificador antigo. Verifica as relações, o horário, a capacidade e os contadores antes de gravar. Uma confirmação concorrente para o mesmo aluno e horário impede a segunda alteração. Verificar também que uma promoção recusada conserva a entrada na lista de espera, que se pode substituir uma marcação cancelada e que um cancelamento parcial preserva as outras marcações.

A proteção abrange as formas de escrita suportadas nas duas aplicações. Uma operação externa que invente identificadores fora deste protocolo não fica coberta. O número de leituras cresce com a quantidade de registos do aluno naquela semana.

## 21 de dezembro de 2026 — pedidos repetidos do treinador

Durante uma gravação, cada instância distingue a sessão autenticada, o aluno, a semana, o destino, a operação e os dados da marcação ou da entrada de espera que identificam a versão de origem. Uma repetição idêntica em curso é recusada antes da consulta. O bloqueio termina em `finally`, incluindo quando há erro. Uma tentativa seguinte volta a consultar o servidor. Abrange marcação manual, promoção da lista de espera, mudança e troca.

Os testes de `BookingChangesTest.kt` e `booking-changes.test.mjs` cobrem o controlo local. As verificações em `sdk-smoke.ts` e `SandboxFirebaseInstrumentedTest.kt` exercitam a agenda com o SDK. Em sessões distintas é a transação que resolve o conflito. A medição local está em [FIREBASE.md](FIREBASE.md).
