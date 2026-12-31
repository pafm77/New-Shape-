# Validação em aparelhos, atualização e reversão

**Nada disto pode ser feito a partir do ambiente do Claude:** não há telemóveis,
a tua chave de assinatura, o teu `google-services.json` nem uma caixa de correio.
São passos para o Pedro, e nenhum está feito.

## O que se pode testar já, e o que depende de autorização

| Teste | Já | Depende de |
|---|---|---|
| APK: assinatura e instalação por cima | sim | a tua chave |
| APK: apagar um plano «da plataforma» | com cuidado | uma conta de ensaio (ver abaixo) |
| Login por telemóvel em Android e iPhone | não | ambiente de ensaio |
| E-mail de recuperação numa caixa real | não | ambiente de ensaio |
| Convite por WhatsApp de ponta a ponta | não | ambiente de ensaio |

**Ambiente de ensaio** (a autorizar; custo 0 €): um segundo projeto Firebase só
com dados fictícios, o Worker publicado para esse projeto e uma versão Web de
ensaio. Sem isto, o login novo só pode ser ensaiado em emulador, como até agora.

A app Android fala com o projeto **real**. Para testar nela sem tocar em alunos,
entra com uma conta Google de ensaio: fica um estúdio à parte, com os seus
próprios alunos inventados. Criar essa conta escreve na base de dados real, por
isso é uma decisão tua.

## APK: compilar e assinar com a chave original

Antes, fazer a [cópia de segurança](RECUPERACAO.md) e abrir a app atual com rede,
para sincronizar.

PowerShell, na pasta do código, com o teu `google-services.json` em `app/`:

```powershell
$env:KEYSTORE_PATH = "C:\caminho\my-upload-key.jks"
$env:STORE_PASSWORD = Read-Host "Palavra-passe do cofre"
$env:KEY_PASSWORD = Read-Host "Palavra-passe da chave"
.\gradlew.bat assembleRelease
```

Confirmar que a assinatura é a mesma da app instalada (`apksigner` vem com o
Android SDK, em *build-tools*):

```powershell
apksigner verify --print-certs caminho\apk-atual.apk
apksigner verify --print-certs app\build\outputs\apk\release\app-release.apk
```

A linha `SHA-256` tem de ser igual. Se não for, **parar**: o Android recusaria a
atualização, e desinstalar apaga as preferências do telemóvel. A chave e as
palavras-passe nunca vêm para o chat nem para o GitHub.

## Passos nos aparelhos

A [lista de validação](LISTA_VALIDACAO.md) tem os passos para marcar, um a um.
No Android, instalar com `adb install -r app\build\outputs\apk\release\app-release.apk`
(ou abrir o ficheiro no telemóvel e escolher *Atualizar*), **sem desinstalar**.

## Atualização

1. Cópia de segurança e prova de restauro.
2. Confirmar na consola o plano do projeto e o consumo ([consumo](CONSUMO_FIREBASE.md)).
3. Confirmar que as regras publicadas são iguais a `firestore.rules`.
4. Só a correção de perda de planos: merge do PR #5 (a Vercel publica a Web) e
   APK novo. Não precisa de regras nem de Worker.
5. Login novo, à parte: passos em [transição](../security/student-accounts/README.md#transição-cada-passo-de-publicação-precisa-de-autorização).

## Reversão

| Situação | O que fazer | O que **não** fazer |
|---|---|---|
| Só o PR #5 publicado | *Instant Rollback* para `3f5f76d`, ou `git revert` | — |
| Login novo publicado, ainda sem alunos ativados | Retirar a variável e publicar; repor as regras | — |
| Há alunos ativados, link antigo aberto | Retirar `VITE_STUDENT_AUTH_URL` e **publicar o mesmo código**; os alunos usam o link antigo | *Instant Rollback* para uma versão anterior ao login novo: os aparelhos ativados apareceriam como pedidos de treinador |
| Link antigo já fechado | Corrigir para a frente, ou voltar a uma versão que tenha o login novo | Reabrir o link antigo, retirar a variável ou repor as regras antigas: os dados voltam a ficar expostos ou os alunos ficam sem entrada |

O APK anterior não instala por cima de um `versionCode` maior. Uma correção sai
com um `versionCode` acima. Planos já apagados só voltam com uma cópia.
