# Pedro: ver o consumo e fazer a cópia de segurança

Três partes. A primeira é só olhar. A segunda **só lê** os dados; não muda nada.
A terceira trabalha apenas no teu computador.

## Parte 1: ver os números (5 minutos, só no browser)

O plano (Spark, Enterprise, quota partilhada com outras duas bases) já
está confirmado. Faltam dois números, no dia da cópia:

1. Abre <https://console.firebase.google.com> e o projeto.
2. **Firestore Database** → base `ai-studio-…` da New Shape → **Utilização**.
   Anota os **dados guardados**, em MB.
3. Na mesma página, anota as **leituras de hoje**. Repete nas outras duas bases
   que partilham a quota e **soma as três**.

Se não encontrares o tamanho dos dados, não faças a cópia: envia-me uma captura
dessa página. Os nomes dos menus podem variar.

## Parte 2: cópia de segurança (20 minutos, no teu computador)

**Quando:** entre as **05:00 e as 07:00** (hora de Portugal). O dia da quota acaba
por volta das 08:00, por isso a essa hora já se sabe quanto foi gasto. O
computador deve ter palavra-passe e o disco cifrado: a cópia tem dados de saúde.

**Uma vez só:** instala o [Node.js 22](https://nodejs.org) e o
[Google Cloud CLI](https://cloud.google.com/sdk/docs/install).

1. No GitHub, escolhe a branch `development/claude-indices` → **Code** → **Download ZIP**.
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
   - **dados guardados**, em MB (parte 1);
   - **leituras já gastas hoje**, somando as três bases;
   - mostra o custo da cópia → escreve `sim`;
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

**A ferramenta para sozinha, sem guardar nada, quando:** o dia ficaria acima de
35 000 unidades; a quota acabou (nesse caso **não repitas nesse dia**); a base é
muito maior do que o número que escreveste; ou a resposta chega incompleta.

Se aparecer um erro, pára e envia só a linha do erro. O acesso a um projeto real
nunca foi ensaiado: o guia foi testado com imitações do `gcloud` e da base de
dados.

## Parte 3: que índices compensam (2 minutos, sem internet)

Na mesma pasta, escreve o comando com o caminho do ficheiro que a parte 2
mostrou (podes arrastar o ficheiro para a janela):

```
node indices/analisar-copia.cjs "caminho do ficheiro .json.enc"
```

Pede a frase de cifra e mostra tabelas só com nomes de coleções, contagens e
tamanhos. **Podes enviar-me essas tabelas**: não têm nomes, contactos, nem
identificadores. Com elas decide-se o que criar ([índices](INDICES_FIRESTORE.md)).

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
