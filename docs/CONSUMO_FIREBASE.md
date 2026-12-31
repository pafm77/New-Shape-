# Consumo Firestore (NS-CLAUDE-006)

## O que está confirmado

Dados lidos pelo Pedro na consola e na documentação:

| | |
|---|---|
| Plano | Spark, Firestore **Enterprise**, base criada pelo AI Studio |
| Quota | **partilhada** por New Shape, Leonidaa e Vice City; ao atingir um limite diário, o serviço para nas três ([AI Studio](https://firebase.google.com/docs/ai-assistance/ai-studio-integration)) |
| Limites por dia | 50 000 leituras, 40 000 escritas, 50 000 unidades em tempo real |
| Outros limites | 1 GiB armazenado, 10 GiB de transferência por mês |
| New Shape, 30 dias | 411 000 leituras, 99 000 escritas, 166 000 em tempo real |
| Pico diário | cerca de 44 000 leituras |

Contas simples sobre estes números:

- Leituras: média de 13 700 por dia. O pico é **88% da quota das três bases**,
  sem contar com o que a Leonidaa e a Vice City gastam, que não conheço.
- Escritas: 3 300 por dia, longe das 40 000. Não são o problema.
- Tempo real: 5 500 por dia, longe das 50 000. Assumo que é um contador
  separado; não sei se a consola o soma também nas leituras.
- O dia da quota muda por volta das 08:00 em Portugal (meia-noite na
  Califórnia).

## Como o Enterprise conta

Unidades de 4 KiB de dados **percorridos**, com o mínimo de 1 por operação
([preços](https://cloud.google.com/firestore/enterprise/pricing)). Não cria
índices sozinho: sem índice, cada consulta percorre a coleção inteira. A
simulação anterior contava documentos, como no Standard, e deixou de valer.

Li estes pontos em excertos de pesquisa da documentação oficial; os sites estão
bloqueados neste ambiente.

## Causas possíveis dos picos

| Causa | O que está provado | O que é hipótese |
|---|---|---|
| Consultas sem índice percorrem tudo o que se acumulou | É a regra de faturação do Enterprise | Que a base não tem índices. Ver [índices](INDICES_FIRESTORE.md) |
| Criar, atribuir ou duplicar um plano voltava a ler todos os planos, exercícios, cargas e comentários | Código, Web e Android; reproduzido no browser | Que pesa nos picos (bate certo com dias de preparação de planos) |
| Várias gravações seguidas disparavam recargas em paralelo (Web) | Código | Com que frequência acontecia |
| A app do treinador reescrevia a contagem de vagas | Reproduzido: uma aula cheia passou de 2 para 0 | Que acontece também por as marcações ainda não terem chegado |
| Muitos alunos abrem a app quando sai a semana | | Hipótese, sem dados |

O Query Insights da consola confirma ou afasta a primeira, que é a maior.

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
| 50 | 750 (2%) | 3 750 (8%) | 10 550 (21%) |
| 100 | 1 500 (3%) | 7 500 (15%) | 21 100 (42%) |
| 200 | 3 000 (6%) | 15 000 (30%) | 42 200 (84%) |
| 500 | 7 500 (15%) | 37 500 (75%) | 105 500 (211%) |

**Sem o índice em `workout_plan_items.planId`, o login novo não deve ser
lançado:** acima de 8 planos, cada grupo a mais percorre os exercícios de todos
os alunos. Com a quota atual, mesmo com índices, 200 ou mais alunos com
utilização alta não cabem.

## Peso dos índices numa abertura (ilustrativo)

Uma abertura da área do aluno **hoje**, supondo 26 semanas de histórico e
documentos de 500 bytes. Não é uma medição.

| Alunos | Sem índices | Com índices |
|---|---|---|
| 50 | 669 | 22 |
| 100 | 1 304 | 22 |
| 200 | 2 573 | 22 |
| 500 | 6 381 | 22 |

Mostra a ordem de grandeza: sem índices, o custo de cada abertura cresce com os
alunos e com o histórico; com índices, depende só do que o aluno recebe.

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
