# Cópia de segurança e restauro

Testado apenas no emulador, com dados fictícios. A cópia dos dados reais ainda não foi feita nem validada: exige autorização e a tua conta.

## O que a cópia cobre

| Parte | Ferramenta | Custo |
|---|---|---|
| Firestore (todas as coleções e subcoleções) | `scripts/backup/firestore-backup.cjs` | 0 €, conta para as 50 000 leituras diárias (uma por documento) |
| Contas Firebase Auth | `firebase auth:export` | 0 € |
| Regras, índices e código | já estão no Git | 0 € |

Não cobre as datas internas de criação e alteração que o Firestore guarda para cada documento. Os campos `createdAt` e `updatedAt` da app são copiados.

O ficheiro guarda os valores no formato nativo da API: inteiros, decimais, datas, referências, coordenadas e bytes voltam com o mesmo tipo. Leva uma soma de verificação e é recusado se for alterado.

## Fazer a cópia (quando autorizado)

Correr no teu computador, numa hora sem utilização da app (a cópia não é instantânea). Node 22 e `gcloud` com a conta dona do projeto.

```sh
mkdir -p ~/newshape-backup && chmod 700 ~/newshape-backup   # fora do repositório
NS_ACCESS_TOKEN="$(gcloud auth print-access-token)" node scripts/backup/firestore-backup.cjs export \
  --real --project <id-do-projeto> --database <id-da-base-de-dados> --out ~/newshape-backup
firebase login
firebase auth:export ~/newshape-backup/auth.json --project <id-do-projeto>
```

Os identificadores estão em `web/src/firebase.ts`. A base de dados da app tem nome próprio: sem `--database` certo, a cópia fica vazia.

Os ficheiros contêm dados pessoais e de saúde. Não os enviar para o GitHub, para o chat nem para serviços partilhados. Guardar numa pen ou pasta cifrada. A ferramenta recusa gravar dentro de um repositório.

## Provar o restauro (sempre no emulador)

```sh
firebase emulators:exec --project demo-new-shape --only firestore \
  "node scripts/backup/firestore-backup.cjs restore --project demo-new-shape --database ensaio --file ~/newshape-backup/<ficheiro>.json"
```

O resultado esperado é `missing 0, extra 0, different 0, new broken links 0`. A linha da cópia indica também quantas ligações já estavam partidas nos dados originais (por exemplo, registos de um aluno apagado); o restauro não deve criar novas.

A ferramenta não escreve em projetos reais. Restaurar em produção é uma decisão à parte, com plano próprio: as escritas diárias gratuitas são 20 000 e um restauro por cima de dados atuais pode apagar trabalho recente.

## Contas Auth

`auth:export` inclui os resumos das palavras-passe. Para os importar noutro projeto são precisos os parâmetros de cifra da consola (Authentication → Utilizadores → parâmetros de hash). Guardá-los junto da cópia.

## Provas feitas

- `node --test scripts/backup/firestore-backup.test.cjs` com o emulador Firestore: 5 testes (tipos, subcoleções, base de dados com nome, restauro sem sobrescrever, ficheiro alterado, recusa de projetos reais). Retirando cada proteção, pelo menos um teste falha.
- `scripts/synthetic-recovery.cjs` e `synthetic-auth-recovery.cjs`: export de um emulador e import noutro. A conta fictícia volta com o mesmo identificador e a mesma palavra-passe, e 44 registos ficam iguais.
- **Não provado:** os comandos `auth:export` e `auth:import` (exigem sessão real), a exportação de um projeto real e o tempo que demora com o teu volume de dados.
