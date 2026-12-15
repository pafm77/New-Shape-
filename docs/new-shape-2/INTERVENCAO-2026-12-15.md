# Desenvolvimento de 14 e 15 de dezembro de 2026

**Estado em 15 de dezembro** — Em validação isolada. A versão candidata continua dependente de autorização individual eficaz no servidor e de recuperação integral demonstrada. A referência de 28 de dezembro é indicativa.

O [CI 49486137568](https://github.com/pafm77/New-Shape-/actions/runs/49486137568) concluiu com sucesso as cinco verificações do commit técnico `1d3a444a10fc62626f76408e6b946ea67f084936`. Esta intervenção reúne 18 commits técnicos sobre os 37 iniciais e um commit de documentação. Consulte também o [procedimento de recuperação](RECUPERACAO-ISOLADA.md) e o [seguimento do acesso autónomo](ACESSO-AUTONOMO.md).

## Âmbito e isolamento

A revisão inicial de `AGENTS.md`, dos 11 documentos existentes e do histórico confirmou 37 commits de desenvolvimento. O topo remoto era `0c7c4d389acac8d7d6a4212d0fc2b1b6ae3aaeba` com o [CI 49367397241](https://github.com/pafm77/New-Shape-/actions/runs/49367397241) aprovado. Depois da interrupção do ambiente, o topo local e o remoto coincidiam em `abbf948`. Não foram encontradas alterações concorrentes nesse intervalo.

- Destino exclusivo de cada envio em `pafm77/New-Shape-` foi `development/new-shape-2`. Verificámos o SHA remoto, a ascendência e a proteção da Vercel antes do envio. Sem integração na `main`, sem envio forçado e sem publicação.
- A referência observada de `main` manteve-se em `b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe`. Não mudou nenhum dos ficheiros `firestore.rules`, `firebase.json` e `vercel.json`. A configuração Git da Vercel mantém desativada a publicação automática deste ramo. A consulta de deployments no GitHub não devolveu registos para a branch. O painel da Vercel não foi verificado diretamente.
- A aplicação de desenvolvimento usa apenas o projeto fictício `demo-new-shape`. No Android, o APK tem identificador de teste, validação do manifesto e bloqueio de comunicações externas no dispositivo virtual. A web usa memória local, origens locais e verificação de tráfego nos cenários de navegador. Não iniciar sessão no Firebase real para estes testes.
- Custo adicional contratado de **0 €**. Sem ativação de faturação, aquisição de créditos ou serviços. A medição sintética não permite prever encargos reais.
- Tema, logótipo, tipografia, cores e menus mantidos. Sem alterações às quatro propostas excluídas. O inventário não identifica outra funcionalidade retirada com aprovação explícita de reposição.

## Trabalho técnico

| Tarefa | Alteração e critério |
|---|---|
| NS-TASK-003 e 006 | Mantidos os controlos de isolamento. A suite de regras usa endereços fictícios. No ensaio a comparação privilegiada recebe um alias apenas em memória. A suite falha se deixar de identificar uma única comparação. A guarda também recusa três fontes de credenciais externas. |
| NS-TASK-004 | Na web, a seleção guardada não confirma a sessão. A confirmação fica associada ao utilizador, estúdio, aluno e estado do PIN. A mudança de contexto limpa os dados, incluindo o estado de desfazer. O navegador testa o PIN incorreto, o correto, a reabertura e a desativação seguida de reativação. |
| NS-TASK-004 | No Android, só se inicia o modelo com os dados do estúdio após confirmação de acesso. A mudança de conta ou perda de autorização limpa o modelo. A seleção do aluno exige a ficha ativa e a versão confirmada do PIN. A pré-visualização iniciada pelo treinador permanece separada. |
| NS-TASK-004 | As duas aplicações comparam o valor anterior antes da atualização transacional do PIN. Preservado o formato existente, incluindo zeros iniciais. As provas usam valores inventados. Não se alterou qualquer registo real. |
| NS-TASK-004 | A política experimental testa leituras individuais e criação de feedback com plano atribuído, sem permitir a edição ou eliminação pelo aluno. A revogação individual e a expiração conjunta de sessões são ensaiadas com dados sintéticos. Apenas o protótipo conhece a versão de acesso opcional. A ausência do campo representa a versão inicial. |
| NS-TASK-004 e 005 | A ocupação de uma sessão só é corrigida após divergência persistente, contagem agregada no servidor e comparação transacional do valor observado. Os testes cobrem contagem alterada em paralelo, marcações pendentes e estado já correto. A agregação e a transação não são uma operação única. Medir a frequência e o custo de divergências antes de generalizar. |
| NS-TASK-005 | Separação de planos, cargas e feedback. O registo da carga e o histórico são gravados no mesmo lote. Uma alteração de feedback não obriga a ler novamente o catálogo e os planos. O cálculo da evolução para medalhas percorre as cargas uma vez por atualização. |
| NS-TASK-008 | [Procedimento de recuperação isolada](RECUPERACAO-ISOLADA.md) para Auth e Firestore, com prova de identidade, credenciais fictícias e controlo de acessos. |
| NS-TASK-009 | O aluno abre e fecha Conquistas na Agenda e mantém o acesso na Avaliação. O histórico complementar é solicitado pelo aluno. O aviso de histórico parcial mantém-se. O cálculo não persiste medalhas nem inicia uma consulta de todo o histórico por defeito. |

## Medições reproduzíveis

| Cenário | Antes | Depois | Interpretação |
|---|---:|---:|---|
| Dados complementares das medalhas no portal web | 30 documentos | 9 documentos | 70% menos documentos devolvidos nesta amostra. Os 4 registos de cargas, 3 de feedback e 2 avaliações coincidiram. Evitou-se pedir 3 planos e 18 itens. |
| Consulta seletiva de treino no ensaio já existente de 12 alunos | 252 documentos | 21 documentos | Mesmos planos e itens do aluno selecionado, com duas consultas em cada caso. Com zero planos, evita-se a segunda consulta. |
| Cálculo de evolução para as medalhas em Node.js 24.22.3 | 7,85 ms | 1,69 ms | Mediana de 31 pares com 30 000 registos gerados em memória, 30 exercícios e a mesma contagem nos dois algoritmos. |

As contagens são de documentos devolvidos por consultas específicas. Não medem o total de operações faturadas, escritas, índices, reconexões, consultas das regras ou tráfego. A meta global de 50% a 80% continua por verificar. Não há medição de latência de aparelhos reais. O ensaio de CPU usa seis pares de aquecimento e alterna a ordem das duas funções. Para o registo de índice `i` em 0…29 999 usou-se o exercício `i % 30`, instante `(i * 7919) % 30000` e carga `1 + i % 97`. Comparámos a lógica anterior de agrupamento e ordenação com `achievementLoadProgress`. O tempo é específico desta execução.

## Evidência e limitações

A verificação local passou **56 testes** com o comando seguinte.

```sh
node --experimental-strip-types --test web/tests/*.test.mjs scripts/firestore-test-target.test.cjs security/pin-verification-prototype.test.cjs
```

O ensaio local inclui uma série de 150 000 cargas sem ordenação nem modificação da entrada. O acesso local a dependências do navegador e ao emulador Firestore esteve limitado. A instalação Android local não reconheceu a plataforma 36.1. As validações de integração, compilação e dispositivo abaixo baseiam-se nos trabalhos do GitHub Actions. A extração do diagnóstico Android passou a identificar a etapa e a localização sem copiar mensagens de erro para anotações.

A primeira série Android identificou uma falha de conversão para DEX. A separação da navegação Compose por estado de autorização corrigiu o problema em `7af4a47`. Em `cc1c06c` passou também a desativação em tempo real no navegador. A série `1c6e7b6` passou nas duas plataformas com os testes de medalhas. Estes cobrem zero a oito medalhas, os limiares de 1, 10, 25 e 50 sessões, sequências de 2 e 4 semanas, progressão de carga, duas avaliações ou três respostas e a exclusão de registos de terceiros. O teste Android da Agenda verifica abertura, fecho, mudança de aluno e de estúdio e pedido explícito de dados.

O trabalho de Firestore em `fc8a81d` falhou na etapa de verificação da associação. A uniformização da versão inicial em `0241285` foi validada no emulador, incluindo a cópia e o restauro. Nessa execução a preparação do dispositivo Android falhou após uma repetição por resolução de dependências. O ensaio ampliado de `1d3a444` usa 27 documentos principais e três documentos do protótipo, além da identidade Auth.

### Execuções de CI

Cada linha corresponde ao SHA testado pelo GitHub Actions. Um envio pode conter mais do que um commit. A última alteração exclusivamente documental não aciona o workflow.

| Execução | SHA | Web | Navegador | Firestore | Android | Dispositivo virtual |
|---|---|---|---|---|---|---|
| [49423172984](https://github.com/pafm77/New-Shape-/actions/runs/49423172984) | `8c4934f` | Passou | Passou | Passou | Passou | Passou |
| [49423495830](https://github.com/pafm77/New-Shape-/actions/runs/49423495830) | `161cbbe` | Passou | Passou | Passou | Passou | Falhou |
| [49424286206](https://github.com/pafm77/New-Shape-/actions/runs/49424286206) | `463ba39` | Passou | Passou | Passou | Falhou | Falhou |
| [49424822640](https://github.com/pafm77/New-Shape-/actions/runs/49424822640) | `60f947d` | Passou | Passou | Passou | Falhou | Falhou |
| [49425261347](https://github.com/pafm77/New-Shape-/actions/runs/49425261347) | `704cf17` | Passou | Passou | Passou | Falhou | Falhou |
| [49426002092](https://github.com/pafm77/New-Shape-/actions/runs/49426002092) | `abbf948` | Passou | Passou | Passou | Falhou | Falhou |
| [49484229409](https://github.com/pafm77/New-Shape-/actions/runs/49484229409) | `7af4a47` | Passou | Passou | Passou | Passou | Passou |
| [49484727954](https://github.com/pafm77/New-Shape-/actions/runs/49484727954) | `cc1c06c` | Passou | Passou | Passou | Passou | Passou |
| [49485130681](https://github.com/pafm77/New-Shape-/actions/runs/49485130681) | `1c6e7b6` | Passou | Passou | Passou | Passou | Passou |
| [49485550412](https://github.com/pafm77/New-Shape-/actions/runs/49485550412) | `fc8a81d` | Passou | Passou | Falhou | Passou | Passou |
| [49485831961](https://github.com/pafm77/New-Shape-/actions/runs/49485831961) | `0241285` | Passou | Passou | Passou | Passou | Falhou |
| [49486137568](https://github.com/pafm77/New-Shape-/actions/runs/49486137568) | `1d3a444` | Passou | Passou | Passou | Passou | Passou |

## Passos em aberto

1. Aplicar a [decisão de acesso autónomo](DECISIONS.md), aprovada após esta intervenção. Antes de integrar a política de autorização, validar todas as operações por perfil, os registos sem PIN, a recuperação e os limites de utilização. Manter a separação da aplicação e do protótipo.
2. Alargar os testes de concorrência da agenda, reconexão, listas extensas de planos, formatos antigos e utilização em vários tamanhos de ecrã. Medir leituras e escritas totais por fluxo antes de estimar a redução global.
3. Demonstrar a viabilidade de uma cópia integral, recuperação e reversão com custo controlado. A execução real e a publicação continuam fora do âmbito autorizado.

## Commits e ficheiros

Os links apontam para as alterações exatas no repositório. A lista inclui apenas os commits técnicos desta intervenção. O registo documental atualiza este ficheiro e os documentos de tarefas, alterações, decisões, testes, segurança, Firebase, publicação e recuperação.

| Commit | Alteração |
|---|---|
| [`8c4934f`](https://github.com/pafm77/New-Shape-/commit/8c4934fadddc12b4d32544d1c5d8ec29641c9420) | limitar a confirmação do aluno à sessão e proteger a atualização do PIN |
| [`161cbbe`](https://github.com/pafm77/New-Shape-/commit/161cbbe0e6cedbd43c3798a4403e3fb2aad7f1a6) | ensaiar revogação e recuperação conjunta de identidade e registos |
| [`e9663ce`](https://github.com/pafm77/New-Shape-/commit/e9663ce757663202f59f733aa65a6d404086ad40) | limitar os dados à sessão aprovada e validar atualizações do PIN |
| [`463ba39`](https://github.com/pafm77/New-Shape-/commit/463ba391e6e4274b90b6c7f17e5cc5a4c73c8b03) | verificar as oito medalhas na Agenda e a mudança de perfil |
| [`60f947d`](https://github.com/pafm77/New-Shape-/commit/60f947d21384b6a0f9a4e04b84f7a55483d2b692) | separar histórico, feedback e planos e gravar cargas de forma atómica |
| [`704cf17`](https://github.com/pafm77/New-Shape-/commit/704cf1744f3e64fe6a212f9d8c2718b5da37da1c) | comunicar localização e categoria de erros de compilação |
| [`81516d0`](https://github.com/pafm77/New-Shape-/commit/81516d026f161a6976865aadc89edd1f2957570a) | Verificar a ocupação no servidor e preservar contagens concorrentes nas duas plataformas |
| [`abbf948`](https://github.com/pafm77/New-Shape-/commit/abbf94836103a84cbba1f33b92f3fa25236bb72e) | Distinguir erros de conversão DEX sem publicar mensagens ou caminhos externos |
| [`7af4a47`](https://github.com/pafm77/New-Shape-/commit/7af4a47cb809050168d98145c4a7c4b18a1e1097) | Separar a navegação Compose por estado de acesso e localizar falhas de instrumentação |
| [`56b3f02`](https://github.com/pafm77/New-Shape-/commit/56b3f02fa86ef9e9335ddd3b8f8a4656099cbb13) | Validar no emulador a criação de feedback apenas para o plano do próprio aluno |
| [`3149e59`](https://github.com/pafm77/New-Shape-/commit/3149e5945add08acf44ae3a7a3f900fec8a3a67e) | Encerrar a sessão web do aluno quando a ficha for desativada ou removida |
| [`cc1c06c`](https://github.com/pafm77/New-Shape-/commit/cc1c06c32b7e7d126656cbb059a3e633e7fb03e0) | Associar a vista de aluno Android à ficha ativa e à versão do PIN confirmada |
| [`24f0c37`](https://github.com/pafm77/New-Shape-/commit/24f0c37ec0211d3c271390931558e40e5e4b205b) | Exercitar os oito limiares de medalhas em React e Compose com dados fictícios |
| [`1c6e7b6`](https://github.com/pafm77/New-Shape-/commit/1c6e7b6b2a7e87a0b1b2c464a4f267c917d59002) | Calcular a evolução de cargas para as medalhas numa só passagem sem ordenar o histórico |
| [`475007e`](https://github.com/pafm77/New-Shape-/commit/475007eeede077c3764c273d8b0b564779e42940) | Ensaiar a expiração de várias sessões e manter acessos antigos bloqueados após restauro |
| [`fc8a81d`](https://github.com/pafm77/New-Shape-/commit/fc8a81d0eaed465600027adcc2e4c60720eb0498) | Usar identidades fictícias nos testes de regras e recusar credenciais externas herdadas |
| [`0241285`](https://github.com/pafm77/New-Shape-/commit/0241285832f145480c8b8933e429404a88e73e5c) | Verificar a versão inicial também nas associações revogadas em simultâneo |
| [`1d3a444`](https://github.com/pafm77/New-Shape-/commit/1d3a444a10fc62626f76408e6b946ea67f084936) | Cobrir as subcoleções do estúdio e separar identificadores repetidos no restauro sintético |

### Ficheiros técnicos modificados

| Ficheiro | Commits |
|---|---|
| `.github/workflows/new-shape-isolated.yml` | `704cf17` |
| `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt` | `e9663ce`, `81516d0` |
| `app/src/androidTest/java/com/example/StudentHomeAchievementsTest.kt` | `463ba39`, `24f0c37` |
| `app/src/main/java/com/example/MainActivity.kt` | `e9663ce`, `7af4a47`, `cc1c06c` |
| `app/src/main/java/com/example/data/FirestoreStudioRepository.kt` | `e9663ce`, `60f947d`, `81516d0` |
| `app/src/main/java/com/example/ui/AchievementLoadProgress.kt` | `1c6e7b6` |
| `app/src/main/java/com/example/ui/NewShapeViewModel.kt` | `e9663ce`, `60f947d`, `81516d0`, `cc1c06c` |
| `app/src/main/java/com/example/ui/ProfileDataReadiness.kt` | `60f947d` |
| `app/src/main/java/com/example/ui/StudioSession.kt` | `e9663ce`, `cc1c06c` |
| `app/src/main/java/com/example/ui/screens/AuthRoleScreen.kt` | `cc1c06c` |
| `app/src/main/java/com/example/ui/screens/PtClientsTab.kt` | `e9663ce` |
| `app/src/main/java/com/example/ui/screens/StudentAgendaSection.kt` | `463ba39`, `60f947d` |
| `app/src/main/java/com/example/ui/screens/StudentEngagementWidgets.kt` | `463ba39`, `1c6e7b6` |
| `app/src/main/java/com/example/ui/screens/StudentScreens.kt` | `e9663ce` |
| `app/src/test/java/com/example/AchievementAttendanceTest.kt` | `1c6e7b6` |
| `app/src/test/java/com/example/ProfileDataReadinessTest.kt` | `60f947d` |
| `app/src/test/java/com/example/StudioAccessTest.kt` | `e9663ce`, `cc1c06c` |
| `firestore.test.js` | `fc8a81d` |
| `scripts/android-emulator-smoke.sh` | `463ba39`, `7af4a47` |
| `scripts/check-android-build.sh` | `704cf17`, `abbf948` |
| `scripts/firestore-test-target.cjs` | `fc8a81d` |
| `scripts/firestore-test-target.test.cjs` | `fc8a81d` |
| `scripts/synthetic-auth-recovery.cjs` | `161cbbe`, `475007e`, `1d3a444` |
| `scripts/synthetic-recovery.cjs` | `161cbbe`, `475007e`, `1d3a444` |
| `security/student-binding-prototype.cjs` | `161cbbe`, `475007e`, `0241285` |
| `security/student-binding-prototype.test.cjs` | `161cbbe`, `475007e`, `0241285` |
| `security/student-read-policy.rules` | `161cbbe`, `56b3f02`, `475007e` |
| `security/student-read-policy.test.cjs` | `161cbbe`, `56b3f02` |
| `web/src/App.tsx` | `8c4934f`, `60f947d`, `81516d0`, `3149e59` |
| `web/src/components/AuthScreens.tsx` | `3149e59` |
| `web/src/components/PtClientsSection.tsx` | `8c4934f` |
| `web/src/components/StudentEngagementWidgets.tsx` | `1c6e7b6` |
| `web/src/services/achievementLoadProgress.ts` | `1c6e7b6` |
| `web/src/services/firestoreRepository.ts` | `8c4934f`, `60f947d`, `81516d0` |
| `web/src/services/secondaryBundleDemand.ts` | `60f947d` |
| `web/src/services/studentSession.ts` | `8c4934f` |
| `web/tests/achievement-attendance.test.mjs` | `1c6e7b6` |
| `web/tests/browser-smoke.mjs` | `8c4934f`, `60f947d`, `3149e59`, `24f0c37` |
| `web/tests/medal-thresholds.mjs` | `24f0c37` |
| `web/tests/pin-compatibility.test.mjs` | `8c4934f` |
| `web/tests/pt-browser-fixtures.mjs` | `8c4934f`, `60f947d`, `3149e59` |
| `web/tests/sdk-smoke.ts` | `60f947d`, `81516d0` |
| `web/tests/secondary-bundle-demand.test.mjs` | `60f947d` |
