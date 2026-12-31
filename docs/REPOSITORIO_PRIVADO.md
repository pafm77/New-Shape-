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

## Plano para ficar abaixo de 1 500 minutos (NS-CLAUDE-005)

A proposta está pronta e ensaiada no GitHub na branch `development/claude-actions`,
com o detalhe em
[`docs/PROPOSTA_ACTIONS.md`](https://github.com/pafm77/New-Shape-/blob/development/claude-actions/docs/PROPOSTA_ACTIONS.md).
Não está aplicada nas branches dos outros agentes.

| Dezembro | Minutos |
|---|---|
| Como está | cerca de 2 565 |
| Com a proposta e 4 execuções completas | cerca de 1 420 |

A meta cumpre-se com **até 6 execuções completas por mês**. A estimativa anterior de
1 020 minutos estava errada: a regra podia deixar ficheiros por testar depois de um
cancelamento. O ficheiro da proposta antiga foi retirado.

Os ensaios Android em emulador, incluindo a instalação por cima da versão anterior,
continuam **obrigatórios antes de aprovar uma candidata**.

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
