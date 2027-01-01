# Login dos alunos: telemóvel e palavra-passe

Protótipo desligado por omissão. Sem a variável `VITE_STUDENT_AUTH_URL`, a app comporta-se como hoje. Nada está publicado e todos os ensaios correm em emuladores, com dados fictícios.

Decisão do Pedro (NS-CLAUDE-003): o aluno entra com **telemóvel e palavra-passe**. O e-mail serve só para recuperar a palavra-passe.

## Arquitetura

O Firebase Authentication não tem entrada nativa por telemóvel e palavra-passe. Um Cloudflare Worker (plano Free) com uma base D1 faz a ponte:

1. A app envia telemóvel e palavra-passe ao Worker.
2. O Worker procura a conta pelo telemóvel (guardado como HMAC) e pede ao Firebase Authentication que confirme a palavra-passe.
3. Só com a palavra-passe certa devolve o identificador da conta, e a app inicia sessão diretamente no Firebase.

O Firebase continua a guardar e verificar as palavras-passe. O Worker não tem chave de serviço: lê o Firestore com o token de quem pede, sujeito às regras.

### Alternativas avaliadas

| Alternativa | Porque não |
|---|---|
| E-mail inventado a partir do telemóvel | a recuperação por e-mail deixa de funcionar ou o login por telemóvel parte quando o e-mail muda |
| Consulta pública no Firestore | expõe a ligação entre telemóveis, e-mails e contas |
| Cloud Functions | exige o plano Blaze (faturação) |
| Autenticação por SMS do Firebase | paga, e a missão exclui SMS |
| Palavras-passe próprias no Worker | mecanismo improvisado, e 10 ms de CPU não chegam para um resumo forte |

### Alunos sem e-mail

A conta Firebase precisa de um endereço. Quem não dá e-mail recebe um endereço aleatório em `@sem-email.invalid` (domínio reservado, nunca entregue). O aluno não o vê nem o usa. Os testes mostram que entra pelo telemóvel, que nenhum correio é enviado para esse endereço e que pode juntar um e-mail real mais tarde sem perder o acesso. **Precisa da aprovação do Pedro**; a alternativa é exigir e-mail na ativação.

## Limites do plano gratuito

| Serviço | Limite | Origem |
|---|---|---|
| Workers Free | 100 000 pedidos/dia, 10 ms de CPU, 50 subpedidos | documentação oficial (`cloudflare/cloudflare-docs`, commit `a4608d8`) |
| D1 Free | 5 milhões de linhas lidas e 100 000 escritas por dia; 500 MB por base, 5 GB por conta | idem |
| Firebase Auth (Spark) | 150 e-mails de recuperação/dia; 100 contas novas/hora por IP | excertos de pesquisa; **confirmar na consola** |
| Firestore Enterprise (Spark, AI Studio) | 50 000 unidades de leitura e 40 000 de escrita por dia, **partilhadas por três bases** | consola e documentação ([consumo](../../docs/CONSUMO_FIREBASE.md)) |

Ultrapassado o limite, o Worker devolve erro e os novos logins falham até ao dia seguinte. As sessões abertas continuam. Os termos de uso comercial da Cloudflare não foram verificados.

## Riscos do desenho

- A palavra-passe passa pelo Worker. A Cloudflare torna-se um novo subcontratante (RGPD) e a conta precisa de verificação em dois passos.
- O Firebase pode limitar tentativas pelo endereço de saída da Cloudflare. Só se mede depois de publicar.
- Um abuso pode esgotar a quota diária de escritas do D1.
- Dois familiares com o mesmo número **e** a mesma palavra-passe são recusados; um deles precisa de recuperar ou de novo convite.
- Mudar o telemóvel na app Android não atualiza o Worker: o aluno entra com o número antigo até a ficha ser guardada na Web.
- Um número internacional não se consegue escrever no formulário atual do PT (só nove dígitos). Os dados existentes não mudam.

CPU, capacidade, segurança, falhas e RGPD: [avaliação do Worker](../../docs/AVALIACAO_WORKER.md).

## Recuperação de acesso

| Situação | Caminho |
|---|---|
| Esqueceu a palavra-passe, tem e-mail | «Esqueci-me da palavra-passe» → telemóvel → mensagem do Firebase |
| Sem e-mail, ou perdeu o e-mail | o PT usa «Repor acesso sem e-mail»: confirma a identidade presencialmente ou por videochamada, a conta antiga perde o acesso e segue um convite para o número da ficha. Fica registado no convite como foi confirmada. O PT nunca vê nem define palavras-passe |
| Telemóvel novo | mesmo número e palavra-passe |
| Mudou de número | o PT confirma a identidade e corrige a ficha na Web |
| Aparelho partilhado ou sessão esquecida | «Retirar acesso», ou o aluno muda a palavra-passe, que termina as outras sessões |

## Apagar um aluno

`Eliminar` (só o administrador) retira primeiro o acesso, os convites, a entrada do
telemóvel e a linha da D1, e depois os dados. Um número partilhado com um familiar
continua indexado, para o familiar. A conta Firebase Authentication do aluno, com o
e-mail, **fica** no projeto: apaga-se na consola (ver `docs/PRIVACIDADE_RGPD.md`).
Se a segunda parte falhar, repetir `Eliminar`.

## Transição (cada passo de publicação precisa de autorização)

1. Cópia de segurança e prova de restauro ([cópia](../../docs/BACKUP_ASUS.md)). A
   cópia das contas, ainda por aprovar, tem de existir antes de haver ativações.
2. Confirmar na consola que as regras publicadas são iguais a `firestore.rules`.
3. Criar a conta Cloudflare, a base D1 e o segredo `PHONE_PEPPER`; publicar o Worker (`worker/wrangler.example.toml`).
4. Publicar `student-accounts.rules`. O acesso atual continua aberto.
5. Definir `VITE_STUDENT_AUTH_URL` e publicar a app.
6. Piloto com 2 ou 3 alunos, depois um convite a cada aluno ativo.
7. Fechar o acesso antigo no painel do PT, em **Passagem para contas individuais**: mostra quem ainda não tem conta e pede que escrevas `FECHAR`. A app **não permite reabrir**. **O isolamento entre alunos só começa aqui**; marcar uma data, de preferência até 30 dias após o passo 6. Depois do fecho, o link antigo abre a entrada nova.
8. Mais tarde, retirar das regras as cláusulas do acesso antigo.

## Reversão

A tabela completa está em [validação em aparelhos](../../docs/VALIDACAO_DISPOSITIVOS.md#reversão). O essencial:

- **Link antigo aberto:** retirar a variável e publicar o mesmo código. Os alunos usam o link antigo como hoje.
- **Não voltar a uma versão anterior ao login** depois de haver alunos ativados: esse código toma a sessão de um aluno por um pedido de treinador.
- **Link antigo fechado:** corrigir para a frente. Reabrir só é possível na consola (`legacyAccess: true`) e volta a expor os dados; é decisão do Pedro.

Nenhum documento existente é alterado; os novos podem ficar. O ensaio no browser cobre um aluno ativado com a funcionalidade desligada: não cria pedidos de treinador, o link fechado não mostra dados de outros, e ao voltar a ligar entra com a mesma palavra-passe.

Recuperação da base D1 e das contas: [RECUPERACAO_LOGIN.md](../../docs/RECUPERACAO_LOGIN.md).

## Ficheiros

| Ficheiro | Conteúdo |
|---|---|
| `worker/` | Worker, esquema D1, exemplo de configuração, testes |
| `build-rules.py` | gera `student-accounts.rules` a partir de `firestore.rules` (o CI confirma que não divergem) |
| `rules.test.cjs`, `rule-reads.test.cjs`, `accounts.test.cjs`, `client.test.mjs` | regras, convites e biblioteca, ponta a ponta nos emuladores |
| `e2e/run.mjs` | a app inteira num browser, com os pedidos para fora bloqueados (manual, não corre no CI) |
| `web/src/services/studentAuth*.ts`, `studentAccounts.ts`, `phone.ts` | cliente |
| `web/src/components/StudentAccount*.tsx` | ecrãs, links e botões do PT |
