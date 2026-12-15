# Acesso autónomo do aluno

**15 de dezembro de 2026 · NS-DEC-009 · NS-TASK-004, 005, 006 e 008**

Pedro Machado escolheu o [acesso autónomo](DECISIONS.md) para o primeiro acesso e para novos dispositivos. No portal web e móvel de desenvolvimento, o aluno entra sem pedir ao treinador que aprove o dispositivo. Mantém-se a aprovação de contas de treinador. O ensaio corre no projeto fictício `demo-new-shape`. Não se alterou a versão publicada nem se criou uma segunda entrada nativa no Android.

## Percursos no portal

| Situação | Comportamento esperado |
|---|---|
| Novo dispositivo, ficha com PIN | Abrir o convite do estúdio, introduzir o telemóvel e confirmar o PIN atual. Manter os zeros iniciais. |
| Regresso ao mesmo dispositivo | Um atalho válido pode abrir o pedido de PIN. A confirmação volta a ser necessária antes de disponibilizar os dados. |
| Ficha sem PIN | Confirmar um código temporário simulado no emulador Auth. O aluno pode definir um PIN ou avançar sem o criar. |
| Registo novo | Confirmar o número no emulador, indicar o nome, aceitar o consentimento e escolher se pretende PIN. Uma reserva transacional evita criar duas fichas em registos autónomos concorrentes. |
| Sair ou mudar de aluno | Limpar a seleção e os dados em memória, bloquear a associação da sessão e iniciar uma identidade local nova. Manter a ficha e o histórico. |
| Número ambíguo ou ficha inativa | Recusar a entrada. Não escolher automaticamente entre fichas nem criar uma ficha substituta. |

A verificação do telemóvel nunca envia mensagens. Os dados fictícios representam formatos portugueses habituais, com e sem indicativo. Faltam validar outros formatos históricos e os casos de números partilhados ou entretanto reatribuídos. Não se alterou o procedimento de recuperação de um PIN esquecido.

## Isolamento e custo

O trabalho partiu do remoto `275a7a56dc6f3691adff37fd7531f951925abd40` em `development/new-shape-2`, depois da [intervenção anterior](INTERVENCAO-2026-12-15.md). A cada envio confirma-se a branch, a ascendência e o SHA remoto. A referência observada de `main` mantém-se em `b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe`. Sem alterações em `firestore.rules`, `firebase.json` e `vercel.json`. O bloqueio de publicação automática mantém-se ativo. Sem alterações de tema ou de menus.

O serviço de ensaio só funciona com Vite em endereço local e com os emuladores. O navegador recebe uma confirmação temporária antes de poder abrir uma ficha. O serviço confirma a identidade da sessão no Auth local. A política de teste é composta em memória e instalada no emulador antes de servir a aplicação. A agenda do portal usa uma subscrição que filtra as sessões reservadas ao treinador antes de enviar os dados ao navegador.

**Custo adicional contratado de 0 €.** Sem faturação, credenciais de produção, SMS reais ou serviços externos novos. A execução no emulador não demonstra que o mesmo fluxo esteja disponível gratuitamente em produção.

## Como verificar em isolamento

1. Confirmar a branch, usar o projeto fictício, retirar credenciais externas e seguir os ambientes definidos em `.github/workflows/new-shape-isolated.yml`. Usar instâncias descartáveis em portas locais dedicadas. Não partilhar a instância que recebe a política de teste com outra aplicação.
2. Executar na raiz os testes locais com Node 22. As provas de autorização no Firestore têm de correr separadamente no emulador.

```sh
node --experimental-strip-types --test web/tests/*.test.mjs scripts/firestore-test-target.test.cjs security/pin-verification-prototype.test.cjs security/student-access-emulator.test.cjs
```

3. No trabalho `web-runtime`, o navegador inicia o Vite depois do Auth e do Firestore. O teste lê o código apenas da instância local de Auth. A aplicação e os testes não precisam de autenticação numa conta Firebase real.
4. No trabalho `firestore`, executar em série as duas políticas de teste. Validar também as reservas de tentativas, a associação, a alteração de versão e o [restauro de Auth e Firestore](RECUPERACAO-ISOLADA.md).
5. Confirmar a compilação, o manifesto do APK de teste e o ensaio no dispositivo Android virtual. O ensaio móvel do portal usa um contexto novo de Chromium. O ensaio do APK cobre os percursos nativos já existentes.

## Resultados

Na máquina de desenvolvimento, passaram **66 testes** sem rede, a verificação de tipos e a compilação Vite. Permanece o aviso de tamanho de alguns módulos web. A rede local recusou a transferência do emulador Firestore. Os ensaios integrados usaram os executores isolados do GitHub Actions.

A entrada por PIN, a ficha sem PIN, o registo com consentimento e o regresso com PIN foram ensaiados no navegador. Os testes impedem a leitura de outra ficha e exigem nova confirmação após recarregar ou desativar uma ficha. A matriz do portal usa 12 coleções privadas. O ensaio de recuperação cobre 27 documentos principais, cinco documentos de controlo e uma identidade Auth fictícia.

A comparação das medalhas manteve os mesmos dados de cálculo com 9 documentos devolvidos em vez de 30 no cenário fictício. Há novas verificações de identidade e autorização durante o acesso. Falta medir as operações totais com essas verificações, as reconexões e os custos das leituras dependentes das regras. Não há estimativa de poupança global.

A última matriz em emulador cobre 18 testes de autorização do portal. O serviço passou a confirmar a associação dentro da transação de acesso e a evitar a escrita redundante no regresso. O navegador confirma que a data da associação se mantém. Consultar a [medição isolada das operações](FIREBASE.md).

No teste de saída, o bloqueio foi confirmado no servidor mesmo quando o pedido ao serviço de acesso falhou. Quando se interromperam também as comunicações com o Firestore, a aplicação limpou a sessão local, avisou da falta de confirmação remota e voltou a exigir autenticação após reconexão. Continua a ser impossível confirmar um bloqueio remoto imediato sem rede. Para este ensaio escolheu-se uma validade de oito horas para novos pedidos. A comparação inicial de relógios admite uma diferença de 30 segundos. A duração é experimental.

## Limites para a versão candidata

- O serviço de ensaio depende das funções de teste do emulador. Falta validar um serviço de confiança para verificação de identidade e de telemóveis, com uso comercial permitido, proteção de dados e limite de custo comprovado de 0 €. Não promover o adaptador de teste.
- Ainda é preciso verificar reconexões prolongadas, recuperação de conta e mudanças simultâneas de número, PIN ou convite. Confirmar permissões de escrita em todos os percursos, índices e disponibilidade das consultas com volumes representativos de dados fictícios.
- A recuperação integral de uma instalação real e a autorização expressa para publicar continuam pendentes. Não há publicação prevista neste ensaio.

## Evidência do GitHub Actions

| Execução | Commit | Resultado |
|---|---|---|
| [49495887437](https://github.com/pafm77/New-Shape-/actions/runs/49495887437) | `f311e15` | Passaram web, Firestore e o ensaio Android. Falharam o teste no novo dispositivo móvel e a compilação Android, esta por HTTP 429 na resolução de dependências. |
| [49496646892](https://github.com/pafm77/New-Shape-/actions/runs/49496646892) | `bb279d4` | Passaram os cinco trabalhos após a correção do comprimento do telemóvel com indicativo e espaços. Inclui mudança de aluno e registo. |
| [49497391136](https://github.com/pafm77/New-Shape-/actions/runs/49497391136) | `e5864cb` | Passaram os cinco trabalhos, incluindo a matriz de autorização, grupos de cinco planos, consentimento e o restauro ampliado. |
| [49498085902](https://github.com/pafm77/New-Shape-/actions/runs/49498085902) | `eef50ce` | Passaram os cinco trabalhos. A política foi testada em 16 cenários do portal. Dos quatro horários fictícios, só a aula pública chegou ao aluno. |
| [49542267626](https://github.com/pafm77/New-Shape-/actions/runs/49542267626) | `ecdee5b` | Passaram a compilação web, o Firestore e os dois trabalhos Android. O navegador parou após introduzir o PIN correto. A etapa anterior não permitia determinar a causa exata. |
| [49542821967](https://github.com/pafm77/New-Shape-/actions/runs/49542821967) | `22051bf` | Passaram os cinco trabalhos. A confirmação, a leitura da ficha e a abertura da página inicial têm verificações distintas. Passaram o regresso sem repetir a escrita, ambas as falhas de ligação, os 18 testes de autorização do portal e a recuperação. |

Na inspeção dos 26 ficheiros JavaScript compilados, não foram encontrados os identificadores pesquisados do serviço privilegiado e dos utilitários de teste. A API de deployments do GitHub devolveu uma lista vazia para a branch de desenvolvimento.

## Ficheiros por commit

- [f311e15](https://github.com/pafm77/New-Shape-/commit/f311e1507c21bf23e973067bfe2341fd8ded4a81) alterou `.github/workflows/new-shape-isolated.yml`, `security/student-access-emulator.cjs`, `security/student-access-sandbox-rules.cjs`, `security/student-binding-prototype.cjs`, `web/package-lock.json`, `web/package.json`, `web/src/App.tsx`, `web/src/components/AuthScreens.tsx`, `web/src/services/firestoreRepository.ts`, `web/src/services/portalAccess.ts`, `web/student-access-plugin.mjs`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`, `web/vite.config.ts`.
- [bb279d4](https://github.com/pafm77/New-Shape-/commit/bb279d4c6ef6198c823a58ccf20849f05c3d7f87) alterou `security/student-access-emulator.cjs`, `security/student-binding-prototype.cjs`, `security/student-binding-prototype.test.cjs`, `security/student-read-policy.rules`, `web/src/App.tsx`, `web/src/components/AuthScreens.tsx`, `web/src/services/portalAccess.ts`, `web/student-access-plugin.mjs`, `web/tests/browser-smoke.mjs`.
- [e5864cb](https://github.com/pafm77/New-Shape-/commit/e5864cbf1850dca70608dd0dfb53aef140df58fd) alterou `.github/workflows/new-shape-isolated.yml`, `scripts/synthetic-auth-recovery.cjs`, `security/student-access-emulator.cjs`, `security/student-access-emulator.test.cjs`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `security/student-binding-prototype.cjs`, `web/src/App.tsx`, `web/src/components/AuthScreens.tsx`, `web/src/services/portalAccess.ts`, `web/tests/browser-smoke.mjs`.
- [eef50ce](https://github.com/pafm77/New-Shape-/commit/eef50ce066ff361d2ae8bc8d70b432b9432598f8) alterou `security/student-access-emulator.cjs`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `web/src/services/firestoreRepository.ts`, `web/src/services/portalAccess.ts`, `web/student-access-plugin.mjs`, `web/tests/browser-smoke.mjs`, `web/tests/pt-browser-fixtures.mjs`.
- [fdc959d](https://github.com/pafm77/New-Shape-/commit/fdc959de205e9d16f48cdfbf4e66dbfb83744729) alterou `docs/new-shape-2/ACESSO-AUTONOMO.md`, `docs/new-shape-2/CHANGELOG.md`, `docs/new-shape-2/DECISIONS.md`, `docs/new-shape-2/INTERVENCAO-2026-12-15.md`, `docs/new-shape-2/RECUPERACAO-ISOLADA.md`, `docs/new-shape-2/RELEASE.md`, `docs/new-shape-2/SECURITY.md`, `docs/new-shape-2/TASKS.md`, `docs/new-shape-2/TESTS.md`.
- [ecdee5b](https://github.com/pafm77/New-Shape-/commit/ecdee5ba326f612513a24681e45f208492b42f38) alterou `.github/workflows/new-shape-isolated.yml`, `security/student-access-emulator.cjs`, `security/student-access-emulator.test.cjs`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `security/student-binding-prototype.cjs`, `web/src/App.tsx`, `web/src/services/portalAccess.ts`, `web/tests/browser-smoke.mjs`, `web/tests/check-portal-bundle.mjs`, `web/tests/portal-probes.mjs`, `web/tests/pt-browser-fixtures.mjs`.
- [22051bf](https://github.com/pafm77/New-Shape-/commit/22051bf82d8737e9783cc8527b903e2fc427c915) alterou `security/student-access-emulator.cjs`, `security/student-access-emulator.test.cjs`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `security/student-binding-prototype.cjs`, `web/src/App.tsx`, `web/src/services/firestoreRepository.ts`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`.

A atualização documental posterior a `22051bf` abrange este ficheiro, `CHANGELOG.md`, `FIREBASE.md`, `SECURITY.md`, `TASKS.md` e `TESTS.md`. A branch de desenvolvimento e o bloqueio de publicação mantêm-se. Custo adicional de 0 €.
