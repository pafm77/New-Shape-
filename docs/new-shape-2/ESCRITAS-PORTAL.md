# Escritas do aluno e decisões concorrentes

**15 de dezembro de 2026 · NS-TASK-004, 005 e 006**

Desenvolvimento em `development/new-shape-2` a partir de `0d9e31a0d8d5f03fe0b6e646032b544ffc24a403`. A primeira verificação confirmou esse SHA no remoto e os cinco trabalhos aprovados do [CI 49607551337](https://github.com/pafm77/New-Shape-/actions/runs/49607551337) no último commit técnico anterior.

## O que muda

O aluno continua a entrar de forma autónoma no portal de ensaio. Ao guardar a semana, envia a seleção e um resumo dos campos da agenda que viu. O serviço local utiliza a identidade verificada do dispositivo e volta a ler os dados com as permissões do aluno. O resumo permite detetar alterações, mas não confere autorização.

A transação valida a publicação da semana, os horários públicos, a associação ao estúdio, o limite semanal e as indicações do treinador sobre alterações. Volta a verificar os horários já escolhidos e respeita os prazos nos horários que vão mudar. Uma indicação de indisponibilidade deixa as sessões privadas intactas. O serviço calcula a mudança de estado e de ocupação. As permissões adicionais ficam no processo local de teste e são excluídas do JavaScript entregue ao navegador.

O painel do treinador mantém o seu percurso próprio. O teste de concorrência abre sessões separadas do portal e do painel, apresenta o mesmo pedido pendente a ambos e tenta confirmá-lo e retirá-lo em simultâneo. Só uma das duas decisões pode vencer. O teste verifica a ocupação no servidor, rejeita um cancelamento desatualizado e verifica que o cancelamento com a versão atual volta a libertar a vaga.

Os avisos usam o identificador anterior para a confirmação de leitura. As repetições preservam a data da primeira leitura. A aplicação verifica o destinatário e a identidade do aviso antes de reconhecer uma confirmação anterior. Uma nova confirmação requer um aviso ativo e dentro do prazo.

## Matriz de verificação

| Área | Comportamento exigido |
|---|---|
| Agenda | O aluno usa o serviço isolado. O treinador conserva a gestão da agenda. Um pedido obsoleto não deve alterar a confirmação, resposta ou ocupação. |
| Ficha | Atualização autorizada da data de nascimento, preservando o telemóvel e os campos de gestão. Uma ficha alheia fica intacta. |
| Exercícios | A carga e o respetivo registo usam o plano do aluno. Um conjunto com referências incompatíveis deve ser recusado por inteiro. |
| Feedback | O plano corresponde à ficha autorizada. Uma referência ao plano de outro aluno deve falhar. |
| Avaliações | Criação, edição e remoção dos registos próprios, com proteção dos registos do outro perfil. |
| Lista de espera | Entrada na sessão pública da semana indicada e saída da própria entrada. |
| Avisos e notificações | Confirmação individual apenas de avisos ativos. A notificação ao PT corresponde à ficha do aluno. |
| Recuperação e continuidade | Manter os ensaios de recuperação, a reconexão e as oito medalhas na página inicial. |

A medição [por ação no portal](FIREBASE.md) usa 11 situações em memória e separa os documentos devolvidos pela consulta das leituras e escritas dentro da transação. O teste individual de cada decisão complementa as verificações de integração.

### Lotação e alteração de disponibilidade

O serviço e as duas pré-visualizações verificam a lotação ao gravar um novo pedido. Se a última vaga tiver sido ocupada, o aluno terá de atualizar a agenda. Uma marcação já existente pode manter-se ou ser cancelada dentro do prazo. Os horários históricos sem contador continuam dependentes da reconciliação de ocupação. Conservou-se a opção do PT de gerir lugares extra. Um pedido pendente aguarda a decisão do PT.

O resumo da seleção inclui a indicação de indisponibilidade apresentada ao aluno. Um pedido desatualizado não pode apagar uma resposta mais recente. Depois de o aluno ver a resposta, pode voltar a marcar. Repetir a indicação de indisponibilidade sem alterar os treinos dispensou uma nova escrita no ensaio.

### Verificação local

- Passaram os [98 testes Node](TESTS.md), incluindo as 10 830 combinações em memória e os sete casos de repetição do processo de compilação. O inventário de recuperação encontrou 21 subcoleções nomeadas e 28 documentos principais fictícios.
- Verificação de tipos TypeScript com o cenário de integração web, compilação Vite e inspeção de 26 ficheiros JavaScript aprovadas. Mantém-se o aviso de tamanho de alguns módulos.
- Compilação das classes de dados Kotlin, do teste instrumentado do repositório e de três classes de testes com Kotlin 2.4.21 e configuração temporária de depuração fora da aplicação. Passaram 12 testes JUnit de decisões da agenda, pesquisa, escolha da semana e diagnóstico. A validação do APK e da interface Android depende dos trabalhos no GitHub.
- O ambiente local não forneceu um SDK Android completo e o acesso ao ficheiro do emulador Firestore foi recusado. O registo e a autenticação de uma conta fictícia com o mesmo identificador passaram no emulador Auth local. As execuções que exigem também o Firestore foram feitas pelo GitHub Actions. Em caso de falha usaram-se as anotações disponíveis. O acesso aos registos completos de execução devolveu HTTP 403.

## Compatibilidade com as alterações de 15 de dezembro

Ao retomar a sessão, o remoto de desenvolvimento mantinha o SHA `8fc2b434b59b4a8c5f43ebc4ffc22484bc0618f6`. Entretanto, a referência de produção avançou de `b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe` para [c11acf1](https://github.com/pafm77/New-Shape-/commit/c11acf14aadc6164c4b90f92b5d6e8fa2287981e). O novo commit abrange nove ficheiros. Três tinham alterações próprias na linha de desenvolvimento.

Em `b7d8162` adaptámos o comportamento da pesquisa e a escolha da semana à versão de desenvolvimento, sem fazer merge. A pesquisa de marcações e treinos personalizados considera nomes com ou sem acentos e números com espaços. A seleção tem de pertencer à lista visível. Se o filtro não devolver resultados, a seleção fica vazia. Foram mantidos os controlos existentes. Os novos elementos visuais de pesquisa do commit de produção ficaram de fora por causa da restrição de design.

Ao domingo, a escolha de horários pelo aluno considera a próxima semana e as posteriores. O histórico e as opções do treinador continuam a usar as respetivas semanas. O portal atualiza a data à meia-noite local e quando muda a visibilidade do separador. O Android usa o relógio de minuto a minuto já existente na agenda. Não se criou uma subscrição adicional no Firestore.

## Tamanho da aplicação web

Medição local com o mesmo conjunto de dependências e o comando `vite build --manifest` em diretórios temporários. O conjunto inicial segue os imports estáticos da entrada HTML. O segundo conjunto soma os módulos estáticos adicionais da entrada do portal do aluno. Comprimimos cada ficheiro separadamente em gzip de nível 6.

| Referência | JS inicial em bytes | JS inicial em gzip | JS adicional do portal em gzip | Todos os 26 JS em gzip |
|---|---:|---:|---:|---:|
| `0d9e31a` | 1 074 688 | 273 466 | 39 416 | 715 649 |
| `8fc2b43` | 1 076 625 | 274 071 | 39 426 | 716 267 |
| `b7d8162` | 1 077 030 | 274 145 | 39 839 | 716 779 |
| `f33a459` | 1 077 273 | 274 211 | 39 829 | 716 813 |

O JS inicial aumentou 745 bytes em gzip. O CSS gerado manteve os mesmos 53 696 bytes e o mesmo identificador nos quatro ensaios. A comparação final dos 26 ficheiros JS e do CSS de `f33a459` com a compilação corrente deu conteúdos iguais. O tamanho dos ficheiros não mede o tempo de abertura, o volume de dados lidos do Firestore ou a utilização da cache.

## Isolamento, custos e riscos

Os trabalhos decorreram em `development/new-shape-2`, com verificação da referência remota antes de cada envio. A alteração externa em `main` foi apenas consultada. Não se alteraram as regras de produção, a configuração Firebase de produção nem o bloqueio de publicação automática da branch. A consulta de deployments do GitHub para esta branch devolveu uma lista vazia. O ensaio local só usou dados fictícios e não exigiu autenticação num projeto Firebase real.

**Custo adicional contratado de 0 €.** Não se ativou faturação. As medições isoladas não demonstram uma redução global de 50% a 80%.

1. O [acesso autónomo](ACESSO-AUTONOMO.md) ao portal só está validado nos emuladores. Falta comprovar um serviço de confiança para a identificação e recuperação de conta sem encargos adicionais, em particular para uma ficha sem PIN. O acesso nativo Android do aluno continua limitado ao ensaio de pré-visualização pelo PT.
2. Rever as restantes combinações de permissões e testar mais alterações simultâneas, incluindo origens de marcações com identificadores históricos. A consulta semanal precede a transação. A proteção contra inserções concorrentes cobre os caminhos que usam a mesma geração de identificadores.
3. Completar a [prova de recuperação](RECUPERACAO-ISOLADA.md) e a medição do percurso completo. A recuperação sintética não comprova a existência de uma cópia integral real.
4. As três reposições descritas no [inventário funcional](FEATURES.md) dependem de autorização. A publicação continua bloqueada.

## Resultados por commit

Cada execução inclui compilação web, navegador, Firestore, compilação Android e dispositivo Android virtual.

| Commit | GitHub Actions | Aprovados | Observações |
|---|---|---:|---|
| `3f226e4` | [49615492145](https://github.com/pafm77/New-Shape-/actions/runs/49615492145) | 3/5 | Passaram a compilação web e os dois trabalhos Android. Falharam a política experimental e o teste de navegador na sessão do PT. |
| `914c821` | [49616196965](https://github.com/pafm77/New-Shape-/actions/runs/49616196965) | 4/5 | Passou a política experimental. O único trabalho com erro foi o teste web das decisões simultâneas do aluno e do PT. |
| `24e62cb` | [49616948952](https://github.com/pafm77/New-Shape-/actions/runs/49616948952) | 2/5 | Passaram a compilação web e o dispositivo Android. Falharam o teste da ficha fictícia incompleta, a decisão concorrente no navegador e a compilação Android com HTTP 429. |
| `b869a1d` | [49617708439](https://github.com/pafm77/New-Shape-/actions/runs/49617708439) | 5/5 | Cinco aprovados. Confirmada a retirada de um pedido no servidor e corrigida a preparação da ficha fictícia. |
| `714bdc8` | [49618415049](https://github.com/pafm77/New-Shape-/actions/runs/49618415049) | 5/5 | Cinco aprovados, incluindo a verificação de lotação ao gravar um novo pedido. |
| `005714d` | [49618956642](https://github.com/pafm77/New-Shape-/actions/runs/49618956642) | 4/5 | Passaram quatro trabalhos, incluindo a indisponibilidade em dois dispositivos. A compilação Android parou após nova tentativa de obter dependências. A causa final não ficou identificada nas anotações. |
| `8fc2b43` | [49619623888](https://github.com/pafm77/New-Shape-/actions/runs/49619623888) | 5/5 | Cinco aprovados. Inclui a matriz completa em memória e os sete casos do processo de compilação. |
| `b7d8162` | [49670524732](https://github.com/pafm77/New-Shape-/actions/runs/49670524732) | 4/5 | A execução do navegador falhou na criação do aviso sintético. Passaram os outros quatro trabalhos. |
| `d9586ea` | [49671167809](https://github.com/pafm77/New-Shape-/actions/runs/49671167809) | 4/5 | O navegador confirmou uma recusa de autorização na criação do aviso depois de separar os contextos dos três intervenientes. Os outros quatro trabalhos passaram. |
| `f33a459` | [49671931428](https://github.com/pafm77/New-Shape-/actions/runs/49671931428) | 5/5 | Cinco aprovados. Validada a criação do aviso em transação, a separação entre autor e destinatário, a primeira leitura e o fecho do aviso. |

A execução final incluiu a recuperação de dados e identidade fictícios, os testes das oito medalhas na página inicial e o ensaio de reconexão. A alteração de escrita do aviso e as verificações de identidade foram validadas em conjunto. Não foi possível atribuir a recusa anterior a uma condição específica do emulador. Manter a regressão nas execuções seguintes.

## Ficheiros por commit

- [3f226e4](https://github.com/pafm77/New-Shape-/commit/3f226e47145da36c2fa1d2ecf0b3529ab9485d80) alterou `.github/workflows/new-shape-isolated.yml`, `security/student-access-emulator.cjs`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/src/services/portalAccess.ts`, `web/student-access-plugin.mjs`, `web/student-week-emulator.mjs`, `web/tests/booking-changes.test.mjs`, `web/tests/browser-smoke.mjs`, `web/tests/check-portal-bundle.mjs`, `web/tests/portal-probes.mjs`, `web/tests/pt-browser-fixtures.mjs`, `web/tests/student-week-service.test.mjs`.

- [914c821](https://github.com/pafm77/New-Shape-/commit/914c821ecc5556db5688be1fbcd0e5595a88eedf) alterou `.github/workflows/new-shape-isolated.yml`, `security/student-access-report.cjs`, `security/student-access-sandbox-rules.cjs`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`.

- [24e62cb](https://github.com/pafm77/New-Shape-/commit/24e62cbdac06038d5ee46eb6d173365ee20d596c) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `security/student-access-policy.test.cjs`, `security/student-access-sandbox-rules.cjs`, `web/src/services/firestoreRepository.ts`, `web/student-access-plugin.mjs`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`.

- [b869a1d](https://github.com/pafm77/New-Shape-/commit/b869a1d97218cd326b4cb7b04f23d3ac72ed3bae) alterou `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `scripts/check-android-build.sh`, `security/student-access-policy.test.cjs`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/tests/booking-changes.test.mjs`, `web/tests/student-week-service.test.mjs`.

- [714bdc8](https://github.com/pafm77/New-Shape-/commit/714bdc81234888de6c623f3e047092e5ae966488) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/student-week-emulator.mjs`, `web/tests/sdk-smoke.ts`, `web/tests/student-week-service.test.mjs`.

- [005714d](https://github.com/pafm77/New-Shape-/commit/005714d3efb1818f0d996cd88e05511e8cd86d27) alterou `app/src/androidTest/java/com/example/SandboxFirebaseInstrumentedTest.kt`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `app/src/main/java/com/example/ui/NewShapeViewModel.kt`, `web/src/components/StudentAgendaSection.tsx`, `web/src/services/bookingChanges.ts`, `web/src/services/firestoreRepository.ts`, `web/student-week-emulator.mjs`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`, `web/tests/sdk-smoke.ts`, `web/tests/student-week-service.test.mjs`.

- [8fc2b43](https://github.com/pafm77/New-Shape-/commit/8fc2b434b59b4a8c5f43ebc4ffc22484bc0618f6) alterou `.github/workflows/new-shape-isolated.yml`, `scripts/check-android-build.sh`, `scripts/check-android-build.test.cjs`, `web/tests/student-week-service.test.mjs`.

- [b7d8162](https://github.com/pafm77/New-Shape-/commit/b7d81623f200be37ae8f8e35225f21c0a350fb24) alterou `.github/workflows/new-shape-isolated.yml`, `app/src/main/java/com/example/data/BookingSelection.kt`, `app/src/main/java/com/example/data/SeedCatalog.kt`, `app/src/main/java/com/example/ui/screens/PrivatePersonalSessionDialog.kt`, `app/src/main/java/com/example/ui/screens/PtTrainingMarcacoesSection.kt`, `app/src/main/java/com/example/ui/screens/StudentAgendaSection.kt`, `app/src/test/java/com/example/BookingSelectionTest.kt`, `web/src/components/PrivatePersonalSessionModal.tsx`, `web/src/components/PtTrainingMarcacoesView.tsx`, `web/src/components/StudentAgendaSection.tsx`, `web/src/components/StudentPortal.tsx`, `web/src/data/exerciseTableCatalog.ts`, `web/src/data/seedCatalog.ts`, `web/src/services/bookingSelection.ts`, `web/tests/booking-selection.test.mjs`.

- [d9586ea](https://github.com/pafm77/New-Shape-/commit/d9586ea579b0f5ecdebcfe08a4c8324a62f03897) alterou `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`.

- [f33a459](https://github.com/pafm77/New-Shape-/commit/f33a4590b0aad2584fa2407e9c6919a3bd19bb87) alterou `security/student-access-policy.test.cjs`, `web/src/services/firestoreRepository.ts`, `web/tests/browser-smoke.mjs`, `web/tests/portal-probes.mjs`.

O registo documental posterior abrange `CHANGELOG.md`, `ESCRITAS-PORTAL.md`, `FEATURES.md`, `FIREBASE.md`, `SECURITY.md`, `TASKS.md` e `TESTS.md`. A configuração de caminhos do workflow exclui alterações exclusivamente documentais.
