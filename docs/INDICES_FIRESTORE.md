# Índices do Firestore: proposta (NS-CLAUDE-006)

**Não criados. Criar índices altera a base de dados real e precisa da tua
autorização.** Nada neste repositório os publica.

## Porquê

A New Shape está no Firestore **Enterprise**, que não cria índices sozinho. Sem
índice, uma consulta lê a coleção inteira, e a faturação conta os dados
percorridos em unidades de 4 KiB ([preços
Enterprise](https://cloud.google.com/firestore/enterprise/pricing),
[índices](https://firebase.google.com/docs/firestore/enterprise/indexing)). O
AI Studio pode já ter criado alguns. **Verifica antes de criar.**

## Passo 1: ver o que existe (só consulta)

Na consola, abrir **Firestore Database**, escolher a base `ai-studio-…` da New
Shape e o separador **Indexes**. Enviar uma captura dessa lista: não tem dados de
alunos. Se houver **Query Insights**, anotar as consultas marcadas como
`TableScan`.

## Passo 2: índices candidatos

Todos de âmbito **coleção** (não *collection group*), por ordem de ganho
esperado. O ganho é maior nas coleções que crescem com o uso.

| Ordem | Coleção | Campo | Ordem do campo | Quem consulta |
|---|---|---|---|---|
| 1 | `workout_load_logs` | `clientId` | crescente | aluno, área de treino |
| 2 | `workout_load_logs` | `loggedAtMillis` | decrescente | treinador |
| 3 | `bookings` | `clientId` | crescente | aluno, em cada abertura |
| 4 | `bookings` | `requestedAtMillis` | crescente | treinador |
| 5 | `bookings` | `sessionId` | crescente | contagem de vagas |
| 6 | `workout_plan_items` | `planId` | crescente | aluno; **obrigatório antes do login novo** |
| 7 | `workout_plans` | `clientId` | crescente | aluno |
| 8 | `sessions` | `startMillis` | crescente | todos, em cada abertura |
| 9 | `week_responses` | `clientId` e `weekKey` (dois índices) | crescente | aluno e treinador |
| 10 | `announcement_reads` | `clientId`, `readAtMillis`, `announcementId` (três) | `readAtMillis` decrescente | avisos |
| 11 | `workout_feedback` | `clientId`, `timestampMillis` (dois) | `timestampMillis` decrescente | treino |

As restantes (`weeks.startDateMillis`, `waitlist_entries.createdAtMillis`,
`studio_announcements.expiresAtMillis` e `createdAtMillis`,
`pt_notifications.timestampMillis`, `exercises.custom`, `clients.phone`,
`payments.clientId`, `fidelizacoes.clientId`,
`physical_assessments.clientId`, `invites.clientId`) são coleções pequenas ou
pouco consultadas. Só vale a pena criá-las se o Query Insights as apontar.

Índice não ajuda quando a app pede a coleção toda (fichas, planos e exercícios do
treinador).

## Custos e cuidados

- Cada índice acrescenta escritas em cada gravação. Hoje são cerca de 3 300
  escritas por dia contra um limite de 40 000.
- Cada índice ocupa armazenamento (limite: 1 GiB).
- Não confirmei se a construção de um índice gasta quota. Criar **um de cada
  vez**, ao fim do dia da quota (05:00 a 07:00), e ver o consumo antes do
  seguinte.
- Reversão: apagar o índice na mesma página. Os dados não mudam.

## Como saber se resultou

Comparar as unidades de leitura de sete dias antes e sete dias depois, na
consola. Sem essa medição, nenhuma redução está provada.
