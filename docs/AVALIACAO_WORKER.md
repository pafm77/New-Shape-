# Cloudflare Worker do login por telemóvel: avaliação (NS-CLAUDE-004)

Nada está publicado. Avaliação sobre o código em
`security/student-accounts/worker/`, com dados fictícios. Publicar precisa de
autorização.

**Conclusão:** serve para um piloto. Ainda não há prova para produção: faltam as
medições no painel da Cloudflare, o comportamento do Firebase perante pedidos
vindos da Cloudflare e a parte legal.

## CPU: o problema antigo não se aplica a este desenho

O protótipo anterior verificava PINs no Worker (PBKDF2, cerca de 30 ms em Node,
7 a 20 ms no painel) e ultrapassava os 10 ms do plano gratuito. Este não faz
contas com palavras-passe: quem as verifica é o Firebase.

Medido em `workerd`, o motor da Cloudflare, em local, com serviços simulados
(`worker/bench.mjs`, 1 000 pedidos por caso, duas execuções):

| Caso | CPU por pedido, limite superior |
|---|---|
| Worker vazio (custo do próprio motor) | 0,5 ms |
| Login com palavra-passe certa | 5,6 a 5,7 ms |
| Telemóvel desconhecido | 4,2 ms |
| Recuperação | 3,6 ms |
| Ligação após o login | 3,1 ms |

Os valores incluem o simulador local da base D1, que em produção não conta para
o CPU do Worker. Não são a métrica do painel nem o mesmo processador. Antes de
abrir a alunos, ler *CPU Time* no painel durante o piloto. A documentação da
Cloudflare diz que cargas com autenticação costumam usar 10 a 20 ms
([limites](https://developers.cloudflare.com/workers/platform/limits/)).

## Limites gratuitos e capacidade

Lidos no repositório oficial da documentação (`cloudflare/cloudflare-docs`,
ramo `production`, 31/12/2026).

| Limite | Workers Free / D1 Free |
|---|---|
| Pedidos | 100 000 por dia (renova à meia-noite UTC; depois, erro 1027) |
| CPU | 10 ms por pedido HTTP e por tarefa agendada (erro 1102) |
| Tarefas agendadas | 5 por conta |
| Escritas D1 | 100 000 linhas por dia |
| Leituras D1 | 5 milhões de linhas por dia |
| Espaço D1 | 500 MB por base, 5 GB por conta |
| Recuperação D1 (*Time Travel*) | 7 dias |

**Estimativa de capacidade.** Um login são cerca de 4 pedidos (login, ligação e
dois pedidos prévios do browser) e até 10 linhas escritas. O teto fica perto de
10 000 logins por dia. A sessão fica no aparelho, pelo que 500 alunos estão
muito abaixo. Cada login custa ainda cerca de 4 leituras no Firestore.

**Limites do Firebase que contam mais** (excertos de pesquisa, confirmar na
consola): 150 e-mails de recuperação por dia e **100 contas novas por hora por
endereço IP**. No dia dos convites, muitos alunos no mesmo Wi-Fi podem bater
neste segundo limite: enviar os convites por grupos.

## Segurança

| Ponto | Estado |
|---|---|
| Quem guarda e verifica palavras-passe | Firebase. O Worker recebe-as, encaminha-as e não as grava (testado) |
| Chave de administrador | Não existe. O Worker lê o Firestore com o token de quem pede |
| Telemóveis | Guardados como HMAC com um segredo |
| E-mails | **Guardados em claro** na D1: são precisos para iniciar sessão e recuperar |
| Enumeração | Mesma resposta para número desconhecido e palavra-passe errada; recuperação responde sempre igual |
| Tentativas | 5 por número e endereço e 30 por endereço em 15 min; 100 por número numa hora |
| Recuperação | 3 por número **por dia** (eram 3 por hora, o que permitia gastar metade dos e-mails diários com um só número) e 10 por endereço por hora |
| Contadores | Apagados ao fim de um dia por tarefa agendada (antes ficavam para sempre) |
| Origem | Só o site configurado. Não é uma barreira contra programas que não são browsers |

Riscos que ficam:

- Quem souber o número de um aluno pode bloquear-lhe o login durante uma hora,
  com pedidos de muitos endereços.
- Um ataque com volume esgota a quota diária. Novos logins falham até à
  meia-noite UTC; as sessões abertas continuam.
- O Firebase vê todos os logins a chegar da Cloudflare e pode limitá-los. Só se
  mede publicado.
- A conta Cloudflare passa a ser crítica: verificação em dois passos e acesso só
  do Pedro.

## Falhas e recuperação

| Falha | Efeito | Resposta |
|---|---|---|
| Worker ou D1 em baixo | Sem logins novos nem recuperação; quem tem sessão continua a usar a app | Esperar. O link antigo serve enquanto não for fechado |
| Dados D1 estragados | Logins falham | *Time Travel* até 7 dias |
| D1 ou conta perdidas | Ninguém entra de novo | **Falta um procedimento de reconstrução** (exportação do Auth mais fichas) ou novos convites |
| Segredo `PHONE_PEPPER` perdido ou trocado | Nenhum número é encontrado | Guardar uma cópia fora da Cloudflare, junto da frase da cópia de segurança |
| Chave web do Firebase rodada | Logins falham | Atualizar a variável do Worker |

Dependências externas novas: Cloudflare (Worker, D1, agendador). Já existiam:
Firebase Authentication e Firestore.

## Privacidade e RGPD

Isto não é parecer jurídico.

| Dado | Onde | Quanto tempo |
|---|---|---|
| Palavra-passe | Só em trânsito | Não é guardada |
| Telemóvel | HMAC na D1 | Enquanto houver acesso |
| E-mail | Em claro na D1 | Enquanto houver acesso |
| Endereço IP | Dentro de um resumo, na D1 | Até cerca de 48 horas |

A fazer antes de publicar: aceitar o acordo de tratamento de dados da
Cloudflare, juntar a Cloudflare à política de privacidade, e criar a base com
`--jurisdiction eu` ([localização](https://developers.cloudflare.com/d1/configuration/data-location/)).
A jurisdição fixa onde a base guarda os dados; não fixa onde o pedido é
processado. Os termos de uso comercial do plano gratuito continuam por confirmar
pelo Pedro.

## Web e Android

O Worker é usado pela app Web, incluindo em telemóveis Android e iPhone pelo
browser. A app Android nativa não tem login de aluno e não o chama.
