# Cópia de segurança e restauro

Testado apenas no emulador, com dados fictícios. **A cópia dos dados reais ainda não foi feita.** Só a fazes tu, no teu computador, depois de confirmares este procedimento.

**Forma simples:** [guia de uma página](GUIA_COPIA_E_CONSUMO.md), com um só comando. Abaixo está o detalhe e o caminho manual.

## Inventário do que existe

| Onde | O quê | Entra na cópia |
|---|---|---|
| Firestore | todas as coleções e subcoleções: fichas, contactos, PIN (resumo), planos, exercícios, cargas, avaliações, marcações, pagamentos, configurações, avisos, contas de PT | sim, automaticamente |
| Firebase Authentication | identificadores, e-mails, resumos das palavras-passe, estado das contas | sim |
| Conquistas | calculadas a partir dos dados acima | não precisam |
| Parâmetros de cifra das palavras-passe | consola Firebase | **à mão** (passo 6) |
| Folhas Google Sheets importadas | Google Drive | à mão: descarregar |
| Chave de assinatura do APK | o teu computador | à mão: sem ela não há atualizações da app |
| Regras, índices e código | GitHub | já estão guardados |

**Não recuperável pelo servidor:** preferências em cada telemóvel (lembretes, confirmações já marcadas como enviadas, avisos vistos) e alterações feitas sem rede que ainda não sincronizaram. Antes de qualquer atualização, abrir a app com rede em todos os dispositivos.

Não entram as datas internas que o Firestore guarda por documento. Os campos `createdAt` e `updatedAt` da app entram. Ficheiros em Firebase Storage: a app não usa.

## Antes de começar

| Preciso de | Detalhe |
|---|---|
| Computador teu, com palavra-passe de sessão e disco cifrado (BitLocker, FileVault) | a cópia tem dados de saúde |
| Node.js 22 e Google Cloud CLI | passo 1 |
| A conta dona do projeto Firebase | passo 3 |
| 200 MB livres | um registo típico ocupa cerca de 0,7 KB; 40 000 registos são cerca de 30 MB |
| Um gestor de palavras-passe | para a frase de cifra e os parâmetros |
| 20 a 30 minutos, numa hora sem utilização | |

## Custo e limites

**Custo em leituras (Firestore Enterprise).** Conta os dados percorridos, em
unidades de 4 KiB: cerca de **256 unidades por MB guardado**. Sem índices, cada
consulta percorre a base, por isso a ferramenta faz **uma única consulta**, sem
contar documentos antes. A versão anterior contava e pedia 300 de cada vez, o que
podia multiplicar o custo e esgotar a quota das três bases. As contas Auth não
gastam leituras do Firestore.

| Dados guardados | Unidades | Transferência aproximada |
|---|---|---|
| 5 MB | 1 280 | menos de 50 MB |
| 30 MB | 7 680 | menos de 300 MB |
| 100 MB | 25 600 | menos de 1 GB |

O limite de transferência é de 10 GiB por mês. A ferramenta recusa a cópia quando
`leituras de hoje + cópia` passa de 35 000 unidades.

## Se a recuperação for das contas

A cópia guarda as contas com os resumos das palavras-passe, nunca as palavras-passe. Para as repor é preciso, além do ficheiro, os parâmetros do passo 6. Sem eles, cada pessoa teria de redefinir a palavra-passe. Contas com Google voltam a entrar pelo Google. A importação para um projeto real nunca foi ensaiada.

## Passo a passo (computador do Pedro)

Fazer numa hora sem utilização: a cópia não é instantânea.

1. Instalar [Node.js 22](https://nodejs.org) e o [Google Cloud CLI](https://cloud.google.com/sdk/docs/install).
2. Descarregar o código da branch `development/claude` (botão *Code → Download ZIP* no GitHub) e abrir um terminal nessa pasta.
3. Iniciar sessão com a conta dona do projeto e confirmar as bases de dados:
   ```sh
   gcloud auth login
   gcloud firestore databases list --project=gen-lang-client-0155852066
   ```
   A app usa `ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c`. Se aparecer outra, por exemplo `(default)`, copiar também essa.
4. Criar a pasta da cópia **fora** da pasta do código e guardar a chave temporária de acesso:
   - Windows (PowerShell): `mkdir $HOME\newshape-backup; $env:NS_ACCESS_TOKEN = gcloud auth print-access-token`
   - Mac ou Linux: `mkdir -m 700 ~/newshape-backup; export NS_ACCESS_TOKEN="$(gcloud auth print-access-token)"`
5. Estimar, e depois copiar:
   ```sh
   node scripts/backup/firestore-backup.cjs estimate --project gen-lang-client-0155852066 --database ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c --stored-mb <MB>
   node scripts/backup/firestore-backup.cjs copy --real --project gen-lang-client-0155852066 --database ai-studio-android-newshape-d075cea5-72ee-42bf-9cf2-fa777e0d0a4c --out <pasta newshape-backup> --stored-mb <MB> --used-today <leituras de hoje>
   ```
   A ferramenta pede uma frase de cifra (12 caracteres ou mais) e que escrevas `COPIAR`. **Sem a frase, a cópia não se abre.** Guardá-la num gestor de palavras-passe.
6. Na consola Firebase, em Authentication → Utilizadores → ⋮ → *Parâmetros de hash da palavra-passe*, copiar os parâmetros para o gestor de palavras-passe. São secretos.
7. Fechar o terminal.

No fim aparece uma linha com o número de documentos, contas e ligações partidas. Essa linha pode ser partilhada. **O ficheiro, a chave e os parâmetros não vão para o GitHub, para o chat nem para qualquer serviço de IA.** A ferramenta recusa gravar dentro de um repositório.

Se aparecer `request-failed 403`, a conta não tem permissão: parar e enviar só essa linha. O acesso com `gcloud` a um projeto real ainda não foi ensaiado.

## Verificar a cópia

```sh
node scripts/backup/firestore-backup.cjs check --file <ficheiro.enc>
```

## Provar o restauro com a cópia real (autorização à parte)

Corre no teu computador, num emulador que se apaga ao fechar. Precisa de Java 21 e `npm install -g firebase-tools`.

```sh
firebase emulators:exec --project demo-new-shape --only auth,firestore \
  "node scripts/backup/firestore-backup.cjs restore --project demo-new-shape --database ensaio --file <ficheiro.enc>"
```

Resultado esperado: `missing 0, extra 0, different 0, new broken links 0` e `missing 0` nas contas.

## Restaurar em produção

A ferramenta recusa. É uma decisão à parte, com plano próprio: há 20 000 escritas gratuitas por dia e repor por cima de dados atuais pode apagar trabalho recente. A reposição das contas noutro projeto usa `firebase auth:import` com os parâmetros do passo 6.

## Provas feitas

`scripts/backup/copia.test.cjs` (comando guiado, com `gcloud` e cópia simulados): 6 testes. `scripts/backup/firestore-backup.test.cjs`, no emulador: 14 testes (tipos de valores, subcoleções sem documento pai, uma única consulta, quota esgotada, resposta incompleta, base maior do que a declarada, orçamento do dia, ficheiro cifrado e alterado, contas com o mesmo identificador e palavra-passe, recusa de restauro real). **Não provado:** leitura de um projeto real; que a consulta única funcione no Firestore Enterprise (o emulador não tem esse modo); permissões da tua conta, duração com o teu volume e importação das contas noutro projeto real.
