# Consumo Firestore (NS-CLAUDE-006)

## O que está confirmado

Dados lidos pelo Pedro na consola e na documentação:

| | |
|---|---|
| Plano | Spark, Firestore **Enterprise**, base criada pelo AI Studio |
| Quota | **partilhada** pela New Shape e outras duas bases; ao atingir um limite diário, o serviço para nas três ([AI Studio](https://firebase.google.com/docs/ai-assistance/ai-studio-integration)) |
| Limites por dia | 50 000 leituras, 40 000 escritas, 50 000 unidades em tempo real |
| Outros limites | 1 GiB armazenado, 10 GiB de transferência por mês |
| New Shape, 30 dias | 411 000 leituras, 99 000 escritas, 166 000 em tempo real |
| Pico diário | cerca de 44 000 leituras |

Contas simples sobre estes números:

- Leituras: média de 13 700 por dia. O pico é **88% da quota das três bases**,
  sem contar com o que as outras duas gastam, que não conheço.
- Escritas: 3 300 por dia, longe das 40 000. Não são o problema.
- Tempo real: 5 500 por dia, longe das 50 000. Assumo que é um contador
  separado; não sei se a consola o soma também nas leituras.
- O dia da quota muda por volta das 08:00 em Portugal (meia-noite na
  Califórnia).

## Como o Enterprise conta

Unidades de 4 KiB, com o mínimo de 1 por operação
([preços](https://cloud.google.com/firestore/enterprise/pricing)). Não cria
índices sozinho.

- **Sem índice**, a consulta percorre a coleção inteira e os bytes somam-se.
- **Com índice**, somam-se as entradas do índice, mas **cada documento
  encontrado paga pelo menos 1 unidade**
  ([exemplos](https://firebase.google.com/docs/firestore/enterprise/pricing-examples):
  128 entradas de 256 bytes e 128 documentos de 4 KiB são 136 unidades).

Por isso um índice só compensa quando a consulta devolve uma parte pequena da
coleção (menos de cerca de 1 em 8, com documentos de 500 bytes). A
NS-CLAUDE-006 somava os documentos devolvidos e prometia mais do que os índices
dão. Corrigido na NS-CLAUDE-007.

Li estes pontos em excertos de pesquisa da documentação oficial; os sites estão
bloqueados neste ambiente.

## Causas possíveis dos picos

| Causa | O que está provado | O que é hipótese |
|---|---|---|
| Consultas sem índice percorrem tudo o que se acumulou | Regra de faturação do Enterprise; o separador Índices está vazio (confirmado pelo Pedro) | Que isto explica a maior parte do consumo |
| Criar, atribuir ou duplicar um plano voltava a ler todos os planos, exercícios, cargas e comentários | Código, Web e Android; reproduzido no browser | Que pesa nos picos (bate certo com dias de preparação de planos) |
| Várias gravações seguidas disparavam recargas em paralelo (Web) | Código | Com que frequência acontecia |
| A app do treinador reescrevia a contagem de vagas | Reproduzido: uma aula cheia passou de 2 para 0 | Que acontece também por as marcações ainda não terem chegado |
| Muitos alunos abrem a app quando sai a semana | | Hipótese, sem dados |

O Query Insights mostrou só 3 consultas em 24 horas e nada em 30 dias, por isso
não diz quais pesam mais. O separador **Explanation** da consola mede uma
consulta concreta ([índices](INDICES_FIRESTORE.md)).

## O que foi alterado (só em `development/claude`)

| Alteração | Efeito | Prova |
|---|---|---|
| Planos guardados aparecem sem nova leitura (Web e Android) | Uma recarga completa a menos por gravação de plano | Browser: falha com o código antigo, passa com o novo |
| Um carregamento de cada módulo de cada vez (Web; o Android já o fazia) | Rajadas deixam de se multiplicar | Testes unitários |
| Contagem de vagas só corrigida depois de perguntar ao servidor | Evita escritas erradas e as atualizações que geravam nos alunos | Browser: 3 verificações |
| Grupos de 8 planos só para contas individuais; os outros voltam a 30 | Menos consultas para quem tem mais de 8 planos | Teste unitário |
| Cópia de segurança numa única consulta | Evita multiplicar o custo | Emulador |

A correção das vagas faz uma consulta às marcações quando há aulas futuras em
desacordo. Sem índice em `bookings.sessionId`, essa consulta percorre todas as
marcações, no máximo uma vez por abertura e por conjunto de aulas.

Na NS-CLAUDE-008, na área do treinador: a lista de alunos deixou de ler planos
e avaliações, a Web reaproveita durante 10 minutos o que já está no aparelho e a
eliminação de um aluno deixou de reler os exercícios plano a plano. Medições em
[NS-CLAUDE-008](NS-CLAUDE-008.md).

Na NS-CLAUDE-009, duplicar ou atribuir um plano passou a ler os exercícios no
momento (245 unidades com 50 alunos; antes 0) e há um botão **Atualizar** que só
gasta quando é tocado. No Android, gravar um exercício, uma carga, um agrupamento
ou uma avaliação deixou de reler os módulos (cerca de 880 unidades por gravação
com 50 alunos, estimativa). Medições em [NS-CLAUDE-009](NS-CLAUDE-009.md#consumo).

**Nada disto está publicado.** A app em produção gasta o mesmo que antes.

## Login individual: impacto recalculado

Unidades **a mais** por dia. `node security/student-accounts/simulate-reads.mjs`.
Utilização **baixa**: 1 abertura por aluno. **Média**: 3 aberturas, 1 passagem
pelos separadores, 3 atualizações em direto. **Alta**: 8, 3 e 10. Entre
parênteses, % de 50 000.

Até 8 planos por aluno (os índices não mudam o resultado):

| Alunos | Baixa | Média | Alta |
|---|---|---|---|
| 50 | 750 (2%) | 2 800 (6%) | 7 700 (15%) |
| 100 | 1 500 (3%) | 5 600 (11%) | 15 400 (31%) |
| 200 | 3 000 (6%) | 11 200 (22%) | 30 800 (62%) |
| 500 | 7 500 (15%) | 28 000 (56%) | 77 000 (154%) |

12 planos por aluno, **sem índices**:

| Alunos | Baixa | Média | Alta |
|---|---|---|---|
| 50 | 750 (2%) | 32 650 (65%) | 97 250 (195%) |
| 100 | 1 500 (3%) | 123 900 (248%) | 370 300 (741%) |
| 200 | 3 000 (6%) | 482 200 (964%) | 1 443 800 (2888%) |
| 500 | 7 500 (15%) | 2 963 500 (5927%) | 8 883 500 (17767%) |

12 planos por aluno, **com índices**:

| Alunos | Baixa | Média | Alta |
|---|---|---|---|
| 50 | 750 (2%) | 6 700 (13%) | 19 400 (39%) |
| 100 | 1 500 (3%) | 13 400 (27%) | 38 800 (78%) |
| 200 | 3 000 (6%) | 26 800 (54%) | 77 600 (155%) |
| 500 | 7 500 (15%) | 67 000 (134%) | 194 000 (388%) |

**Sem o índice em `workout_plan_items.planId`, o login novo não deve ser
lançado:** acima de 8 planos, cada grupo a mais percorre os exercícios de todos
os alunos. Com a quota atual, mesmo com índices, 100 alunos com muitos planos
e utilização alta já ficam perto do limite e 200 não cabem.

## Peso dos índices numa abertura (ilustrativo)

Uma abertura da área do aluno **hoje**, supondo 26 semanas de histórico e
documentos de 500 bytes. Não é uma medição.

| Alunos | Sem índices | Com índices |
|---|---|---|
| 50 | 669 | 141 |
| 100 | 1 304 | 141 |
| 200 | 2 573 | 141 |
| 500 | 6 381 | 141 |

"Com índices" inclui só os três que compensam para o aluno (marcações,
respostas da semana e avisos lidos). O custo deixa de crescer com o número de
alunos. As aulas continuam a ser percorridas por inteiro.

## Objetivos

- **Reduzir 50 a 80%** (ficar entre 2 700 e 6 900 leituras por dia, em média):
  não está provado. As alterações de código atacam parte do consumo do
  treinador. O maior ganho esperado vem dos índices, que dependem de
  autorização.
- **Grupo abaixo de 35 000 por dia:** o pico da New Shape sozinha já passa. Só se
  confirma com os números das outras duas bases e depois dos índices.

Para medir: comparar 7 dias antes com 7 dias depois de cada alteração
publicada, na página de utilização.

## Separar a New Shape no futuro (só avaliação)

| Opção | Custo | O que implica | Avaliação |
|---|---|---|---|
| Ficar como está, com índices | 0 € | autorizar os índices | **Primeiro passo** |
| Projeto Firebase novo, plano Spark, base própria | 0 € | copiar dados e contas, mudar a configuração da Web e um APK novo | Possível, com risco alto. Falta uma ferramenta de restauro para um projeto real, que hoje não existe e nunca foi ensaiada |
| Tirar a base da quota partilhada | ativa faturação | | Excluída |

Num projeto novo, a edição Standard cria índices sozinha e conta documentos (50
000 leituras e 20 000 escritas por dia, pelos limites que conheço; confirmar na
altura). Antes de decidir, confirmar se as três bases estão no mesmo projeto, o
que não sei. Não fiz nenhuma migração.
