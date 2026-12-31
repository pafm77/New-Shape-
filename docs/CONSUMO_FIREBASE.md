# Consumo Firestore do login individual (NS-CLAUDE-004)

Três tipos de números, que não se misturam:

- **Observado**: contado no emulador ou no browser, com dados fictícios.
- **Simulado**: conta feita a partir do observado e de uma utilização suposta.
- **Real**: só a consola Firebase o tem. Ainda não foi lido.

## Confirmar primeiro o plano

A página oficial de preços diz, sobre bases de dados com nome:
*"To create a named (non-default) database, you must enable billing"* e *"those
databases do not qualify for the free quota"*
([Firestore pricing](https://cloud.google.com/firestore/pricing), lida a 31/12/2026).
A New Shape usa uma base de dados com nome, criada pelo AI Studio, e a
documentação do projeto diz que o plano é Spark. Não consegui conciliar as duas
coisas a partir daqui, e não encontrei nenhuma exceção escrita para o AI Studio.

Passos (os nomes dos menus podem variar):

1. Abrir <https://console.firebase.google.com> e o projeto da New Shape.
2. Ver o nome do plano junto ao canto inferior esquerdo: **Spark** ou **Blaze**.
3. **Firestore Database**, escolher a base de dados `ai-studio-…`, separador
   **Utilização** (*Usage*).
4. Escolher os últimos 30 dias e anotar as leituras de um dia normal e do dia
   mais alto. Anotar também as escritas.
5. Se o plano for Blaze: **Utilização e faturação**, e confirmar que o valor
   faturado é 0 € e que existe um alerta de orçamento.

Enviar só esses números. Não são dados de alunos.

Enquanto isto não estiver confirmado, as percentagens abaixo valem apenas se a
base de dados tiver as 50 000 leituras gratuitas por dia.

## Regras: o que foi reduzido (observado)

As regras leem documentos para decidir cada pedido, e cada documento conta como
uma leitura, uma vez por pedido.

| Quem pede | Hoje | Protótipo anterior | Agora |
|---|---|---|---|
| Aluno com conta, por pedido | — | 3 | **2** (a autorização e a ficha) |
| Aluno com o link antigo | 1 | 2 | 2 |
| Treinador | 0 | 0 | 0 |
| Grupo de 8 planos, aluno com conta | — | 11 | **10** |

A alteração é só de ordem: cada sessão verifica primeiro o seu próprio acesso.
Ninguém ganha nem perde acessos (`build-rules.py`). Os 11 documentos num grupo
de planos ultrapassavam o limite documentado de 10 por consulta; o emulador não
o impôs, pelo que isto só apareceria em produção.

`rule-reads.test.cjs` fixa estes valores e corre no CI.

## Pedidos por abertura (observado)

Uma abertura da área do aluno com conta: 9 *listeners*, 2 consultas e 2 leituras
diretas (a autorização e a ficha). Os separadores Treino, Agenda e Avaliação
acrescentam 4 consultas mais os exercícios, em grupos de 8 planos.

Os dados devolvidos pelas consultas são os mesmos que hoje. O que muda são as
leituras das regras e as duas leituras diretas: **15 leituras a mais por
abertura** (eram 27 antes desta alteração).

## Simulação

`node security/student-accounts/simulate-reads.mjs`, com 3 planos por aluno.
Utilização **baixa**: 1 abertura por dia. **Média**: 3 aberturas, 1 passagem
pelos separadores, 3 atualizações em direto. **Alta**: 8, 3 e 10.

Leituras a mais por dia (entre parênteses, % de 50 000):

| Alunos | Baixa | Média | Alta |
|---|---|---|---|
| 50 | 750 (2%) | 2 800 (6%) | 7 700 (15%) |
| 100 | 1 500 (3%) | 5 600 (11%) | 15 400 (31%) |
| 200 | 3 000 (6%) | 11 200 (22%) | 30 800 (62%) |
| 500 | 7 500 (15%) | 28 000 (56%) | 77 000 (154%) |

A estimativa anterior para 100 alunos e 3 aberturas era 12 000 a 21 000. Com a
alteração das regras, a mesma utilização média dá cerca de 5 600.

Com 12 planos por aluno: 6 600 e 18 400 para 100 alunos (média e alta).

Faltam nestes números: o consumo de hoje (dados devolvidos, área do treinador,
Android), que só a consola mostra, e o custo de reconexões.

## O que não fiz, e porquê

| Ideia | Poupança | Razão para não avançar |
|---|---|---|
| Deixar de ler a ficha na abertura, usando o *listener* que já existe | 3 das 15 | É essa leitura que deteta o aluno desativado e termina a sessão. Mexer exige novo desenho e testes |
| Guardar a ficha do aluno no token de sessão | as 2 por pedido | Precisa de um servidor com chave de administrador, e uma desativação só valeria quando o token expirasse (até 1 hora) |
| Marcar a conta na própria ficha e dispensar a autorização | 1 por pedido em algumas consultas | A app Android grava fichas e pode apagar a marca |
| Retirar a verificação da ficha | 1 por pedido | Não: um aluno desativado no Android continuaria a entrar |
| Limitar o histórico que o aluno descarrega | cresce com o tempo | Esconderia histórico. É uma decisão do Pedro |

As consultas de marcações, pagamentos, cargas, avaliações e avisos confirmados
do aluno não têm limite de datas. São iguais a hoje e crescem com o uso; são o
próximo sítio a medir.

## Metas

A meta de reduzir 50 a 80% das operações continua **sem prova em produção**.
Este trabalho reduz o que o login novo acrescentaria; não mede o que a app gasta
hoje.
