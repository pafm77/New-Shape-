# NS-CLAUDE-008: consumo na área do treinador

31 de dezembro de 2026. Branch `development/claude`. Nada foi publicado,
integrado na `main` ou aplicado a dados reais. Nenhum índice foi criado.

## O que mudou

| Alteração | Web | Android |
|---|---|---|
| A lista de alunos deixa de ler planos, exercícios, cargas, comentários e avaliações; a ficha lê-os quando abre | sim | já só lia os planos na ficha; agora também as avaliações |
| Reaberta a app em menos de 10 minutos, o treinador vê a cópia do aparelho | sim | **não** |
| Eliminar um aluno lê os exercícios por grupos de 30 planos, em vez de um plano de cada vez | sim | sim |

Na ficha aparece «A carregar planos de treino…» enquanto os dados chegam, e o
botão do relatório só responde depois. O resto do aspeto não mudou.

### A cópia de 10 minutos

Vale só para o treinador e só para planos, exercícios, cargas, comentários e
avaliações. Agenda, marcações, alunos, pagamentos e notificações continuam como
antes.

Vai ao servidor quando:

- passaram 10 minutos desde a última leitura;
- a página é recarregada;
- chegou um comentário ou uma avaliação nova de um aluno;
- o aparelho perdeu parte da cópia.

**O que passa a ser diferente:** nesses 10 minutos, um registo de **carga** feito
por um aluno, ou uma alteração feita pelo treinador noutro aparelho, só aparece
depois de recarregar a página. Antes, fechar e abrir a app bastava. Para
desligar a cópia: `REUSE_MILLIS = 0` em `web/src/services/bundleCache.ts`.

## Medição

A app real num browser (Chromium) contra os emuladores, com um estúdio fictício
de um ano. As consultas são **observadas**; as unidades são **calculadas** com o
modelo Enterprise sem índices (cada consulta paga a coleção inteira, em blocos
de 4 KiB). Não é uma fatura. Não conta as atualizações em direto.

| Situação, 50 alunos | Antes | Depois |
|---|---|---|
| Abrir a app | 633 | 633 |
| Ver a lista de alunos | 938 | 41 |
| Abrir a primeira ficha | 0 | 897 |
| Abrir e ver só a lista | 1 571 | 674 (−57%) |
| Abrir, lista e uma ficha | 1 571 | 1 571 (igual) |
| Voltar a abrir em menos de 10 minutos e ir ao Treino | 1 512 | 633 (−58%) |
| Recarregar a página e ir ao Treino | 1 512 | 1 512 (igual) |
| Eliminar um aluno com 6 planos | 3 031 | 1 567 (−48%) |

Com 100 alunos: ver só a lista passa de 3 070 para 1 279; eliminar um aluno, de
6 037 para 3 121.

Com 200 alunos não há resultado válido: o emulador aborta o canal ao passar de
10 000 mensagens pendentes (versões 1.19.8 e 1.23.0) e a app recebe listas
vazias do aparelho. Essas respostas não ficaram guardadas como cópia. É um
limite do emulador; não o observámos num projeto real, que não foi testado. A
[NS-CLAUDE-009](NS-CLAUDE-009.md#200-alunos-no-emulador) contornou-o.

**Não sabemos com que frequência acontece cada situação**, por isso isto não se
converte numa percentagem mensal. A meta de 50 a 80% continua **por
demonstrar**.

### Escritas

Abrir a app e navegar não escreve nada neste estúdio fictício. As 390 escritas
ao eliminar um aluno são os próprios documentos apagados. Não encontrei mais
escritas redundantes para retirar.

### O que continua caro

Abrir a app custa o mesmo: 633 unidades com 50 alunos, das quais 366 são
marcações e 126 notificações. Sem índices, essas consultas percorrem a coleção
inteira qualquer que seja o filtro. Paginar ou pedir aluno a aluno **sairia mais
caro**, porque cada pedido volta a percorrer tudo. Reduzir aqui exige índices
(ver a [proposta](https://github.com/pafm77/New-Shape-/blob/development/claude-indices/docs/INDICES_FIRESTORE.md),
grupo B) e depende do tamanho real das coleções.

## Testes

Código da app em `7174aa6`.

| Conjunto | Resultado local | No CI |
|---|---|---|
| Web, unitários (10 novos) | 71/71 | sim |
| Browser: `trainer-consumption.mjs` (11 controlos), 50 alunos | 11/11; no código antigo falham 2 | não |
| O mesmo com 100 alunos, emulador 1.23.0 | 11/11 | não |
| Browser: `run.mjs` | 60/60, 0 erros de página | não |
| Browser: `consumption.mjs` | 5/5 | não |
| Emuladores (contas, regras, backup) | não repetidos | sim |
| Android, compilação e JUnit | — | sim |

Os controlos novos confirmam, entre outros: a lista não lê dados de treino; o
que o treinador guardou está na cópia; um comentário novo obriga a reler; depois
de eliminar um aluno não resta nada dele e os exercícios dos outros ficam todos.

O `tsc` local acusa a falta do pacote `xlsx`, que a rede deste ambiente não
deixa instalar. O CI compila com ele.

**Não testado:** Android em telemóvel ou emulador (a alteração só foi
compilada no CI), Safari, e o comportamento da cópia do aparelho num Enterprise
real.

## Para repetir

Emuladores `auth` e `firestore` (configuração em
`security/student-accounts/e2e/firebase.json`) e depois:

```
node --experimental-strip-types security/student-accounts/e2e/trainer-consumption.mjs
```

`STUDENTS=100` muda o tamanho do estúdio; `E2E_WEB_DIR` mede outra versão da
pasta `web`.

## Passos que dependem do Pedro

1. Decidir se a cópia de 10 minutos fica.
2. Cópia de segurança real ([guia](GUIA_COPIA_E_CONSUMO.md)).
3. Depois da cópia, decidir os índices, um de cada vez.
4. Auditoria do Codex, começando pelo PR #5.
5. Antes de publicar: experimentar a ficha do aluno num telemóvel
   ([lista](LISTA_VALIDACAO.md)).
