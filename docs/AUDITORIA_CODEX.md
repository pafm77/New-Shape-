# Dossiê para auditoria independente (Codex)

1 de janeiro de 2027. Preparado pelo Claude na NS-CLAUDE-004 e atualizado na
NS-CLAUDE-005, 006, 007, 008 e 009. Nada foi
publicado, integrado na `main` ou aplicado a dados reais.

O repositório é público: a fragilidade de privacidade do acesso atual dos alunos
não é descrita aqui. O Pedro tem a descrição; pedir-lha antes de auditar as
regras.

## Duas entregas separadas

| | A. Correção urgente de perda de planos | B. Candidata 2.0.1 com login individual |
|---|---|---|
| Onde | PR #5 (rascunho), `claude/wizardly-brown-r7jd5x` | `development/claude` |
| SHA exato | `88c3a52151b4e74f2ef76dbae9a89da06ce0028a` | `502fa4c` (código da app, NS-CLAUDE-009) |
| Base | `main` `3f5f76d` | `main` `3f5f76d`, com 2.0.1 (`bf59112`) e A |
| Publicar exige | merge e APK | o mesmo, mais regras, Worker, convites e transição |
| Depende da outra | **não** | contém A |

Os commits de `development/claude` posteriores a `502fa4c` só mudam ensaios e
documentação. Confirmar com
`git diff --name-only 502fa4c origin/development/claude`.

Riscos por nível (P0 a P3), funcionalidades por concluir e etapas até publicar:
[NS-CLAUDE-009](NS-CLAUDE-009.md). Juntar A à `main` com *merge commit*; com
*squash* a candidata fica com 5 conflitos.

A proposta de índices (NS-CLAUDE-007) está em `development/claude-indices`,
`6228987`, sobre `c531a56`. Não altera a app e não cria índices.

Há uma terceira proposta, separada das duas e sem código da aplicação: a dos
minutos de CI, em `development/claude-actions`.

**A pode ser aprovada sozinha.**

## A. PR #5

**Defeito (em produção):** apagar um plano «da plataforma» apagava também planos
de outros alunos só por terem o mesmo título e divisão.

**Correção:** dois planos só são o mesmo quando há linhagem gravada
(`templatePlanId`). A data de criação igual não conta. Em caso de dúvida, o plano
fica. Cada plano é apagado num lote atómico com os seus exercícios; históricos de
carga não são apagados. Web e Android.

**Ficheiros:** `web/src/types/studio.ts`, `web/src/services/firestoreRepository.ts`,
`ClientWorkoutPlansCard` (Web e Android), `StudioModels.kt`,
`FirestoreStudioRepository.kt`, `NewShapeViewModel.kt`, quatro ficheiros de teste,
`vercel.json` e `release-ci.yml`.

**Evidência:** CI `web` e `android` verde em `88c3a52`.

**Muda o comportamento:** cópias antigas sem linhagem passam a apagar-se uma a uma.

**Não testado:** o diálogo num browser nesta versão exata e o APK num telemóvel.

**Pontos a atacar:** linhagens erradas em dados antigos; apagar em dois aparelhos
ao mesmo tempo; Android antigo a escrever sem `templatePlanId`.

## B. Candidata

### Alterações desde a produção

Em `app/` e `web/src/`, confirmar o total com
`git diff --stat origin/main 502fa4c -- app web/src`. `firestore.rules` é igual à da
`main`.

- 2.0.1 (outros agentes): conquistas, vários planos por aluno, janelas de PDF,
  menos leituras no Android, `versionCode` 2.
- A correção A.
- Login por telemóvel e palavra-passe, convites, recuperação e transição,
  **desligados** sem `VITE_STUDENT_AUTH_URL`.
- Deploy bloqueado nas branches de trabalho (`vercel.json`).
- NS-CLAUDE-005: **Eliminar** um aluno retira também o acesso, os convites, o
  índice do telemóvel e a linha da D1; o registo novo usa o texto de consentimento
  atual; reconstrução da D1 (`worker/rebuild.mjs`); cópia guiada
  (`scripts/backup/copia.cjs`); demonstração local (`e2e/demo.mjs`).

- NS-CLAUDE-006: vagas verificadas no servidor antes de corrigir; planos
  guardados sem recarregar tudo; um carregamento por módulo; cópia de segurança
  numa única consulta com orçamento. Pormenor em [NS-CLAUDE-006](NS-CLAUDE-006.md).

**Auditar em especial (006):** `web/src/services/occupancy.ts` e
`syncSessionBookedCounts` (Web e Android); `commitPlans` e `plansAddPatch`;
`onPlansAdded` no `NewShapeViewModel`; `exportDocuments` na ferramenta de cópia.
O defeito da contagem de vagas **também está em produção**, e o PR #5 não o
corrige.

- NS-CLAUDE-008: a lista de alunos deixa de carregar planos e avaliações; cópia
  no aparelho durante 10 minutos (só Web, só treinador); eliminação de um aluno
  lê os exercícios por grupos de 30 planos. Medição e limites em
  [NS-CLAUDE-008](NS-CLAUDE-008.md).

**Auditar em especial (008):** `web/src/services/bundleCache.ts` (quando a cópia
é aceite, contagem de documentos, resposta sem rede); o efeito de `deviceCopy`
em `App.tsx`; gravações que usam dados já carregados (`deleteWorkoutPlan`,
atribuir e duplicar planos): com a cópia, um exercício acrescentado noutro
aparelho nos últimos 10 minutos pode ficar órfão ou fora da cópia do plano. O
mesmo já acontecia num separador aberto há muito tempo, porque estes módulos só
são lidos uma vez por sessão (corrigido na 009 para atribuir, duplicar e eliminar);
`deleteClientAccount` com `in` (Web e Android).

- NS-CLAUDE-009: botão **Atualizar** (Web e Android); atribuir, duplicar e
  eliminar planos leem a origem no momento; no Android, as gravações aplicam-se
  no ecrã sem recarregar os módulos.

**Auditar em especial (009):** `currentPlanSource` (Web e Android); no
`NewShapeViewModel`, `applyToTraining` e os registos devolvidos por
`addExerciseToPlan`, `updateWorkoutPlanItemLoad`, `linkExerciseWithPrevious` e
`ungroupSupersetBlock`, que têm de ser iguais ao que ficou gravado.

### Arquitetura do login

```
Aluno (Web) --telemóvel+palavra-passe--> Worker Cloudflare --> Firebase Auth
    |                                        |  D1: HMAC do telemóvel -> e-mail
    |                                        v
    +-- sessão Firebase ------------> Firestore (regras: student_access/{uid})
```

- O Firebase guarda e verifica as palavras-passe. O Worker não tem chave de
  administrador nem as grava.
- A conta só ganha acesso com um convite do treinador, ligado à ficha existente.
  Nenhuma ficha, identificador ou relação é reescrita.
- Sem e-mail: identificador interno aleatório. Recuperação pelo treinador, com
  verificação presencial ou por vídeo; o acesso antigo é retirado.
- O fecho do acesso antigo faz-se na app e a app não o pode desfazer.

Detalhe: [`security/student-accounts/README.md`](../security/student-accounts/README.md).

### Segurança

| Verificado (emulador) | Onde |
|---|---|
| Um aluno não lê nem escreve dados de outro | `rules.test.cjs` |
| Aluno desativado ou com acesso retirado deixa de ler | `rules.test.cjs`, `accounts.test.cjs` |
| Convite expira, não se reutiliza e não serve outra ficha | `accounts.test.cjs` |
| Registos existentes ficam byte a byte iguais | `accounts.test.cjs` |
| Apagar um aluno não deixa acesso nem telefone, e um número partilhado fica | `accounts.test.cjs`, `run.mjs` |
| Recusa de acessos do treinador e do aluno iguais à produção | `firestore.test.js` com as duas regras |
| Sessão de aluno nunca vira pedido de treinador | `run.mjs`, `student-session-marker.test.mjs` |

As regras novas geram-se de `firestore.rules` com `build-rules.py`; o CI falha se
divergirem. **Auditar em especial:** a reordenação de condições nesse script, o
limite de 10 acessos por consulta (o emulador não o impõe) e o bloqueio por
tentativas, que um terceiro que saiba o número pode provocar.

### Integridade dos dados

- O login só cria documentos novos.
- Associação de planos: ver A.
- Apagar um aluno: o acesso sai primeiro. Se os dados falharem a seguir, repetir
  **Eliminar**. A conta em Authentication fica e apaga-se na consola.
- Ativação repetida não duplica contas nem fichas.
- Reversão ensaiada com um aluno fictício ativado:
  [tabela](VALIDACAO_DISPOSITIVOS.md#reversão). Depois de haver ativações, voltar
  a uma versão anterior ao login **não é seguro**.

### Consumo Firebase

[`CONSUMO_FIREBASE.md`](CONSUMO_FIREBASE.md) e
[índices](https://github.com/pafm77/New-Shape-/blob/development/claude-indices/docs/INDICES_FIRESTORE.md).
O Pedro confirmou que a base **não tem índices**.

**Correção à 006:** um documento encontrado por um índice paga pelo menos 1
unidade; a 006 somava-os. As estimativas "com índices" estavam baixas.

Confirmado pelo Pedro: Spark, Firestore Enterprise, quota AI Studio partilhada
por três bases (50 000 leituras, 40 000 escritas, 50 000 em tempo real por dia).
New Shape em 30 dias: 411 000 leituras, pico de cerca de 44 000 num dia.

- O login individual soma 1 500 a 15 400 unidades por dia com 100 alunos e até 8
  planos cada. Com 12 planos e **sem** índice em `workout_plan_items.planId`,
  123 900 a 370 300; com índice, 13 400 a 38 800. O índice é condição para o
  lançar.
- A meta de 50 a 80% **não está demonstrada**. Os índices não foram criados.
- A página de preços Enterprise foi lida; os exemplos com índices e o Query
  Explain vêm de excertos de pesquisa.

**Auditar em especial (007):** a regra de custo em `simulate-reads.mjs` e
`indices/analisar-copia.cjs`; a escolha dos nove índices em
`indices/consultas.json`; o risco de um índice tornar uma consulta mais cara; a
regra das 30 000 escritas antes de construir um índice.

### Infraestrutura

- [Worker](AVALIACAO_WORKER.md): 3 a 6 ms de CPU em `workerd` local; serve para
  piloto, sem prova para produção.
- [Actions e repositório privado](REPOSITORIO_PRIVADO.md): cerca de 2 565 minutos
  em dezembro. A proposta corrigida dá cerca de 1 420 com quatro execuções
  completas; não está aplicada. A estimativa de 1 020 foi retirada.
- [Recuperação do login](RECUPERACAO_LOGIN.md): reconstrução da D1 ensaiada com
  500 linhas fictícias numa D1 local.

### Backup e recuperação

[`RECUPERACAO.md`](RECUPERACAO.md) e [guia simples](GUIA_COPIA_E_CONSUMO.md). Ferramenta cifrada, só de leitura na origem; o
restauro só aceita o emulador. Faz uma única consulta, recusa quando o dia
passaria de 35 000 unidades, para sem repetir com a quota esgotada e não grava
respostas incompletas. **Nunca correu contra um projeto real**. Os testes da
ferramenta passam no emulador 1.23.0 em modo Enterprise, que não conta unidades
nem cria índices. As contas do Firebase Auth não vão na cópia Firestore.

## Testes em `48e59d0`

Os da candidata atual estão em [NS-CLAUDE-009](NS-CLAUDE-009.md#testes): Web
71/71, browser 17/17 (50 e 200 alunos), preservação 7/7, login 60/60, emuladores
88/88, regras 16/16 e CI (Web, Android e Firestore). A tabela abaixo é histórica.

| Conjunto | Resultado local | No CI |
|---|---|---|
| Emuladores: contas, Worker, regras, leituras, cliente, backup, cópia guiada | 83/83 | sim |
| `firestore.test.js` com regras de produção e com as geradas | não repetido localmente | sim |
| Web, unitários | 61/61 | sim |
| Browser (Chromium) e emuladores: `run.mjs` | 60/60, 0 erros de página | **não** |
| Browser: `consumption.mjs` (vagas e plano guardado) | 5/5 | **não** |
| Demonstração local (`DEMO_CHECK=1`) | não repetida desde `190743a` | **não** |
| Android: compilação e JUnit | — | sim |
| Android em emulador (arranque e atualização) | **não corrido** | o workflow só existe nas branches dos outros agentes |

O estado do CI no GitHub vê-se no separador Actions para o SHA acima.

NS-CLAUDE-007, em `development/claude-indices` (`6228987`; testes corridos em `f0fe431`, depois só mudou texto), só local porque o CI
não corre nessa branch:

| Conjunto | Resultado |
|---|---|
| Emuladores 1.23.0 em modo **Enterprise**, com o modelo de custos, a análise e as consultas | 100/100 |
| O mesmo em modo Standard | 100/100 |
| Browser em modo Enterprise (código da app igual a `48e59d0`) | 60/60 e 5/5 |

Para repetir os ensaios no browser: emuladores `auth` e `firestore` e depois
`node --experimental-strip-types security/student-accounts/e2e/run.mjs` ou
`.../consumption.mjs` (variáveis no início do ficheiro).

## Riscos pendentes, por gravidade

1. A perda de planos continua em produção até A ser publicada.
2. A fragilidade de privacidade continua até B estar publicada **e** o acesso
   antigo fechado.
3. Não há cópia de segurança real comprovada.
4. O pico diário da New Shape (44 000) está perto do limite das três bases
   (50 000). Ultrapassá-lo para as três.
5. Nada testado em telemóveis reais, iPhone, caixa de e-mail real ou WhatsApp
   ([lista](LISTA_VALIDACAO.md)).
6. Worker: CPU e limites do Firebase só se medem publicado; a reconstrução da D1
   nunca correu numa D1 alojada.
7. RGPD ([base para a avaliação](PRIVACIDADE_RGPD.md)): sem aviso de privacidade
   nem prazos de conservação; Cloudflare como novo subcontratante; e-mails em claro
   na D1; a fragilidade atual precisa de avaliação jurídica, sem assumir que houve
   violação.
8. Android: a app nativa não tem login de aluno; o APK e a assinatura dependem do
   Pedro.
9. Num estúdio **novo**, o carregamento dos dados de exemplo é recusado pelas
   regras, também com as de produção (emulador). Não investigado; não vem destas
   alterações.

**B não está pronta para produção.**
