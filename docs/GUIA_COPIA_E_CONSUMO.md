# Pedro: ver o consumo e fazer a cópia de segurança

Duas partes. A primeira é só olhar. A segunda **só lê** os dados; não muda nada.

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

## Parte 2: cópia de segurança

Segue a [cópia no ASUS](BACKUP_ASUS.md). O comando antigo, sem
`--apenas-newshape`, já não existe: descarregava as contas de todas as
aplicações do projeto.
