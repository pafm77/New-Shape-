# New Shape: cópia de segurança no ASUS

A cópia **só lê**. Não muda, apaga nem cria nada no Firebase. Lê apenas a base
Firestore da New Shape e grava um ficheiro cifrado no ASUS.

## O que leva e o que não leva

| Leva | Não leva |
|---|---|
| Todos os documentos da base New Shape, em todas as coleções e subcoleções | Contas de utilizador ([à parte](#contas-de-utilizador-operação-à-parte-por-aprovar)) |
| Todos os campos, com o tipo exato, incluindo os que a app já não usa | As outras duas aplicações do mesmo projeto |
| As relações entre documentos e os identificadores | As datas internas do Firestore por documento (os campos `createdAt` e `updatedAt` da app entram) |
| Os resumos dos PIN dos alunos, que estão nas fichas | Regras e código (estão no GitHub), chave de assinatura do APK, folhas Google Sheets, preferências guardadas em cada telemóvel |

## Antes do dia

**Não é preciso instalar nem atualizar nada no ASUS.** Estas versões já lá estão
e foram as ensaiadas:

| Para | Precisa de |
|---|---|
| Fazer a cópia | Node.js 26.15.1 e Google Cloud CLI 596.0.2 |
| Correr os testes ou o restauro de prova (opcionais) | Também Firebase CLI 16.0.1 e Java 25 (no ASUS: 25.0.5.1) |

O Firebase CLI 16.0.1 recusa arrancar com Java anterior ao 25.

1. Usa o **cmd** (menu Iniciar → escreve `cmd`), não o PowerShell: foi no cmd que
   os comandos deste guia foram ensaiados.
2. Confirma as versões:

```
node -v
gcloud --version
firebase --version
java -version
```

3. Arranja um gestor de palavras-passe para a frase de cifra.

## No dia, entre as 05:00 e as 07:00

O dia da quota acaba por volta das 08:00, por isso a essa hora já se sabe o que
foi gasto. Fecha o navegador e outros programas pesados antes de começar.

**1. Dois números, na [consola Firebase](https://console.firebase.google.com):**

- **Dados guardados** da base New Shape, em MB: Firestore Database → a base
  `ai-studio-android-newshape-…` → **Utilização**.
- **Leituras de hoje**, somando as três bases do projeto. Só os números.

Se não encontrares o tamanho, **não faças a cópia**: envia-me uma captura dessa
página, sem dados de alunos.

**2. O código:** descarrega o
[ZIP desta branch](https://github.com/pafm77/New-Shape-/archive/refs/heads/development/claude-backup.zip),
extrai-o para uma pasta nova e apaga cópias antigas deste código. Abre a pasta
que tem dentro `scripts` e `firebase.json` (o Windows costuma criar duas com o
mesmo nome, uma dentro da outra), escreve `cmd` na barra de endereço e carrega em
Enter. Todos os comandos deste guia se escrevem nessa janela.

**Testes (opcionais, sem dados reais):**

```
firebase emulators:exec --project demo-new-shape --only firestore "node --test --test-concurrency=1 scripts/backup/firestore-backup.test.cjs scripts/backup/copia.test.cjs scripts/backup/exclusivo.test.cjs"
```

No fim: `pass 33`, `fail 0`. Correm num emulador local; na primeira vez o Firebase
CLI descarrega-o.

**3. Entra com a conta dona do projeto** (abre o navegador):

```
gcloud auth login
```

**4. Faz a cópia:**

```
node scripts\backup\copia.cjs --apenas-newshape
```

| Pergunta | Resposta |
|---|---|
| Dados guardados, em MB | o número da consola |
| Leituras já gastas hoje | a soma das três bases |
| Escreve sim | `sim`, depois de veres o custo |
| Frase de cifra, duas vezes | 12 caracteres ou mais; **não aparece ao escrever**. Guarda-a já no gestor: sem ela a cópia não se abre, e não há forma de a recuperar |
| Escreve COPIAR | `COPIAR` |

**5. Fecha a sessão do Google neste computador:**

```
gcloud auth revoke
```

## Confirmar que a cópia serve

No fim aparece «Guardado e relido: … documentos» e uma contagem por coleção.

- [ ] `users/clients` é o número de fichas de alunos que esperas.
- [ ] Há `users/workout_plans`, `users/workout_plan_items`, `users/bookings` e
      `users/payments`.
- [ ] A frase está no gestor de palavras-passe.

Para voltar a abrir o ficheiro noutro dia, na pasta do código:

```
node scripts\backup\firestore-backup.cjs check --file "%USERPROFILE%\newshape-backup\NOME-DO-FICHEIRO.json.enc"
```

O ficheiro fica em `C:\Users\<tu>\newshape-backup`. A ferramenta recusa pastas do
OneDrive, Dropbox, Google Drive, iCloud e de rede, e a pasta do código. Não o
mudes para uma delas. No Windows, quem pode abrir a pasta é quem já pode abrir
a tua pasta pessoal; a proteção do conteúdo é a cifra. Uma segunda cópia numa pen tua é boa ideia: o ficheiro está
cifrado.

**Podes enviar-me** a linha «Guardado e relido» e qualquer aviso. **Nunca** o
ficheiro, a frase ou a chave.

## Quota

A leitura completa é uma única consulta. Conta os dados percorridos em blocos de
4 KiB, cerca de **256 unidades por MB guardado**
([preços](https://cloud.google.com/firestore/enterprise/pricing)). Não há escritas.

| Dados guardados | Unidades de leitura | Parte das 50 000 do dia |
|---|---|---|
| 1 MB | 256 | 0,5% |
| 10 MB | 2 560 | 5% |
| 30 MB | 7 680 | 15% |
| 100 MB | 25 600 | 51% |

A ferramenta recusa, sem ler, quando `leituras de hoje + cópia` passa de 35 000.
Para sozinha, sem guardar nada, se a quota acabar (**não repitas nesse dia**), se
a resposta vier incompleta ou vazia, ou se a base for muito maior do que o número
que escreveste. Esta última proteção não garante que a quota não foi gasta, por
isso o número da consola tem de ser o verdadeiro.

Não é preciso o plano Blaze.

## Memória no ASUS

Medido em Linux com Node 26.15.1 e uma base fictícia: 10 MB guardados ocuparam
312 MB de memória; 30 MB ocuparam 614 MB, em 5 segundos sem rede real. A última
medição no ASUS tinha cerca de 1,15 GB livres.

## Recuperação

### Provar que o ficheiro se restaura (opcional, autorização à parte)

Corre no teu computador, num emulador que se apaga ao fechar. Usa o Firebase CLI
e o Java 25 que já tens, e ocupa bastante mais memória do que a cópia. Troca só
`NOME-DO-FICHEIRO`; as barras antes das aspas são precisas.

```
firebase emulators:exec --project demo-new-shape --only firestore "node scripts/backup/firestore-backup.cjs restore --project demo-new-shape --database ensaio --file \"%USERPROFILE%\newshape-backup\NOME-DO-FICHEIRO.json.enc\""
```

Resultado esperado: `missing 0, extra 0, different 0, new broken links 0`.

### Se faltarem dados na base real

1. Não apagues nem reescrevas nada. Anota o que falta e desde quando.
2. Guarda o ficheiro da cópia como está.
3. Avisa-me.

**A ferramenta não escreve em projetos reais.** Repor dados é um trabalho à parte:
escolher os documentos, ensaiar no emulador, aprovar. Há 40 000 unidades de
escrita gratuitas por dia, partilhadas, e escrever por cima de dados atuais pode
apagar trabalho recente.

## Contas de utilizador: operação à parte, por aprovar

O Firebase Authentication é **do projeto inteiro**: uma só lista de contas para
as três aplicações. A ferramenta antiga descarregava essa lista toda, com os
e-mails e os resumos das palavras-passe. A nova não tem código para contas.

**Se já correste o comando antigo** (`copia.cjs` sem `--apenas-newshape`), esse
ficheiro tem contas das três aplicações. O comando `check` avisa. Decides tu se o
guardas ou apagas.

Sem cópia das contas, os dados continuam seguros na cópia, guardados sob o
identificador da tua conta de treinador. Por isso, **não apagues contas na
consola**. Os aparelhos anónimos dos alunos criam-se de novo sozinhos.

**Proposta, para aprovares noutra missão:** pedir ao Firebase só as contas cujo
identificador aparece na cópia da New Shape, uma a uma pelo identificador e nunca
a lista completa, para um ficheiro cifrado à parte. Os parâmetros de cifra das
palavras-passe também são do projeto inteiro e ficam fora até decidires. Esta
operação tem de existir **antes** de se ligar o login por telemóvel.

## O que foi testado, e o que não foi

Testado só com dados fictícios:

- Cópia pelo caminho real do código, com a rede desviada para o emulador: um
  único pedido, só à base New Shape.
- Restauro numa base vazia e comparação de todos os documentos e campos,
  percorrendo as bases sem usar a consulta da ferramenta. Mesmas relações.
- Duas outras bases fictícias no mesmo projeto: sem um pedido, sem uma alteração.
- Windows (executor do GitHub) com Node 26.15.1, Firebase CLI 16.0.1, Java 25 e
  Google Cloud CLI 596.0.2: os comandos deste guia escritos no cmd, a partir do
  ZIP, sem a frase aparecer no ecrã. A cópia de ensaio usa um substituto do
  `gcloud`; com o verdadeiro e sem conta, a ferramenta para sem ler nem gravar.

**Não testado:** o teu projeto real (a consulta única no Firestore Enterprise, as
permissões da tua conta, o tempo e o tamanho verdadeiros), o `gcloud` com a tua
conta e onde a consola mostra o tamanho em MB. Se algum falhar, a ferramenta para
sem guardar; envia-me só a linha do erro.
