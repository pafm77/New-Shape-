# Dossiê para auditoria independente (Codex)

31 de dezembro de 2026. Preparado pelo Claude na NS-CLAUDE-004. Nada foi
publicado, integrado na `main` ou aplicado a dados reais.

O repositório é público: a fragilidade de privacidade do acesso atual dos alunos
não é descrita aqui. O Pedro tem a descrição; pedir-lha antes de auditar as
regras.

## Duas entregas separadas

| | A. Correção urgente de perda de planos | B. Candidata 2.0.1 com login individual |
|---|---|---|
| Onde | PR #5 (rascunho), `claude/wizardly-brown-r7jd5x` | `development/claude` |
| SHA exato | `88c3a52151b4e74f2ef76dbae9a89da06ce0028a` | `ebd46b673044bf9e15670510aafdefc13e7e3a5c` |
| Base | `main` `3f5f76d` | `main` `3f5f76d`, com 2.0.1 (`bf59112`) e A |
| Publicar exige | merge e APK | o mesmo, mais regras, Worker, convites e transição |
| Depende da outra | **não** | contém A |

Os commits de `development/claude` posteriores a `ebd46b6` só mudam documentação.
Confirmar com `git diff --name-only ebd46b6 origin/development/claude`.

**A pode ser aprovada sozinha.**

## A. PR #5

**Defeito (em produção):** apagar um plano «da plataforma» apagava também planos
de outros alunos só por terem o mesmo título e divisão.

**Correção:** dois planos só são o mesmo quando há linhagem gravada
(`templatePlanId`). A data de criação igual não conta. Em caso de dúvida, o plano
fica. Cada plano é apagado num lote atómico com os seus exercícios; históricos de
carga não são apagados. Web e Android.

**Ficheiros:** `web/src/types/studio.ts`, `web/src/services/firestoreRepository.ts`,
`ClientWorkoutPlansCard` (Web e Android), `StudioModels.kt`,
`FirestoreStudioRepository.kt`, `NewShapeViewModel.kt`, quatro ficheiros de teste,
`vercel.json` e `release-ci.yml`.

**Evidência:** CI `web` e `android` verde em `88c3a52`.

**Muda o comportamento:** cópias antigas sem linhagem passam a apagar-se uma a uma.

**Não testado:** o diálogo num browser nesta versão exata e o APK num telemóvel.

**Pontos a atacar:** linhagens erradas em dados antigos; apagar em dois aparelhos
ao mesmo tempo; Android antigo a escrever sem `templatePlanId`.

## B. Candidata

### Alterações desde a produção

Em `app/` e `web/src/`: 37 ficheiros, +4077 −546. `firestore.rules` é igual à da
`main`.

- 2.0.1 (outros agentes): conquistas, vários planos por aluno, janelas de PDF,
  menos leituras no Android, `versionCode` 2.
- A correção A.
- Login por telemóvel e palavra-passe, convites, recuperação e transição,
  **desligados** sem `VITE_STUDENT_AUTH_URL`.
- Deploy bloqueado nas branches de trabalho (`vercel.json`).

### Arquitetura do login

```
Aluno (Web) --telemóvel+palavra-passe--> Worker Cloudflare --> Firebase Auth
    |                                        |  D1: HMAC do telemóvel -> e-mail
    |                                        v
    +-- sessão Firebase ------------> Firestore (regras: student_access/{uid})
```

- O Firebase guarda e verifica as palavras-passe. O Worker não tem chave de
  administrador nem as grava.
- A conta só ganha acesso com um convite do treinador, ligado à ficha existente.
  Nenhuma ficha, identificador ou relação é reescrita.
- Sem e-mail: identificador interno aleatório. Recuperação pelo treinador, com
  verificação presencial ou por vídeo; o acesso antigo é retirado.
- O fecho do acesso antigo faz-se na app e a app não o pode desfazer.

Detalhe: [`security/student-accounts/README.md`](../security/student-accounts/README.md).

### Segurança

| Verificado (emulador) | Onde |
|---|---|
| Um aluno não lê nem escreve dados de outro | `rules.test.cjs` |
| Aluno desativado ou com acesso retirado deixa de ler | `rules.test.cjs`, `accounts.test.cjs` |
| Convite expira, não se reutiliza e não serve outra ficha | `accounts.test.cjs` |
| Registos existentes ficam byte a byte iguais | `accounts.test.cjs` |
| Recusa de acessos do treinador e do aluno iguais à produção | `firestore.test.js` com as duas regras |
| Sessão de aluno nunca vira pedido de treinador | `run.mjs`, `student-session-marker.test.mjs` |

As regras novas geram-se de `firestore.rules` com `build-rules.py`; o CI falha se
divergirem. **Auditar em especial:** a reordenação de condições nesse script, o
limite de 10 acessos por consulta (o emulador não o impõe) e o bloqueio por
tentativas, que um terceiro que saiba o número pode provocar.

### Integridade dos dados

- O login só cria documentos novos.
- Associação de planos: ver A.
- Ativação repetida não duplica contas nem fichas.
- Reversão ensaiada com um aluno fictício ativado:
  [tabela](VALIDACAO_DISPOSITIVOS.md#reversão). Depois de haver ativações, voltar
  a uma versão anterior ao login **não é seguro**.

### Consumo Firebase

[`CONSUMO_FIREBASE.md`](CONSUMO_FIREBASE.md). Observado: 15 leituras a mais por
abertura (eram 27). Simulado, 100 alunos: 1 500 a 15 400 por dia. Real: não lido.
**Por confirmar:** a página de preços diz que bases de dados com nome exigem
faturação e não têm quota gratuita; a documentação do projeto diz Spark. A meta
de 50 a 80% não está demonstrada.

### Infraestrutura

- [Worker](AVALIACAO_WORKER.md): 3 a 6 ms de CPU em `workerd` local; serve para
  piloto, sem prova para produção.
- [Actions e repositório privado](REPOSITORIO_PRIVADO.md): 2 507 minutos em
  dezembro; proposta não aplicada, simulada em cerca de 1 020.

### Backup e recuperação

[`RECUPERACAO.md`](RECUPERACAO.md). Ferramenta cifrada, só de leitura na origem;
o restauro só aceita o emulador. Ensaiada com dados fictícios. **Nunca correu
contra um projeto real.** As contas do Firebase Auth não vão na cópia Firestore.

## Testes em `ebd46b6`

| Conjunto | Resultado local | No CI |
|---|---|---|
| Emuladores: contas, Worker, regras, leituras, cliente, backup | 67/67 | sim |
| `firestore.test.js` com regras de produção | 16/16 | sim |
| `firestore.test.js` com regras geradas | 16/16 | sim |
| Web, unitários | 46/46 | sim |
| Browser (Chromium) e emuladores | 56/56, 0 erros de página (duas execuções) | **não** |
| Android: compilação e JUnit | — | sim |
| Android em emulador (arranque e atualização) | **não corrido nesta candidata** | o workflow só existe nas branches dos outros agentes |

O estado do CI no GitHub vê-se no separador Actions para o SHA acima.

Para repetir o ensaio no browser: emuladores `auth` e `firestore` e depois
`node --experimental-strip-types security/student-accounts/e2e/run.mjs` (variáveis
no início do ficheiro).

## Riscos pendentes, por gravidade

1. A perda de planos continua em produção até A ser publicada.
2. A fragilidade de privacidade continua até B estar publicada **e** o acesso
   antigo fechado.
3. Não há cópia de segurança real comprovada.
4. Plano Firebase e faturação da base de dados por confirmar.
5. Nada testado em telemóveis reais, iPhone, caixa de e-mail real ou WhatsApp.
6. Worker: CPU e limites do Firebase só se medem publicado; falta reconstruir a D1
   em caso de perda.
7. RGPD: Cloudflare como novo subcontratante; e-mails em claro na D1; a
   fragilidade atual precisa de avaliação jurídica, sem assumir que houve
   violação.
8. Android: a app nativa não tem login de aluno; o APK e a assinatura dependem do
   Pedro.

**B não está pronta para produção.**
