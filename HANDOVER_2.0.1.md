# HANDOVER — New Shape 2.0.1 (para auditoria Codex, 26/12/2026)

> **Estado geral:** branch isolada `development/new-shape-2.0.1`, pronta para
> revisão independente. **Nada foi publicado**, `main` intacta
> (`3f5f76d5b909200278b0b0d32f05188b4b3c8ee8`), regras Firebase de produção
> intactas, **custo total: 0 €**, zero dados reais acedidos.

## 1. Referências Git

- **`main` (produção atual, New Shape 2.0):** `3f5f76d5b909200278b0b0d32f05188b4b3c8ee8`
- **Base anterior da branch `development/new-shape-2.0.1`:** `4cba48347efb9e77598139ce4f440d16982baf9e` (CI `#51345571522` 3/3 PASS)
- **Último commit validado:** o commit que adiciona este ficheiro na branch `development/new-shape-2.0.1` (SHA exato registado no resumo da Issue #4 e na verificação CI)
- **Proteção Vercel:** `git.deploymentEnabled["development/new-shape-2.0.1"] = false` em `vercel.json` e `web/vercel.json` (0 deploys automáticos)
- **Issue oficial:** `https://github.com/pafm77/New-Shape-/issues/4`

## 2. Tarefas concluídas

| Tarefa | Prioridade | Estado | Notas |
|---|---|---|---|
| Isolamento Vercel + CI da branch | P0 | ✅ Concluído | Sem deploy automático; CI `web`, `firestore`, `android` |
| Avaliação Cloudflare Workers Free vs. Auth individual | P0 | ✅ Concluído | `docs/CLOUDFLARE_WORKERS_ASSESSMENT.md` (inclui aviso termos Vercel Hobby) |
| Protótipo isolado do endpoint de confiança (Cloudflare Worker + Web Crypto) | P0 | ✅ Concluído (não ligado à app) | `security/cloudflare-worker/worker.mjs` reutiliza a semântica dos protótipos existentes; preserva PINs `pbkdf2_sha256$50000`, números e campos desconhecidos; testado em emulador e em `workerd` real local |
| Portabilidade seletiva dos protótipos de segurança e testes de recuperação | P0 | ✅ Concluído | `security/*.cjs`, `security/student-read-policy.rules`, `scripts/firestore-test-target*`, `scripts/synthetic-*`, `scripts/ns-ag-006-benchmark.test.cjs` |
| Regra `repsDone` (compatibilidade) | P1 | ✅ Validado em emulador | Já presente no ficheiro `firestore.rules` da `main` (campo opcional, `workout_load_logs` sem update); **não publicada em produção** |
| Otimizações Android NS-AG-006 | P1 | ✅ Validado | `SecondaryRefreshGate` + `SecondaryBundlePatch` (incluído em `4cba483`); benchmark sintético abaixo |
| Segurança da partilha de planos / relatórios | P1 | ✅ Concluído | `win.opener = null` em `workoutPlanShare.ts` e `evolutionReportGenerator.ts` (incluído em `4cba483`) |
| Sistema de conquistas (Web + Android) | P2 | ✅ Concluído | Subaba **Agenda \| Conquistas**, cálculo puro sem sessões futuras/canceladas/ausentes, DST-safe (incluído em `4cba483`) |
| Versão Android 2.0.1 | P1 | ✅ Preparada (sem assinatura) | `versionCode = 2`, `versionName = "2.0.1"`, mesmo `applicationId` e `signingConfigs` (incluído em `4cba483`) |
| Atribuição múltipla na aba Treino (PT, Web + Android) | Pedido do Pedro (24/12) | ✅ Implementado na branch isolada | **Por Aluno:** botão *Adicionar Planos ao Aluno* reutilizando `AssignExistingPlansModal`/`AssignExistingPlansDialog` (1 ou mais planos existentes → aluno). **Modelos:** botão *Atribuir / Agendar Vários* com seleção múltipla de modelos e alunos + agendamento opcional (`assignWorkoutPlansToClients`, lotes de 400). Sem alterações em regras Firebase nem em produção |
| Documentação New Shape 2.1 (smartwatches) | Docs | ✅ Concluído (só docs) | `docs/new-shape-2.1/SMARTWATCH_INTEGRATION.md`; nada implementado |

## 3. Tarefas pendentes / bloqueadas (dependem do Pedro Machado)

1. **Decisão P0 (autenticação verificada no servidor):** Pedro escolheu avaliar a **Opção A — Cloudflare Workers Free + `student_access`** (23/12/2026). No teste real (`PBKDF2 50 000`, hash fictício, sem Firebase), o resumo deu **`9 ms`** e **`0` erros**, mas os logs por pedido (`$workers.cpuTimeMs`, 17 amostras visíveis do burst) mostraram **`7–20 ms`** (mediana `9 ms`, **`6/17 > 10 ms`**: `12, 14, 15, 15, 19, 20 ms`). A Cloudflare tolerou todos sem erro, mas **não se deve depender de flex não documentado** em produção (risco de `1102` sob carga). Rever na auditoria Codex (26/12): testar alternativa gratuita com mais CPU ou **Opção B** (Firebase Auth individual email/password, 0 €).
2. **Alojamento web comercial:** os termos do Vercel Hobby restringem uso comercial (`https://vercel.com/legal/terms`); decisão separada (recomendado migrar o site estático para Cloudflare Pages após a 2.0.1).
3. **Publicação das regras Firebase** (incluindo `repsDone`, e futuramente `student-read-policy.rules` apenas quando a Opção A ou B estiver ativa).
4. **APK assinado 2.0.1:** a chave original (`my-upload-key.jks`), `app/google-services.json` e senhas **não existem na VM** (e nunca devem ser enviadas por chat/GitHub). No telemóvel de teste do Pedro (print de 23/12/2026), a app instalada como **`versão 1`** é o atalho web/WebAPK instalado pelo Chrome — **não** a app Android nativa (`com.aistudio.newshape.kxmpzq`). Aguardar a auditoria de 26/12 e a validação da Opção A antes de gerar o APK final.
5. **Backup integral em produção:** o plano Spark não tem export gerido do Firestore; o backup Auth exige credenciais/`auth:export` local.

## 4. Ficheiros adicionados neste ciclo (sobre `4cba483`)

- `security/cloudflare-worker/worker.mjs` — protótipo Worker (Web Crypto + Firestore REST + transações com `batchGet`/rollback/backoff; recusa modo emulador fora de loopback ou com segredos).
- `security/cloudflare-worker/worker.test.mjs` — matriz de aceitação em emulador (13 testes).
- `security/cloudflare-worker/workerd-smoke.mjs` — teste de arranque e execução no runtime real `workerd` local (`wrangler dev --local`, sem conta).
- `security/*.cjs` e `security/student-read-policy.rules` — protótipos existentes portados de `origin/development/antigravity` (não importados pela app).
- `scripts/firestore-test-target.cjs`, `scripts/firestore-test-target.test.cjs`, `scripts/synthetic-auth-recovery.cjs`, `scripts/synthetic-recovery-checks.cjs`, `scripts/synthetic-recovery.cjs`, `scripts/synthetic-recovery.test.cjs`, `scripts/ns-ag-006-benchmark.test.cjs`.
- `docs/CLOUDFLARE_WORKERS_ASSESSMENT.md`.
- `docs/new-shape-2.1/SMARTWATCH_INTEGRATION.md`.
- `HANDOVER_2.0.1.md` (este ficheiro).
- **Atribuição múltipla na aba Treino (PT):** `web/src/services/firestoreRepository.ts`, `web/src/components/ClientWorkoutPlansCard.tsx`, `web/src/components/PtTrainingSection.tsx`, `app/src/main/java/com/example/data/FirestoreStudioRepository.kt`, `app/src/main/java/com/example/ui/NewShapeViewModel.kt`, `app/src/main/java/com/example/ui/screens/ClientWorkoutPlansCard.kt`, `app/src/main/java/com/example/ui/screens/PtTrainingTab.kt`.

**Não alterado:** `firestore.rules`, `web/index.html`, `vite.config.ts`, `main`, produção.

## 5. Testes executados e resultados reais

Todos em emuladores locais descartáveis, exclusivamente com dados fictícios.

| Suite | Comando / ambiente | Resultado |
|---|---|---|
| Protótipos de segurança (`security/*.test.cjs`) | Emulador isolado (portas 8087/9199, `--test-concurrency=1`) | **76/76 PASS** |
| Protótipo Cloudflare Worker (`worker.test.mjs`) | Emulador isolado (`student-read-policy.rules`, 8087/9199) | **13/13 PASS** |
| Runtime real `workerd` (`workerd-smoke.mjs`) | `wrangler dev --local` (v4.177.0, sem conta) | **PASS** (`PBKDF2` 50 000 aceite; round-trip local 156 ms wall-clock) |
| Recuperação sintética + guarda de alvo + benchmark NS-AG-006 | Emulador isolado (8087/9199) | **34/34 PASS** |
| Regras Firestore atuais (`firestore.test.js`) | Emulador isolado (8086) | **16/16 PASS** |
| Testes unitários web (`web/tests/*.test.mjs`) | Node 22 `--experimental-strip-types` | **27/27 PASS** |
| **Total neste ciclo** | — | **166/166 PASS** |
| Build web + Android debug (CI anterior `4cba483`) | GitHub Actions `#51345571522` | **3/3 jobs PASS** (revalidado por novo run no push deste commit) |

### Medições sintéticas (distinguir de consumo real!)

- **PBKDF2-SHA256 (50 000 iterações) na VM de teste (Xeon 2.0 GHz, Node):** mediana **30,0–30,7 ms CPU** (limite Cloudflare Workers Free = **10 ms CPU** por pedido).
- **PBKDF2-SHA256 (50 000 iterações) em Cloudflare Worker Free REAL (24/12/2026, hash fictício, sem Firebase/segredos):** resumo *Overview* mostrou **55 invocações**, **`9 ms` CPU Time**, **`0` erros**; *Observability* mostrou **`51 Success · 0 Errors`**. Nos **17 pedidos visíveis do burst concorrente** (`$workers.cpuTimeMs`): **mín. `7 ms`, mediana `9 ms`, máx. `20 ms`** (**`11 ≤ 10 ms`**, **`1 = 10 ms`**, **`6 > 10 ms`**: `12, 14, 15, 15, 19, 20 ms`). Nos 50 pedidos automáticos (30 sequenciais + 20 em paralelo): **50/50 `HTTP 200`**, **30/30 validações exatas**, latência total (com rede) mediana **56,2 ms** (mín. 41,2 ms, p95 89,7 ms, máx. 121,7 ms). **Conclusão:** a Cloudflare tolerou picos acima de 10 ms sem erro neste ensaio, mas **excede o limite contratado de 10 ms em ~35 % das amostras concorrentes** antes mesmo de somar JSON/RS256.
- **Benchmark sintético NS-AG-006** (não é consumo real em produção):
  - `student_6_exercise_workout`: 21→3 queries, 273→36 docs devolvidos (−86,8 %), escritas iguais (12→12)
  - `pt_6_exercise_logging`: 28→4 queries, 3087→438 docs (−85,8 %), escritas iguais (12→12)
  - `pt_plan_editing_7_mutations`: 24→3 queries, 2074→258 docs (−87,6 %), escritas iguais (9→9)
  - `student_feedback_and_assessment`: 4→2 queries, 16→7 docs (−56,3 %), escritas iguais (2→2)

## 6. Estado da segurança (sem detalhes sensíveis públicos)

- **Em produção (2.0):** mantém o modelo atual; a correção P0 **ainda não está aplicada** (pendente decisão Opção A vs. B).
- **No protótipo (2.0.1):**
  - Verificação do PIN no servidor com os hashes existentes (`pbkdf2_sha256$50000`).
  - Limite de 5 tentativas / 15 min por aluno e por dispositivo (transação atómica; testado com 10 pedidos concorrentes).
  - Respostas genéricas (não revela se o número existe, se está inativo ou se o PIN está errado).
  - Isolamento validado: aluno A lê apenas A; bloqueia B; nega por defeito.
  - Revogação imediata por `accessVersion`, desativação de aluno bloqueia re-login, logout bloqueia `student_access`, vínculo revogado não reativa, dispositivo não troca de aluno.
  - Rejeita convites antigos, tokens inválidos, origens não autorizadas e payloads grandes/malformados.
  - **Nota:** `worker.mjs` é um protótipo; antes de produção exige revisão de segurança final, `allowedOrigins` exato, segredo de conta de serviço com papel mínimo e teste real do limite de 10 ms de CPU.

## 7. Estado do backup e recuperação

- Ensaios sintéticos (`scripts/synthetic-recovery.test.cjs`): **validam** inventário completo (incluindo subcoleções), deteção de tipos alterados, vínculos `student_access` extra/em falta/desalinhados, e consistência durante escritas concorrentes.
- **Lacunas (NÃO afirmar backup integral):**
  - No plano **Firebase Spark** não existe exportação gerida automática do Firestore.
  - A exportação/recuperação de **Firebase Auth** (hashes de password) requer credenciais de projeto (`auth:export`) e processo separado; não foi executada contra produção.

## 8. Como reproduzir os testes (Codex)

Pré-requisitos: Node 22, Java 21, pacotes em `/tmp/ns-tools` (`firebase-tools@14.27.0`, `firebase@11.10.0`, `@firebase/rules-unit-testing@4.0.1`), e opcionalmente `wrangler@4` em `/tmp/ns-cf`. Sem variáveis `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_TOKEN` ou `GOOGLE_OAUTH_ACCESS_TOKEN`.

```bash
# 1. Testes unitários web
node --experimental-strip-types --test web/tests/*.test.mjs

# 2. Regras atuais (porta isolada 8086)
NODE_PATH=/tmp/ns-tools/node_modules GCP_PROJECT=demo-new-shape \
  /tmp/ns-tools/node_modules/.bin/firebase emulators:exec \
  --config fb-fs.json --project demo-new-shape --only firestore \
  "node --test firestore.test.js"

# 3. Protótipo Cloudflare Worker (regras security/student-read-policy.rules, portas 8087/9199)
NODE_PATH=/tmp/ns-tools/node_modules GCP_PROJECT=demo-new-shape \
  /tmp/ns-tools/node_modules/.bin/firebase emulators:exec \
  --config fb-worker.json --project demo-new-shape --only auth,firestore \
  "node --test --test-concurrency=1 security/cloudflare-worker/worker.test.mjs"

# 4. Runtime real workerd local (mesmo emulador acima)
WRANGLER_BIN=/tmp/ns-cf/node_modules/.bin/wrangler node security/cloudflare-worker/workerd-smoke.mjs
```

Nota: `scripts/firestore-test-target.cjs` exige `127.0.0.1:8085` / `127.0.0.1:9099` por segurança; para correr `security/*.test.cjs` numa porta descartável diferente, copiar para `/tmp` e ajustar as portas na cópia.

## 9. Estado do APK Android 2.0.1 (instruções para o Pedro)

No PC onde está a chave original e `app/google-services.json`:

1. Confirmar versão instalada no telemóvel: Definições → Aplicações → New Shape (ou `adb shell dumpsys package com.aistudio.newshape.kxmpzq | grep versionCode`). O `versionCode` de 2.0.1 é **2**; se já existir `>= 2` instalado, aumentar antes de gerar.
2. Gerar APK assinado localmente (sem enviar chaves para lado nenhum):
   ```bash
   KEYSTORE_PATH=/caminho/my-upload-key.jks STORE_PASSWORD=... KEY_PASSWORD=... \
     ./gradlew assembleRelease
   ```
3. Confirmar certificado igual ao da versão instalada: `apksigner verify --print-certs app/build/outputs/apk/release/app-release.apk`.
4. Instalar **por cima** da app existente (sem desinstalar) e validar que os dados locais e login se mantêm.

## 10. Plano de publicação e rollback (apenas após aprovação)

1. Concluir decisão P0 (Opção A testada em Worker real de staging, ou Opção B).
2. Atualizar política de privacidade (se incluir Cloudflare) e fazer backup manual antes de qualquer mudança.
3. Publicar regras `firestore.rules` (pendente `repsDone`; regras de isolamento só quando o novo login estiver ativo).
4. Criar PR `development/new-shape-2.0.1` → `main` com preview controlado; só fazer merge após aprovação expressa do Pedro.
5. Distribuir APK 2.0.1 assinado com a chave original.
6. **Rollback:** reverter o merge na `main` (Vercel republica a versão 2.0), restaurar a versão anterior das regras na consola Firebase; no Android, não há downgrade sem desinstalar — manter o APK 2.0.2 corrigido pronto se necessário.

## 11. Custos

- **Desenvolvimento e testes:** **0 €**
- **Plano Firebase:** Spark (**0 €**)
- **Cloudflare Workers Free (candidato):** **0 €** (sem faturação ativada)
- **Risco comercial:** verificar termos do Vercel Hobby e confirmar limites reais de CPU no Workers Free.
