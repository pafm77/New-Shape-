# Índices do Firestore (NS-CLAUDE-007)

**Nenhum índice foi criado.** Criar um índice altera a base de dados real e
precisa da tua aprovação. Nada neste repositório os publica: o
`firebase.json` não aponta para o ficheiro proposto, e há um teste que o
verifica.

## Resumo

- A base da New Shape não tem índices (confirmado por ti), por isso cada consulta
  percorre a coleção inteira.
- Um índice **não é sempre um ganho**: cada documento encontrado através dele
  paga pelo menos 1 unidade. Se a consulta devolve grande parte da coleção, o
  índice fica **mais caro**.
- Os ganhos claros estão na **área do aluno**, onde cada um pede só o que é seu.
- A **área do treinador** carrega sobretudo coleções inteiras ou janelas de 4
  semanas. Os índices mudam-lhe pouco; reduzir aí exige alterar a app.

## Como o Enterprise conta

| Situação | Custo em unidades de 4 KiB |
|---|---|
| Sem índice | todos os bytes da coleção, somados |
| Com índice | as entradas percorridas, somadas, **mais** pelo menos 1 por documento encontrado |

Exemplo oficial: 128 entradas de 256 bytes e 128 documentos de 4 KiB são 136
unidades. Com documentos de 500 bytes, o índice só compensa se a consulta
devolver menos de cerca de 1 em cada 8.

Outras particularidades do Enterprise:

- não cria índices sozinho e não precisa deles para uma consulta funcionar;
- aceita índices de um só campo, e não lhes junta `__name__`;
- por omissão são **densos** (incluem documentos sem o campo). Mantemos assim;
- limite de 1 000 índices por base.

## Índices recomendados (grupo A)

Todos de âmbito **coleção**, um campo, crescente, densos. O ficheiro
[`indices/firestore.indexes.proposed.json`](../indices/firestore.indexes.proposed.json)
tem exatamente estes.

| # | Coleção | Campo | O que serve | Quando |
|---|---|---|---|---|
| 1 | `bookings` | `clientId` | marcações do aluno | cada abertura |
| 2 | `workout_load_logs` | `clientId` | histórico de cargas | separador de treino |
| 3 | `workout_plan_items` | `planId` | exercícios dos planos | separador de treino; **obrigatório antes do login novo** |
| 4 | `week_responses` | `clientId` | respostas da semana | cada abertura |
| 5 | `announcement_reads` | `clientId` | avisos lidos | cada abertura |
| 6 | `workout_plans` | `clientId` | planos de treino | separador de treino |
| 7 | `workout_feedback` | `clientId` | comentários de treino | separador de treino |
| 8 | `physical_assessments` | `clientId` | avaliações | separador de avaliação |
| 9 | `payments` | `clientId` | pagamentos do aluno | separador de mensalidade |

A ordem segue o ganho esperado. **Cria os três primeiros** depois de aprovares.
Do 4 ao 9, só os que a análise da tua cópia marcar `CRIAR`: se a coleção for
pequena, o índice não poupa nada.

## Só com dados (grupo B)

Dependem do volume. Não criar sem a análise ou o separador **Explanation**. Os
limiares são os da análise: o índice tem de custar no máximo metade.

| Coleção e campo | Quem | Compensa quando, aproximadamente (documentos de 500 bytes) |
|---|---|---|
| `pt_notifications.timestampMillis` (últimas 60) | treinador, cada abertura | mais de 1 000 notificações |
| `workout_feedback.timestampMillis` (últimos 120) | treinador | mais de 2 000 |
| `announcement_reads.readAtMillis` (últimos 200) | treinador | mais de 3 300 |
| `workout_load_logs.loggedAtMillis` (últimos 300) | treinador | mais de 5 000 |
| `sessions.startMillis` | todos, cada abertura | a janela é menos de 1/16 das aulas guardadas |
| `bookings.requestedAtMillis` | treinador, cada abertura | as 4 semanas são menos de 1/16 das marcações |
| `week_responses.weekKey` | treinador | o mesmo |
| `bookings.sessionId` | contagem de vagas (só na candidata) | depois de publicar a candidata |

Nas ordenações descendentes (`últimos`), o índice é **decrescente**.

## Não criar (grupo C)

`weeks.startDateMillis`, `waitlist_entries.createdAtMillis`,
`studio_announcements` (as duas datas), `exercises.custom`, `clients.phone`,
`fidelizacoes.clientId`, `announcement_reads.announcementId` e, da candidata,
`invites`, `student_access` e `phone_index` por `clientId`. São coleções
pequenas, ações raras ou consultas que devolvem quase tudo.

## Consultas auditadas

O inventário está em [`indices/consultas.json`](../indices/consultas.json): quem
pede, quando e por que campo, na app Web em produção (`main`) e na candidata. Um teste
falha se o código passar a filtrar ou ordenar por um campo que não esteja lá.

O Android filtra e ordena pelos mesmos campos. Pede coleções inteiras para
fichas, planos, exercícios dos planos, avaliações, pagamentos e fidelizações:
os índices não mudam essas leituras.

## Estimativas, e o que está medido

| Número | Tipo |
|---|---|
| Consumo de 411 000 leituras em 30 dias e pico de 44 000 | medido por ti na consola |
| Abertura do aluno com 26 semanas de histórico e 50 a 500 alunos: de 669–6 381 para 141 unidades | **modelo**, com 500 bytes por documento; não é uma medição |
| Tabela da análise da tua cópia | estimativa com os teus tamanhos reais |
| Separador **Explanation**, antes e depois | medição de uma consulta |
| Sete dias antes e sete depois, na consola | a única prova da redução total |

A meta de 50 a 80% **não está demonstrada**. O modelo mostra reduções dessa ordem
numa abertura do aluno; não sei que parte do consumo vem dos alunos e que parte
vem do treinador.

## Medir uma consulta antes e depois

No browser, em <https://console.cloud.google.com/firestore>, com o projeto certo:

1. Escolhe a base `ai-studio-…` da New Shape e abre o editor de consultas.
2. Precisas de dois identificadores, que vês nos dados: o do estúdio (dentro de
   `users`) e o de um aluno (dentro de `clients`). Abre só um de cada.
3. Escreve, com os teus identificadores:

```
db.pipeline().collection('/users/ESTUDIO/bookings').where(field("clientId").equal("ALUNO"))
```

4. **Run** e abre o separador **Explanation**.
5. Anota as **read units** e o que aparece no fundo da árvore: `TableScan` quer
   dizer sem índice; com índice aparece o índice.
6. Envia-me uma captura **só do separador Explanation**. Os resultados têm dados
   pessoais.

Correr a consulta custa o que ela custa, uma vez. A sintaxe vem da documentação
oficial, que só pude ler em excertos; se o editor a recusar, envia uma captura do
erro.

## Criar um índice, depois de aprovares

**Antes:**

- ter a cópia de segurança feita ([guia](GUIA_COPIA_E_CONSUMO.md));
- ver as **escritas de hoje** nas três bases. Construir um índice grava uma
  entrada por documento existente. A coluna «Escritas para criar» da análise diz
  quantas. Só avança se `escritas de hoje + essas` ficar abaixo de **30 000**
  (o limite é 40 000 e, se esgotar, as três aplicações param até ao dia
  seguinte);
- preferir as **05:00 às 07:00** (hora de Portugal).

**Passos** (os nomes dos menus podem variar):

1. Consola → **Firestore Database** → base da New Shape → **Índices** → criar
   índice.
2. ID da coleção: `bookings`. Campo: `clientId`, crescente. Âmbito: **Coleção**.
   Se perguntar a densidade: **densa**. Nada de «único».
3. Criar e esperar que o estado passe a pronto. Enquanto constrói, a app continua
   a funcionar como antes.
4. Medir a consulta (acima) e ver o consumo. Só depois passar ao índice seguinte.

**Alternativa por comando**, no Cloud Shell da consola (um de cada vez):

```
gcloud firestore indexes composite create --project=gen-lang-client-0155852066 \
  --database=ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c \
  --collection-group=bookings --query-scope=collection --density=dense \
  --field-config=field-path=clientId,order=ascending
```

Para os outros, muda `--collection-group` e `field-path`. **Não** uses
`firebase deploy` para isto.

## Reverter

1. **Índices** → o índice criado → apagar. Ou:
   `gcloud firestore indexes composite list --database=…` e depois
   `gcloud firestore indexes composite delete ID --database=…`.
2. A consulta volta a percorrer a coleção. A app continua a funcionar.

Os dados não mudam. Apagar também gasta escritas (uma por entrada), por isso
vale a mesma regra dos 30 000.

## Impacto e riscos

| Risco | Efeito | Como se controla |
|---|---|---|
| Índice numa consulta que devolve muito | a consulta fica mais cara | só o grupo A e o que a análise marcar; medir depois |
| Construção gasta a quota de escritas | as três apps param até às 08:00 | somar antes; um índice de cada vez |
| Cada gravação escreve também no índice | +1 escrita por documento novo ou apagado, por índice; 2 se o campo mudar | hoje são cerca de 3 300 por dia; com um índice por coleção fica longe de 40 000 |
| Armazenamento | cerca de 150 bytes por documento e índice; 100 000 entradas são 15 MB | o limite é 1 GiB |
| Construção falha (`NEEDS_REPAIR`) | o índice não é usado | apagar e criar de novo |
| Empates com a mesma data podem vir noutra ordem | quase invisível: a app volta a ordenar | — |

Regras, contas, fichas, funcionalidades e aspeto da app não mudam. Não é preciso
publicar código nem gerar APK.

Não confirmei numa página do modo nativo quanto custa construir ou apagar um
índice. O valor de uma escrita por documento vem dos
[exemplos da compatibilidade MongoDB](https://cloud.google.com/firestore/mongodb-compatibility/docs/pricing-examples),
e uso-o por prudência.

## O que foi validado

| Verificação | Resultado | Limite |
|---|---|---|
| Cada consulta filtrada da `main`, no emulador **Enterprise** e Standard, com dados fictícios | devolve o que a análise assume | o emulador não cria índices nem conta unidades |
| Testes existentes no emulador Enterprise | 83/83, e browser 60/60 e 5/5 | idem |
| Análise de uma cópia cifrada | 11 testes; não imprime dados | tamanhos calculados pelas regras publicadas |

**Não testado:** índices num Firestore Enterprise real, o custo real de os criar e
os passos da consola.

## Fontes

[Preços Enterprise](https://cloud.google.com/firestore/enterprise/pricing) (lida) ·
[exemplos de faturação](https://firebase.google.com/docs/firestore/enterprise/pricing-examples),
[índices](https://firebase.google.com/docs/firestore/pipelines/index-overview) e
[Query Explain](https://docs.cloud.google.com/firestore/native/docs/enterprise-query-explain)
(excertos) · [especificação dos índices](https://firestore.googleapis.com/$discovery/rest?version=v1)
(lida).
