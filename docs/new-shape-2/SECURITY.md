# Segurança

Auditoria integral pendente. Prioridade P0: autenticação, autorização por perfil, isolamento de dados, regras Firestore, cache local, dependências, configuração de ambientes e dados de avaliações físicas.

A visibilidade pública do repositório foi observada; não publicar vulnerabilidades exploráveis, segredos, credenciais ou dados pessoais neste registo. Manter evidências detalhadas em canal privado autorizado.

Testes apenas em ambiente isolado. Não alterar permissões ou regras reais. Qualquer correção deve ter teste de regressão e evidência.

## NS-TASK-004 — primeira intervenção

Revisão de autorização e ciclo de vida da sessão iniciada. Candidato de melhoria da sincronização web: invalidação de pedidos secundários ao mudar o contexto, controlo de concorrência e testes unitários de ciclo de vida. Não substitui autorização no servidor; isolamento integral por aluno, revisão de regras, autenticação e compatibilidade permanecem pendentes. Não alterar regras de produção. Detalhes sensíveis não registados no repositório público. CI e regressão funcional por confirmar.

## NS-TASK-004 — identidade e subscrições

Reforço do ciclo de vida da sessão web: validação do estado PT vinculada à identidade ativa, fonte de estado por subscrição e limpeza/encerramento das subscrições principais ao mudar de contexto. Quatro testes unitários de resolução do estado PT. Sem alteração de formatos, permissões Firebase ou login de produção. Regressão integral e autorização no servidor permanecem pendentes. Não publicar.
