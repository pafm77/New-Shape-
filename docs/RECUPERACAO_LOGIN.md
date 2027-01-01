# Recuperar o login dos alunos

Só se aplica depois de o login por telemóvel estar publicado. Ensaiado com dados
fictícios; **nunca correu numa conta Cloudflare nem num projeto Firebase reais**.

**Falta uma peça antes de ligar o login:** a cópia de segurança já não leva contas
(NS-BACKUP-001), e a reconstrução abaixo precisa delas. A cópia só das contas da
New Shape está [proposta](BACKUP_ASUS.md#contas-de-utilizador-operação-à-parte-por-aprovar),
por aprovar e por escrever.

## O que se pode perder, e o que não

| Onde | Guarda | Se se perder |
|---|---|---|
| Firestore | fichas, planos, historial, quem é cada conta | [restauro da cópia](RECUPERACAO.md) |
| Firebase Authentication | contas e palavras-passe (em resumo) | ver «Contas» abaixo |
| Cloudflare D1 | telemóvel (cifrado) → e-mail da conta | **reconstrói-se** a partir da cópia, sem mexer em contas |
| Segredo `PHONE_PEPPER` | a chave que cifra os telemóveis | reconstruir a D1 com um segredo novo |

Os dados de um aluno estão ligados à **ficha**, não à conta. Perder a conta de um
aluno não apaga nada dele.

## 1. Os logins deixaram de funcionar

1. A Cloudflare está em baixo? Ver <https://www.cloudflarestatus.com> e esperar.
   Quem já tem sessão continua a usar a app.
2. Depois de uma publicação do Worker: voltar à anterior com `wrangler rollback`.
3. A base está estragada há menos de 7 dias: guardar uma exportação e voltar atrás.

```sh
wrangler d1 export newshape-student-login --remote --output=antes.sql
wrangler d1 time-travel info newshape-student-login --timestamp="2027-01-01T09:00:00+00:00"
wrangler d1 time-travel restore newshape-student-login --timestamp="2027-01-01T09:00:00+00:00"
```

`antes.sql` tem e-mails: fora da pasta do código, e apagar no fim.

## 2. A base, o segredo ou a conta Cloudflare perderam-se

Publicar precisa de autorização do Pedro, como da primeira vez.

1. Fazer uma cópia nova, **com as contas** (a operação à parte). Uma cópia antiga
   deixa de fora quem ativou a conta depois dela.
2. Gerar um segredo novo no gestor de palavras-passe (32 caracteres).
3. Reconstruir, numa pasta fora do código:

```sh
node --experimental-strip-types security/student-accounts/worker/rebuild.mjs \
  --file <copia.json.enc> --studios <uid do treinador> --out <pasta>
```

   A ferramenta pede a frase da cópia e o segredo, mostra quantos logins
   reconstruiu e que fichas deixou de fora, com o motivo.

4. Criar uma base **nova** e carregar. A antiga fica como está.

```sh
wrangler d1 create newshape-student-login-2 --jurisdiction=eu
wrangler d1 execute newshape-student-login-2 --remote --file=security/student-accounts/worker/schema.sql
wrangler d1 execute newshape-student-login-2 --remote --file=<pasta>/rebuild-logins-….sql
```

5. Apontar o Worker para a base nova (`wrangler.toml`), definir o segredo
   (`wrangler secret put PHONE_PEPPER`) e publicar.
6. Se o endereço do Worker mudou, mudar `VITE_STUDENT_AUTH_URL` e publicar a Web.
7. Entrar com uma conta de ensaio. Apagar o ficheiro `.sql`.

Os alunos entram com o mesmo telemóvel e a mesma palavra-passe.

Ficam de fora, de propósito: acessos retirados, fichas desativadas, contas
desativadas e números inválidos.

## 3. Contas do Firebase

| Caso | Recuperação |
|---|---|
| Um aluno sem conta ou sem acesso | «Repor acesso sem e-mail» na ficha: novo convite, mesmos dados |
| Muitas contas de alunos apagadas | um convite a cada um; ou importar da cópia (abaixo) |
| **Conta do treinador** apagada | **crítico**: os dados do estúdio estão guardados sob o identificador dessa conta. Uma conta nova não os vê. Só a importação com o mesmo identificador resolve |

Importar contas usa `firebase auth:import` com os parâmetros de hash guardados à
parte. **Nunca foi
ensaiado num projeto real** e uma importação sobrepõe contas com o mesmo
identificador: só com um plano aprovado. Não apagar contas na consola.

## Provas

`worker.test.mjs`, no emulador: perda da base, reconstrução com segredo novo,
entrada de três alunos (dois com o mesmo telemóvel, um sem e-mail), exclusão de
revogados e desativados, recusa de gravar dentro do código. O ficheiro gerado,
com 500 logins fictícios, foi carregado numa D1 local com `wrangler` 4.
`time-travel`, `rollback` e tudo o que usa `--remote` não foram ensaiados.
