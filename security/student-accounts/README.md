# Contas individuais de aluno (opção B) e convites (NS-AUTH-003)

Protótipo. Corre só no emulador, com dados fictícios. Nenhum ficheiro da app o importa e nenhuma regra de produção muda.

## Como funciona

O plano gratuito não tem código de servidor. A ligação entre uma conta Firebase e uma ficha é garantida pelas regras:

1. O treinador cria um convite de uso único, válido 7 dias. O identificador é aleatório e funciona como segredo. Um convite de ativação novo, ou uma revogação, anula os anteriores desse aluno.
2. O aluno cria a sua conta (e-mail e palavra-passe) e grava, num só lote atómico, o consumo do convite e a ligação à ficha.
3. As regras só aceitam o lote completo. Cada ficha fica com uma conta e cada conta com uma ficha.

| Documento novo (em `users/{pt}/`) | Para quê |
|---|---|
| `invites/{segredo}` | convite de ativação (ficha existente) ou de registo (aluno novo) |
| `student_access/{uid}` | ficha a que a conta pode aceder |
| `client_accounts/{ficha}` | impede uma segunda conta para a mesma ficha |
| `phone_index/{telemóvel}` | impede registar um número que já tem ficha |
| `studio_flags/registration` | o registo fica fechado até o índice de telemóveis estar criado |

Nenhum documento existente é alterado. O teste compara todos, antes e depois.

## Links no perfil do treinador

- **Entrada na app (alunos já registados):** `/aluno/entrar?pt=…`. Não contém segredos.
- **Convite para novo aluno:** `/aluno/convite?pt=…#c=…`. Um convite por pessoa. O segredo vai depois do `#`, que o browser não envia ao servidor.

Componente: `web/src/components/StudentAccountLinks.tsx`, colocado por baixo dos links atuais através da propriedade `accountLinks`. Nenhum ecrã a passa, por isso a app não muda. Os caminhos `/aluno/entrar` e `/aluno/convite` ainda não têm ecrã.

A ativação de um aluno que já tem ficha usa um convite pessoal, gerado a partir da ficha. O botão na ficha do aluno ainda não existe.

## Recuperação de acesso

| Situação | Solução |
|---|---|
| Palavra-passe esquecida | e-mail de recuperação do Firebase; o aluno não depende do treinador |
| Telemóvel novo | entrar com o mesmo e-mail e palavra-passe |
| Perdeu o acesso ao e-mail | o treinador revoga e envia novo convite |

## Correr os testes

```sh
npm install --prefix /tmp/ns-tools firebase-tools@14.27.0 firebase@11.10.0 @firebase/rules-unit-testing@4.0.1
echo '{"emulators":{"firestore":{"host":"127.0.0.1","port":8085},"auth":{"host":"127.0.0.1","port":9099},"ui":{"enabled":false}}}' > /tmp/fb-accounts.json
cp /tmp/fb-accounts.json ./fb-accounts.tmp.json
NODE_PATH=/tmp/ns-tools/node_modules /tmp/ns-tools/node_modules/.bin/firebase emulators:exec \
  --config ./fb-accounts.tmp.json --project demo-new-shape --only auth,firestore \
  "node --test --test-concurrency=1 --test-force-exit security/student-accounts/accounts.test.cjs"
rm fb-accounts.tmp.json
```

14 testes. Para confirmar que não passam por acaso, retiraram-se uma a uma nove proteções das regras (convite de outro aluno, validade, uso único, segunda conta, telemóvel repetido, leitura só da própria ficha, revogação, índice por criar, campos de mensalidade). Cada remoção fez falhar um teste.

## O que falta antes de poder ser usado

- Ecrãs do aluno (entrar, ativar, recuperar) na Web e no Android.
- Consultas da app filtradas pela ficha do aluno. As regras novas recusam ler coleções inteiras.
- Agenda e marcações (`sessions`, `weeks`) e as escritas do aluno (marcar, registar cargas, dar feedback). O protótipo só dá leitura ao aluno.
- A criação de fichas pelo treinador tem de gravar também `phone_index`.
- A regra do treinador está simplificada. Na integração mantêm-se as validações de campos das regras atuais.
- Alunos sem e-mail: exige decisão.

## Transição proposta (cada passo de publicação exige autorização)

1. Fazer cópia de segurança e provar o restauro ([RECUPERACAO](../../docs/RECUPERACAO.md)).
2. Publicar um conjunto de regras combinado: o acesso atual continua e os convites passam a ser aceites.
3. Publicar a app com os ecrãs novos, a par do link atual.
4. Criar o índice de telemóveis e resolver números repetidos ou ilegíveis que o relatório indicar. Os PINs e as fichas ficam como estão.
5. Enviar a cada aluno ativo o seu convite e acompanhar quantos ativaram.
6. Só então publicar as regras finais, que retiram o acesso pelo link atual. A proteção nova começa neste passo.

## Reversão

Repor as regras e a app anteriores. Como nada existente foi alterado, o link do aluno e o PIN voltam a funcionar de imediato (testado com as regras atuais no emulador). Os documentos novos podem ficar; apagá-los é opcional e exige autorização. As contas criadas no Firebase Auth não dão acesso a nada com as regras anteriores sem o código do estúdio.

## Consumo no plano gratuito (estimativa, não medida)

- Cada pedido do aluno custa 2 leituras de regras (3 nos exercícios de um plano). Hoje custa 1.
- Exemplo: 100 alunos, 2 aberturas por dia, 13 pedidos por abertura dá cerca de 2 900 leituras adicionais por dia, perto de 6% das 50 000 gratuitas.
- Em sentido contrário, o aluno passa a descarregar só os seus documentos. Esse ganho depende das consultas novas e ainda não foi medido.
- Autenticação: os excertos de pesquisa da documentação indicam, no plano Spark, 150 e-mails de recuperação por dia e 100 contas novas por hora por endereço IP. Confirmar na consola antes de avançar.
- Custo adicional: 0 €.
