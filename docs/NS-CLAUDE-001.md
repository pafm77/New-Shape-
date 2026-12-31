# NS-CLAUDE-001: apagar um plano removia planos de outros alunos

Data: 2026-12-31. Branch: `claude/wizardly-brown-r7jd5x`, a partir de `main` (`3f5f76d`). Não publicado.

## Problema
"Apagar da plataforma" tratava como cópia qualquer plano com o mesmo título e a mesma divisão. Um PT com um "Treino A" criado em separado para vários alunos apagava todos ao apagar um. O código está na `main`, Web e Android.

## Correção
Dois planos estão ligados quando:
1. partilham a linhagem `sourcePlanId`; ou
2. nenhum tem `sourcePlanId`, o nome coincide e o `createdAtMillis` é idêntico (escritos no mesmo lote).

A Web passa a usar a função partilhada `findRelatedWorkoutPlans` também no repositório.

## Mudança de comportamento
Cópias antigas atribuídas em lotes diferentes, antes de existir `sourcePlanId`, deixam de ser apagadas em conjunto e de contar no total de alunos de um modelo. O PT apaga-as aluno a aluno.

## Evidência
| Verificação | Antes | Depois |
|---|---|---|
| Testes Web | 5 falhas nos 7 novos | 28/28 |
| Android no CI | 13 testes, 5 falhas | job aprovado |
| Função real no emulador (4 planos fictícios) | apagou 4 | apagou 2 (alvo e cópia ligada) |
| Aplicada sobre `development/new-shape-2.0.1` | | 34/34 testes Web |

Os testes no emulador usaram `firestore.rules` do repositório e o projeto `demo-new-shape`.

## Antes de integrar na `main`
Retirar as entradas `claude/wizardly-brown-r7jd5x` de `vercel.json`, `web/vercel.json` e `.github/workflows/release-ci.yml`. Só os dois vercel.json e o workflow entram em conflito com a 2.0.1.

O APK Android precisa de novo build assinado. A publicação Web não atualiza os telemóveis com a app nativa.

## Sem alterações
Regras Firebase, índices, dados, contas, interface e dependências.
