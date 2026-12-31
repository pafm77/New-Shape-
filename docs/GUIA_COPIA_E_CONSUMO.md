# Pedro: ver o consumo e fazer a cópia de segurança

Duas partes. A primeira é só olhar. A segunda **só lê** os dados; não muda nada.

## Parte 1: consumo (5 minutos, só no browser)

1. Abre <https://console.firebase.google.com> e o projeto da New Shape.
2. Canto inferior esquerdo: o plano diz **Spark** ou **Blaze**? Anota.
3. Menu **Firestore Database** → escolhe a base `ai-studio-…` → **Utilização**.
4. Escolhe 30 dias. Anota as **leituras** e **escritas** de um dia normal e do dia
   mais alto.
5. Só se for Blaze: em **Utilização e faturação**, anota o valor faturado.

Envia-me só esses números. Os nomes dos menus podem variar um pouco.
[Porque é que o plano importa](CONSUMO_FIREBASE.md#confirmar-primeiro-o-plano).

## Parte 2: cópia de segurança (20 minutos, no teu computador)

Faz a parte 1 primeiro. Escolhe uma hora sem alunos a usar a app. O computador
deve ter palavra-passe e o disco cifrado: a cópia tem dados de saúde.

**Uma vez só:** instala o [Node.js 22](https://nodejs.org) e o
[Google Cloud CLI](https://cloud.google.com/sdk/docs/install).

1. No GitHub, escolhe a branch `development/claude` → **Code** → **Download ZIP**.
   Extrai o ZIP.
2. Abre a pasta extraída. No Windows, escreve `cmd` na barra de endereço da pasta
   e carrega em Enter (no Mac, abre o Terminal nessa pasta).
3. Escreve e entra com a conta dona do projeto:

```
gcloud auth login
```

4. Escreve:

```
node scripts/backup/copia.cjs
```

5. Responde ao que aparece:
   - mostra quantos registos há → escreve `sim`;
   - **frase de cifra**, duas vezes (não aparece ao escrever). Guarda-a no teu
     gestor de palavras-passe: **sem ela a cópia não se abre**;
   - escreve `COPIAR`.
6. Na consola Firebase: **Authentication** → **Utilizadores** → ⋮ →
   **Parâmetros de hash da palavra-passe**. Copia-os para o gestor de
   palavras-passe.
7. Fecha a janela. A cópia fica na pasta `newshape-backup`, dentro da tua pasta
   pessoal. Não a ponhas no OneDrive ou Google Drive sem decidires isso.

**Podes enviar-me** a linha «Guardado e relido: …» e qualquer aviso. **Nunca**
envies o ficheiro, a frase, os parâmetros ou chaves: nem a mim, nem a outra IA,
nem para o GitHub.

Se aparecer um erro, pára e envia só a linha do erro. O acesso a um projeto real
nunca foi ensaiado: o guia foi testado com imitações do `gcloud` e da base de
dados.

## O que a cópia das contas consegue e não consegue

| Consegue | Não consegue |
|---|---|
| Identificador, e-mail e estado de cada conta | As palavras-passe (nunca são guardadas em lado nenhum) |
| Um resumo de cada palavra-passe, se a tua conta tiver permissão | Sem os parâmetros do passo 6, esses resumos não servem |
| Saber quem entra com Google | Sessões abertas: depois de repor contas, todos voltam a entrar |

- Se aparecer «contas sem resumo da palavra-passe», essas pessoas teriam de
  redefinir a palavra-passe.
- Importar contas para um projeto Firebase real **nunca foi ensaiado**.
- **Não apagues a tua conta de treinador.** Os dados do estúdio estão guardados
  sob o identificador dela.
- Um aluno que perca a conta não perde dados: recebe um novo convite.

Detalhes e restauro: [cópia e restauro](RECUPERACAO.md).
