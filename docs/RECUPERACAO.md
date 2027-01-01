# Cópia de segurança e restauro

Há um só procedimento: **[cópia no ASUS](BACKUP_ASUS.md)** (copiar, confirmar,
recuperar e o que fica de fora). Substitui o texto anterior desta página
(NS-BACKUP-001, 1 de janeiro de 2027).

Duas diferenças em relação ao que esteve aqui:

- A cópia leva **só a base Firestore New Shape**. Já não descarrega contas do
  Firebase Authentication, que são partilhadas com as outras aplicações do
  projeto: ver [contas](BACKUP_ASUS.md#contas-de-utilizador-operação-à-parte-por-aprovar).
- Só existe o comando `node scripts/backup/copia.cjs --apenas-newshape`.
