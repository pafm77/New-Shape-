# Matriz inicial de testes

Todos os testes abaixo estão por executar. Usar dados fictícios e ambiente isolado.

| ID | Teste | Critério de aceitação |
|---|---|---|
| NS-TEST-001 | Isolamento | Nenhuma chamada de teste a produção; configuração inválida falha de forma segura |
| NS-TEST-002 | Build web e Android | Compilação e testes de ambas as plataformas aprovados |
| NS-TEST-003 | Autorização | Acessos de outros alunos e treinadores negados |
| NS-TEST-004 | Agenda/marcações | Criar, alterar, cancelar e sincronizar sem perda ou duplicação |
| NS-TEST-005 | Planos e histórico | Atribuição, edição, histórico e feedback consistentes |
| NS-TEST-006 | Pagamentos e avaliações | Registos consistentes e permissões corretas |
| NS-TEST-007 | Cache e reconexão | Sem fuga de dados nem reenvio indevido; mudanças relevantes atualizadas |
| NS-TEST-008 | Consumo Firestore | Comparar cenários equivalentes antes/depois; distinguir operações e chamadas |
| NS-TEST-009 | Atualização/rollback | Dados preservados, versões compatíveis e recuperação ensaiada |

Registar SHA, ambiente, execução, evidência, resultado e falhas. Não inventar resultados.

## Evidência de 2026-12-11 — proteção de compilação (NS-TASK-001)

Teste de shell local, sem rede e sem credenciais, do comando fornecido pelo proprietário: main=1, development/new-shape-2=0, outra branch=1, variável vazia=1. Resultado: 4/4 comportamentos esperados. SHA de referência da branch: 5dcad7c94741ef495e1013d2b5380080fcd427cb. Não constitui execução de NS-TEST-001 (isolamento Firebase) nem prova de publicação bloqueada de ponta a ponta. Restantes testes por executar.
