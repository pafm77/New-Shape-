# Proposta: gastar menos minutos de GitHub Actions

Branch `development/claude-actions`, criada de `development/antigravity`. **Não
está aplicada**: as branches dos outros agentes não foram tocadas.

## O que muda em `new-shape-isolated.yml`

- Um job `changes` compara com **o último commit que passou** nesta branch e só
  corre os jobs que leem algum dos ficheiros alterados. Um ficheiro desconhecido,
  ou não haver execução anterior com sucesso, faz correr tudo o que é rápido.
- Um push novo cancela a execução rápida anterior. Os ficheiros do push cancelado
  continuam a ser testados, porque a comparação é com o último commit que passou.
- Os três emuladores Android (`android-runtime`) só correm numa execução completa:
  branch `release/**` ou a marca de execução completa na mensagem do último commit
  (ver o topo do workflow). Uma execução completa nunca é cancelada.
- Nenhum teste foi retirado.

**Condição para aprovar uma candidata:** uma execução completa verde no commit exato.

## Estimativa (dezembro de 2026)

Repetição das 99 execuções reais do workflow com a regra nova, mais o `release-ci`
medido (282 min) e até 30 min de pushes só com documentos.

| Execuções completas por mês (41 min cada) | Total estimado |
|---|---|
| 2 | cerca de 1 330 min |
| 4 | cerca de 1 420 min |
| 6 | cerca de 1 500 min |

Sem a proposta: cerca de 2 565 min. A quota gratuita de um repositório privado é de
2 000 min. A meta de menos de 1 500 min só se cumpre com **até 6 execuções completas
por mês**, e com 6 não sobra margem. A estimativa anterior, de 1 020 min, estava errada: a regra antiga
deixava ficheiros por testar e não contava os jobs que voltam a correr depois de um
cancelamento.

Limites: a atividade de dezembro concentrou-se em três semanas; um mês inteiro ao
mesmo ritmo gasta mais. Os minutos são calculados a partir das durações, não lidos
da faturação.

## Comprovado no GitHub

- Execução completa (52975074729): os oito jobs passaram, em 10 minutos de relógio.
- Commit só com documentos (52978321523): correu apenas `changes`; os restantes
  ficaram como não executados.

## Para aplicar

1. Quem gere a branch copia `.github/workflows/new-shape-isolated.yml`,
   `scripts/ci-changes.sh` e `scripts/ci-changes.test.cjs`.
2. Retirar `development/claude-actions` da lista `branches` do workflow.
