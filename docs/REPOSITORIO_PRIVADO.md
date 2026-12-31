# Tornar o repositório privado: avaliação

31 de dezembro de 2026. A visibilidade não foi alterada.

## Minutos do GitHub Actions

Medido pela API, de 1 a 31 de dezembro (jobs Linux, arredondados ao minuto):

| Workflow | Execuções | Minutos |
|---|---|---|
| New Shape 2 - isolated checks | 99 | 2 343 |
| Release candidate checks | 15 | 98 |
| **Total** | 114 | **2 441** |

Num repositório público os runners normais são gratuitos. Num privado, o plano GitHub Free inclui 2 000 minutos por mês. **Ao ritmo de dezembro, a quota acabava antes do fim do mês** e, sem meio de pagamento, os testes ficariam parados até ao mês seguinte.

Para caber na quota (a fazer antes de mudar):
1. Cancelar execuções ultrapassadas (`concurrency` com `cancel-in-progress`).
2. Correr os ensaios Android em emulador só a pedido.
3. Filtrar por caminhos, para alterações só de documentação não lançarem testes.

Atualização (NS-CLAUDE-003): 2 530 minutos estimados em dezembro. Os pontos 1 e 3 já estão no CI do Claude; falta o workflow dos outros agentes ([detalhe](NS-CLAUDE-003.md#github-actions)).

## Plano para ficar abaixo de 1 500 minutos (NS-CLAUDE-004)

Dezembro, contado job a job: **2 507 minutos** (2 283 do workflow dos outros
agentes, 224 do CI do Claude). Os ensaios Android em emulador são 1 266.

Repetição de dezembro com cada medida, pela mesma ordem (só o workflow dos
outros agentes):

| Medida | Minutos |
|---|---|
| Como está | 2 283 |
| Cancelar execuções ultrapassadas | 1 893 |
| Mais: cada job só quando os seus ficheiros mudam | 1 450 |
| Mais: matriz Android em emulador só para candidatas | 693 |

Com a terceira medida, mais cerca de 99 minutos do job que decide o que corre e
os 224 do CI do Claude, o total fica perto de **1 020 minutos**. É uma simulação
sobre um mês concreto, não uma garantia: não conta as execuções `[full-ci]` que
venham a ser pedidas (cerca de 30 minutos cada).

Proposta para revisão: [`actions/new-shape-isolated.proposed.yml`](actions/new-shape-isolated.proposed.yml).
Não está ativa e não mexi nas branches dos outros agentes. O filtro foi ensaiado
em local; o ficheiro nunca correu no GitHub.

Nenhum teste é apagado. Os ensaios em emulador Android, incluindo a instalação
por cima da versão anterior, correm com `[full-ci]` na mensagem do último commit
ou numa branch `release/**`, e são **obrigatórios antes de aprovar uma
candidata**. Quem aplica a proposta: o agente dono do workflow, ou o Claude com
autorização tua.

## Vercel

- Relatos da comunidade Vercel: no plano Hobby, um repositório privado só publica quando o autor do commit é o dono da conta. Publicações da `main` por merge teu não seriam afetadas; commits de agentes não publicariam. As branches dos agentes já têm a publicação bloqueada. Confirmar com o teu e-mail de commit antes de mudar.
- Os termos do plano Hobby limitam o uso comercial. Aplica-se hoje, com o repositório público ou privado.

## Agentes

| Agente | Efeito | Ação |
|---|---|---|
| Claude | mantém acesso pela aplicação GitHub instalada | confirmar o repositório na instalação |
| Codex / ChatGPT | leitura por endereço público deixa de funcionar | autorizar o repositório no conector GitHub |
| Antigravity | usa as tuas credenciais locais | confirmar `git fetch` depois da mudança |

## Resto

- Sem releases, sem GitHub Pages, sem forks e sem ligações ao GitHub dentro da app: nada deixa de funcionar para alunos.
- A `main` não tem proteção de branch hoje. Num repositório privado gratuito não a podes ativar; num público podes.
- O que já esteve público pode ter sido copiado. Passar a privado não recolhe cópias.

## Recomendação

Reduzir primeiro o consumo de Actions e só depois passar a privado.

## Fontes

Os sites oficiais estão bloqueados pela rede desta sessão. Os valores de quota e o comportamento da Vercel vêm de excertos de pesquisa e de terceiros e devem ser confirmados na tua conta.
