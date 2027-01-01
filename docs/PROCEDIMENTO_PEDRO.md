# Pedro: copiar, validar, atualizar, recuperar

Quatro passos, por esta ordem. Não avances se o passo anterior falhar.

## 1. Cópia de segurança (no teu computador, cerca de 20 minutos)

Entre as **05:00 e as 07:00**. Segue o [guia da cópia](GUIA_COPIA_E_CONSUMO.md):
descarregar o ZIP da branch `development/claude`, `gcloud auth login` e
`node scripts/backup/copia.cjs`.

## 2. Validar a cópia

- [ ] Apareceu a linha «Guardado e relido: …», com o número de documentos e contas.
- [ ] O número de fichas faz sentido para os alunos que tens.
- [ ] A frase de cifra e os parâmetros das palavras-passe estão no gestor de
      palavras-passe.
- [ ] Opcional, mais tarde: abrir outra vez o ficheiro
      (`node scripts/backup/firestore-backup.cjs check --file <ficheiro.enc>`).
- [ ] Opcional: [ensaio de restauro](RECUPERACAO.md#provar-o-restauro-com-a-cópia-real-autorização-à-parte)
      num emulador do teu computador.

Envia-me só a linha «Guardado e relido». Nunca o ficheiro, a frase ou os parâmetros.

## 3. Atualizar

**Nada disto está autorizado até dizeres.** Publicar é juntar à `main`: a Vercel
publica a Web sozinha.

### 3.1 Primeiro, só a correção de perda de planos (PR #5)

1. Esperar pela auditoria do Codex.
2. No GitHub, no PR #5: **Ready for review** → **Create a merge commit**.
   **Não uses «Squash» nem «Rebase»**: a candidata passaria a ter 5 conflitos.
3. Confirmar que a Web abre e que os planos estão lá.
4. APK: [compilar e assinar](VALIDACAO_DISPOSITIVOS.md#apk-compilar-e-assinar-com-a-chave-original)
   a partir da `main` e instalar **sem desinstalar**.

### 3.2 Depois, a candidata com o login novo desligado

Muda o consumo, a correção das vagas e a versão 2.0.1. As regras do Firebase
ficam iguais e não é preciso Worker.

1. Compilar o APK 2.0.1 a partir de `development/claude`, instalar por cima e
   fazer a [lista de validação](LISTA_VALIDACAO.md): secção 1 e os pontos «APK»
   da secção 2. Usa a base real, por isso escreve só em alunos de teste.
2. Pedir-me o pull request (ainda não existe).
3. Juntar com **Create a merge commit**.
4. Logo a seguir, os pontos da Web da secção 2. Antes de publicar não há onde os
   fazer: as pré-visualizações estão bloqueadas e o ambiente de ensaio não existe.

### 3.3 Mais tarde, o login por telemóvel

É um passo à parte, com Worker, regras e convites. Não o comeces sem o ensaio em
telemóveis ([transição](../security/student-accounts/README.md#transição-cada-passo-de-publicação-precisa-de-autorização)).

## 4. Se correr mal

| O que vês | O que fazer |
|---|---|
| A Web nova falha | Vercel → *Instant Rollback* para a versão anterior |
| O APK novo falha | Não desinstales. Pede uma correção; depois da 2.0.1, o APK antigo não instala por cima |
| Faltam dados | Não apagues nem reescrevas nada. Guarda a cópia e avisa-me |
| Aparece o aviso do limite diário | Esperar pelas 08:00. Nada foi apagado |

**O restauro para a base real não está preparado nem foi ensaiado.** A cópia
garante que os dados não se perdem; repô-los é um trabalho à parte, a planear
antes de mexer.

A tabela completa de reversão, incluindo o login novo, está em
[validação em aparelhos](VALIDACAO_DISPOSITIVOS.md#reversão).
