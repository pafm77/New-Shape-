# Segurança

Auditoria integral pendente. Prioridade P0: autenticação, autorização por perfil, isolamento de dados, regras Firestore, cache local, dependências, configuração de ambientes e dados de avaliações físicas.

A visibilidade pública do repositório foi observada; não publicar vulnerabilidades exploráveis, segredos, credenciais ou dados pessoais neste registo. Manter evidências detalhadas em canal privado autorizado.

Testes apenas em ambiente isolado. Não alterar permissões ou regras reais. Qualquer correção deve ter teste de regressão e evidência.

## NS-TASK-004 — primeira intervenção

Revisão de autorização e ciclo de vida da sessão iniciada. Candidato de melhoria da sincronização web: invalidação de pedidos secundários ao mudar o contexto, controlo de concorrência e testes unitários de ciclo de vida. Não substitui autorização no servidor; isolamento integral por aluno, revisão de regras, autenticação e compatibilidade permanecem pendentes. Não alterar regras de produção. Detalhes sensíveis não registados no repositório público. CI e regressão funcional por confirmar.

## NS-TASK-004 — identidade e subscrições

Reforço do ciclo de vida da sessão web: validação do estado PT vinculada à identidade ativa, fonte de estado por subscrição e limpeza/encerramento das subscrições principais ao mudar de contexto. Quatro testes unitários de resolução do estado PT. Sem alteração de formatos, permissões Firebase ou login de produção. Regressão integral e autorização no servidor permanecem pendentes. Não publicar.

## NS-TASK-004 — candidato independente de autorização individual (2026-12-12)

Política experimental, somente de leitura, para três categorias de registos privados, com associação de identidade provisionada por serviço de confiança e negação por omissão. Seis testes com dados fictícios verificam acesso próprio, consultas filtradas, separação entre alunos/estúdios, revogação e negação de escritas. O ficheiro experimental não substitui firestore.rules nem é referenciado por configuração de publicação. O CI carrega-o exclusivamente num emulador descartável separado da execução de regressão existente. Não representa a política completa da app. A implementação do serviço de associação, autenticação compatível com PINs existentes, autorização de escrita, outros perfis, migração e custos ainda requer análise e validação. Nenhum dado real foi consultado ou alterado; não publicar.

- CI 48906060329, SHA 88181882: seis testes da política experimental aprovados (nenhuma falha). A política é parcial: ajustada a distinção de autorização de faturação através de claim sintética de administrador e acrescentado sétimo teste. Serviço de provisionamento e atribuição real de privilégios não implementado. Não aplicar ao Firebase real. Novo CI necessário.

## 2026-12-12 — ampliação da política experimental

CI 48906296809 (af31658): cinco jobs aprovados, incluindo 22/22 testes web, 5/5 guardas de alvo, 17/17 testes de regras atuais e 7/7 testes experimentais. Expandida a política experimental de leitura individual para incluir histórico de cargas e feedback de treino; acrescentados testes de negação de escrita/eliminação e de registos sem associação individual. A política continua parcial, independente, sem integração na app ou autorização de publicação. Provisionamento de identidades, compatibilidade do login, escrita e recuperação continuam pendentes; não alterar dados ou regras de produção.

## NS-TASK-004 — verificação PIN em serviço de confiança (protótipo)

Preparadas primitivas Node independentes para verificar formato PBKDF2 existente e calcular reserva de tentativas. Limite experimental: cinco tentativas por janela de 15 minutos, incluindo sucessos; sujeito a validação de UX e segurança. Seis testes sem rede; CI pendente. Nenhum endpoint, integração de login, emissão de token, armazenamento de contador ou associação real implementado. A reserva deve ser atómica, por identidade estável e estúdio, antes da verificação, com relógio do servidor; falhas de persistência negam acesso. Exigir também controlo de abuso global, respostas indistinguíveis, política de recuperação, revogação, testes de concorrência e proteção de segredos. Não confiar no cliente para autorização; não publicar. Manter números, IDs e hashes existentes; não assumir compatibilidade de registos reais sem validação. Custo de infraestrutura de confiança ainda por confirmar.

## NS-TASK-004 — armazenamento experimental de tentativas

CI 48954799515: seis testes de primitivas PIN aprovados; quatro jobs aprovados, android-runtime em curso na verificação. Preparado protótipo independente de reserva transacional por identidade estável e estúdio, com quatro testes Firestore em emulador descartável: concorrência, separação, estado inválido e negação de acesso direto na política experimental. Sem endpoint, sem SDK privilegiado de produção, sem integração ou mudança de regras atuais. A verificação de identidade, serviço de confiança, proteção contra abuso global, controlo de custos, revogação e recuperação permanecem pendentes. Não publicar.

## 2026-12-12 — associação experimental de identidade

CI 48955290820: quatro testes de reserva transacional aprovados. Candidato de associação experimental combina reserva, validação do PIN e transação de associação; evita reatribuição ou reativação automática. Cinco testes sintéticos adicionais, incluindo concorrência e leitura autorizada. Sem endpoint, validação real de token, resolução real de identidade, emissão de token, controlo global de abuso ou integração no portal. A identidade fornecida deve ser verificada pelo serviço de confiança, nunca pelo cliente. Revogação, recuperação, compatibilidade e infraestrutura/custo ainda por validar. Não publicar.

## Infraestrutura de autenticação — restrição de custo

Consultadas fontes oficiais em 2026-12-12: Cloud Functions requer plano Blaze para publicar (https://firebase.google.com/docs/functions/); emissão de tokens e validação de identidade requerem ambiente de confiança com credenciais protegidas (https://firebase.google.com/docs/auth/admin); Vercel Hobby limita-se a uso pessoal não comercial (https://vercel.com/docs/plans/hobby). Não ativar faturação nem assumir adequação comercial do plano atual. Avaliar serviço com quota gratuita e limite rígido, termos, RGPD, residência e segurança de credenciais, e comparar com provisionamento individual por treinador sem servidor próprio. Não armazenar segredos no repositório, não publicar endpoint, não mudar login existente. Decisão de arquitetura de produção pendente; implementação em emulador continua permitida.

## Política experimental — itens de plano de treino

Ampliado o protótipo de leitura individual aos itens de planos de treino por relação com o documento pai. Quatro novos testes sintéticos: leitura/consulta própria, pequenas listas de IDs, separação, revogação, relações ausentes e negação de escrita. CI pendente. Não alterar regras atuais, esquema ou consultas da app; é necessário validar o limite de consultas dependentes das regras (incluindo os agrupamentos atuais de 30 IDs), custos e compatibilidade antes de qualquer integração. Sem publicação.

## 15 de dezembro de 2026 — proteção da sessão e ensaio de autorização

A seleção do aluno está vinculada à ficha ativa e à versão confirmada do PIN. A autorização efetiva tem de ser aplicada em ambiente de confiança. A política em `security/` permanece exclusiva do ensaio com dados fictícios e não foi instalada num projeto real. A matriz exercita 18 cenários da política experimental e dez da associação, incluindo o envio de feedback para um plano próprio, a expiração de várias sessões e a conservação das revogações no [ensaio de recuperação](RECUPERACAO-ISOLADA.md).

O [acesso autónomo](DECISIONS.md) foi aprovado e tem um [ensaio isolado no portal](ACESSO-AUTONOMO.md). Continuam em aberto a autorização integral de todas as operações, a verificação de telemóveis fora do emulador, a recuperação e os limites de utilização. A validação de feedback com plano atribuído ainda não cobre todas as variantes de títulos, nomes antigos e registos sem plano. A aplicação atual mantém a compatibilidade existente. Não promover o protótipo diretamente.

## Sessões do portal em caso de falha de ligação

No emulador, a confirmação tem uma validade experimental de oito horas para novos pedidos. A duração é uma escolha técnica de ensaio. Uma nova confirmação válida invalida os pedidos anteriores do mesmo dispositivo. A referência à ficha só é escrita pelo serviço após confirmação.

Ao sair, a aplicação retira os dados do ecrã e a identidade local. Se o serviço de acesso falhar, tenta confirmar no emulador Firestore o bloqueio da própria sessão. A permissão de recurso permite apenas bloquear. Uma indisponibilidade total impede garantir o fecho remoto imediato. Nesse caso a aplicação deve informar o aluno de que falta a confirmação do servidor. A validade avaliada pelas regras em cada pedido não garante o encerramento instantâneo de uma subscrição já aberta.

## 15 de dezembro de 2026 — integridade da agenda

O portal de ensaio valida a associação entre a resposta semanal, a semana e o aluno. O repositório Android limita o diagnóstico do Firestore à operação e ao código de erro. Os testes de [concorrência da agenda](AGENDA-CONCORRENCIA.md) usam exclusivamente identidades e informações fictícias. As verificações da aplicação complementam a autorização no servidor. A revisão integral das permissões continua aberta.

## 15 de dezembro de 2026 — autorização das escritas no portal de ensaio

No emulador, a operação semanal volta a verificar a identidade, o âmbito da ficha e as condições da semana a cada tentativa. Cabe ao serviço local calcular o efeito da seleção. O contexto usado na gravação fica sujeito à política experimental do Firestore. A aplicação não guarda credenciais do serviço. As regras experimentais são construídas em memória. Mantém-se o ficheiro de regras de produção.

A [matriz das escritas](ESCRITAS-PORTAL.md) cobre a agenda, alterações pessoais, referências aos planos de treino, avaliações, avisos e lista de espera. A inspeção dos ficheiros JavaScript gerados verifica a ausência dos identificadores conhecidos do serviço de teste. A revisão integral das autorizações continua pendente. O adaptador para emuladores é exclusivo do ensaio local e não serve para validar telemóveis reais.
