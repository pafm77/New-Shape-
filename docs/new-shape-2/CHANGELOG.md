# Changelog

## 2026-12-11 — preparação da branch documental

- Consultados metadados GitHub, main, histórico de deployments Vercel e configuração técnica pertinente.
- Preparados AGENTS.md e onze documentos iniciais; configuração de bloqueio de deploy automático acrescentada ao vercel.json da branch de desenvolvimento, por autorização expressa.
- A confirmação da criação da branch, do diff e da ausência de publicação será registada no relatório de execução após escrita.
- Nenhuma alteração funcional, deploy manual, acesso a dados reais ou despesa autorizada.

## 2026-12-11 — validação documental do isolamento de publicação

- Confirmados branch e 12 documentos iniciais; registo do comando Ignored Build Step fornecido pelo proprietário e dos resultados do teste local.
- Preparados critérios da tarefa NS-TASK-003 e registadas limitações. Sem alteração funcional, regras de produção, deploy manual ou acesso a dados reais. Despesa adicional: 0 €.

## 2026-12-11 — candidato web isolado

- Configuração exclusivamente local da aplicação web na branch, emuladores independentes, guardas de execução dos testes Firestore e CI limitado à branch sem publicação.
- Testes de configuração 10/10; restantes testes pendentes. Não executar Android nem publicar. Sem dados reais ou faturação.

## 2026-12-11 — candidato Android isolado

- Preparados identificador separado, inicialização Firebase local explícita, login sintético, cache em memória, proteção de backup e bloqueio de release.
- CI Android adicionado sem publicação. Build e validação de execução por confirmar. Sem dados reais ou custos adicionais.

## 2026-12-11 — reforço dos testes de isolamento

- Registada aprovação da compilação Android e web e testes existentes.
- Adicionados smoke test de browser com SDK real, dados e PIN fictícios, rede HTTP local e inspeção do APK. Novos testes por executar; nenhuma alteração à produção.

- Corrigida incompatibilidade do runner Playwright; nenhum teste de execução web confirmado na tentativa inicial.

## 2026-12-11 — execução web validada e teste Android instrumentado

- Registada aprovação dos quatro jobs e evidências do SDK web e do APK.
- Adicionado teste Android de Auth, Firestore, telefone/PIN sintéticos em emulador descartável com regras de saída de rede. Execução por confirmar.
- Proposta UX sem alterações à interface; identidade existente preservada. Sem publicação ou despesas adicionais.

## 2026-12-11 — primeira etapa UX aprovada

- Registo NS-DEC-007; início do painel PT e pesquisa de alunos em web/Android, saudação do portal web e foco visível. Sem novas consultas Firebase ou remoção de funcionalidades.
- Diagnóstico do arranque do emulador Android reforçado; execução isolada ainda pendente.
- Compilação e QA do candidato por confirmar. Sem alterações a main, produção ou dados reais.

- Correção CI Android: localização AVD explícita e persistente, verificações antes do arranque e reforço da falha segura das regras de rede. Sem alterações funcionais ou publicação; validação CI pendente.

- Testes unitários de compatibilidade PIN nas duas plataformas; sem alteração funcional nem acesso a dados reais. Execução pendente.

- Registada aprovação dos cinco jobs CI 48902120768 e evidência da execução instrumentada Android. Não houve alteração funcional, publicação ou acesso a dados reais.

- Primeira melhoria defensiva da sincronização web e testes unitários associados; sem alteração de regras, PINs, dados, publicação ou faturação. CI pendente.

- Reforço da vinculação de estado PT e ciclo de vida das subscrições principais web, quatro testes unitários associados; CI pendente. Sem alteração a produção ou regras Firebase.

- Candidato independente de política de leitura individual e seis testes de autorização; apenas emulador. Regras existentes e aplicação não modificadas. CI pendente.

- Confirmados 6/6 testes da política experimental de leitura. Reforço da distinção de acesso à faturação e remoção do resolvedor JDK automático desnecessário no sandbox, devido a falha recorrente do CI. Novo resultado pendente. Sem publicação ou alteração de dados reais.

- Ampliação da política independente de leitura individual e dois novos casos de regressão, apenas em emulador. Registado CI 48906296809 aprovado. Nenhuma alteração às regras de publicação ou dados reais.

- Preparado ensaio de recuperação Firestore exclusivamente sintético, integrado no CI. Documentados limites e critérios de recuperação real. Sem alterações funcionais, de regras ou publicação.

- Registada recuperação sintética aprovada; preparadas primitivas independentes de verificação PIN e limite de tentativas, com seis testes. Sem serviço publicado, alterações de regras ou dados reais.

- Preparado armazenamento transacional experimental de tentativas e quatro testes de concorrência, separação e falha segura. Sem integração de produção ou alterações de regras.

- Associação de identidade experimental, redução de refrescamentos web redundantes e nove novos testes. Retry Android condicionado a falha de resolução do plugin, sem modificar versões. Nenhuma publicação, regra atual ou dado real alterado.

- Candidato Android de serialização de refrescamentos por módulo e cinco testes JUnit. Registado build web anterior aprovado e restrição de infraestrutura de autenticação. Sem alteração a produção ou faturação.

- Extensão do ensaio de recuperação a conta Auth fictícia, UID e verificação de credenciais; retry Android condicionado a erros de resolução e HTTP 429. Nenhuma alteração de dependências, produção ou dados reais.

- Política independente de leitura dos itens de plano por relação com plano pai; quatro casos adicionais. Sem alteração de regras atuais, aplicação ou dados reais.

- Registada recuperação Auth+Firestore aprovada e extensão de leitura experimental aprovada. Preparado benchmark de consultas seletivas de treino e atualização do roadmap. Sem alteração funcional ou produção.

- Benchmark seletivo aprovado. Implementado carregamento diferido de treino/avaliações na ficha PT web e proteção do relatório até carregamento inicial; quatro testes de critérios. Sem mudança a consultas globais da ficha, pagamentos, regras ou produção.

- Carregamento diferido Android na ficha, disponibilidade dos dados de relatório PDF, estado de espera dos planos e três testes JUnit. Registado CI web anterior aprovado. Sem publicação ou alteração de dados reais.

- Corrigida navegação ficha/treino Android e preservação da seleção entre atualizações. Quatro testes unitários preparados. Sem novas consultas, alteração de dados ou publicação.

- Acrescentado cenário funcional web de autenticação PT, navegação e separação de sessão com fixtures locais. Registado CI anterior aprovado. Sem mudança a app funcional, regras atuais ou produção.

- Preparada regressão web de alternância entre dois PT fictícios aprovados, usando IDs locais coincidentes em namespaces distintos e verificações de alunos e planos. Resultado CI pendente. Sem alteração funcional, regras ou produção.

- Registada decisão do proprietário de manter o tema atual e não implementar alternativas visuais. Confirmada regressão web de alternância de treinadores; CI 48997229991 com quatro jobs aprovados e falha de resolução Compose no job de execução Android. Alteração apenas documental, sem publicação ou acesso a dados reais.

- Melhorada disponibilidade de módulos secundários web durante atualização: conservar registos apresentados, não considerar o módulo pronto antes do sucesso, permitir nova tentativa após falha. Sem alteração de consultas, design, regras ou produção. CI pendente.

- NS-TASK-009: acesso direto a Conquistas na Agenda do aluno Android/web, com medalhas existentes, cálculo local, carregamento complementar explícito e aviso de histórico parcial. Sem alteração de esquema, regras, produção ou tema. CI pendente.

- NS-TASK-009/006: regressão browser do acesso às Conquistas na Agenda em duas sessões fictícias, com histórico vazio, navegação e reset de estado. CI pendente. Nenhuma alteração funcional.

## 15 de dezembro de 2026

- Reforçadas as sessões do estúdio e do aluno na web e no Android. Atualizações concorrentes de PIN e de ocupação têm verificações adicionais.
- Separados os carregamentos complementares e simplificado o cálculo de progressão das medalhas. Acrescentados testes de abertura, mudança de perfil e limiares das oito medalhas.
- Corrigida a compilação DEX na navegação Android. Ampliadas as verificações de autorização e recuperação em emuladores descartáveis.
- [Registo técnico por commit, resultados e limitações](INTERVENCAO-2026-12-15.md). Produção inalterada.

### Acesso autónomo do aluno

- Aplicada a decisão NS-DEC-009 ao portal web e móvel isolado. Entrada com o PIN existente, confirmação simulada do telemóvel para fichas sem PIN e registo autónomo com consentimento.
- Ampliados o isolamento entre alunos, os testes de sessão, o filtro da agenda e o ensaio de recuperação. Consultar o [registo técnico](ACESSO-AUTONOMO.md).

- Acrescentadas verificações de expiração e saída com ligação interrompida. A associação do aluno ao dispositivo passa a ser confirmada na transação de acesso. O navegador testa que uma nova entrada no mesmo dispositivo preserva a data dessa associação.

- NS-TASK-006: ensaio SDK web de reconexão e integridade de uma marcação semanal fictícia. Sem alteração funcional; CI pendente.

### Agenda, integridade e recuperação de ligação

- A confirmação, reposição, remoção, troca de horários, marcação manual e promoção da lista de espera passam a validar o estado atual do servidor na web e no Android.
- A submissão semanal consulta apenas a semana do aluno. Os testes cobrem seleção desatualizada, indisponibilidade, dois dispositivos e recuperação de ligação. O campo opcional de compensação passou a fazer parte do ensaio de recuperação de dados.
- O teste de reconexão web de `13de0b3` passou. Consultar os [resultados por commit](AGENDA-CONCORRENCIA.md) e a [comparação das duas plataformas](TESTS.md).

### 15 de dezembro de 2026 — portal do aluno e pesquisa de marcações

- As novas marcações verificam a lotação conhecida ao gravar. Uma seleção desatualizada deixa intacta uma indisponibilidade mais recente. Os avisos preservam a data da primeira leitura.
- A validação de [escritas no portal](ESCRITAS-PORTAL.md) foi alargada com testes de autorização, decisões simultâneas e uma matriz de 10 830 combinações. Os testes de compilação Android distinguem falhas de dependências de erros da aplicação.
- A pesquisa do PT restringe a seleção aos resultados visíveis. Ao domingo, a escolha de horários pelo aluno passa para a semana seguinte. Adaptado o comportamento de `c11acf1` com os controlos existentes.
- O [inventário funcional](FEATURES.md) identifica três remoções históricas. Não houve reposição dessas funcionalidades nem alteração dos menus.
- A criação de avisos na web confirma a identidade do PT e a ausência do documento antes de gravar. Requer ligação. A regressão verifica abertura e fecho do aviso, recusa de autoria indevida e preservação da data da primeira leitura.
