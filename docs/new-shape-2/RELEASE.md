# Release e recuperação

Referência observada em 2026-12-11: main b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe. A Vercel reportou deployment de produção READY desse commit; não foi efetuado teste funcional ao serviço.

Branch autorizada: development/new-shape-2. O vercel.json da branch deve desativar deploy automático para esta branch. Verificar diff, SHA, estado da produção e ausência de novos deployments automáticos após a escrita. Não fazer deploy manual nem considerar a branch um ambiente de teste isolado por si só. Antes de executar: separar Firebase e identificador Android de teste quando necessário; não reutilizar credenciais de produção.

Gates: inventário funcional, builds, testes de regressão e autorização, consumo medido, compatibilidade de dados, backup viável e recuperação ensaiada, aprovação do proprietário. Preservar identificador e assinatura da aplicação Android oficial. Preferir alterações compatíveis e reversíveis; migração só se necessária e autorizada.

Rollback de código não repõe dados alterados: preparar recuperação de dados separadamente. Não assumir que exportação/backup gerido está disponível sem custo. Não publicar, promover, fazer merge nem alterar produção nesta fase.

## Verificação de 2026-12-11

- Branch de desenvolvimento confirmada no SHA 5dcad7c94741ef495e1013d2b5380080fcd427cb; main permanece em b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe.
- vercel.json da branch: git.deploymentEnabled desativa a branch de desenvolvimento. O proprietário confirmou a configuração Custom do Ignored Build Step e o comando completo.
- Teste local do comando shell: main -> 1 (compilar), development/new-shape-2 -> 0 (ignorar), outra branch -> 1, variável vazia -> 1. Não se trata de um teste de integração Vercel.
- Antes desta atualização: produção READY no SHA de referência e zero deployments listados para a branch de desenvolvimento. A proteção não substitui isolamento Firebase; não publicar manualmente. Confirmar novamente os estados após alterações autorizadas.

## NS-TASK-008 — ensaio de recuperação (2026-12-12)

Preparado ensaio automatizado no CI: instância Firestore descartável com oito documentos fictícios, exportação para pasta temporária, encerramento, arranque de nova instância com importação, comparação exata dos valores, IDs, relações, hash PIN, telefones, tipos e contagens. Sem dados reais, sem credenciais, sem artefactos publicados. Resultado pendente. Este ensaio não é backup da produção nem cobre Firebase Auth, Storage, configuração de índices/regras, assinatura Android ou alterações concorrentes. Antes de qualquer publicação: inventariar todas as coleções/subcoleções e tipos, identificar método de backup completo e custo sem ativar faturação, definir janela consistente, localização cifrada e acesso autorizado, validar manifesto e recuperação isolada, definir rollback de código e dados e obter aprovação expressa. Nunca restaurar sobre produção sem aprovação. A viabilidade de backup real a custo zero está por confirmar.

- CI 48953225141: ensaio de exportação/importação sintética aprovado, oito documentos coincidentes. Não cobre Auth nem prova recuperação real. Não autoriza publicação.

## NS-TASK-008 — extensão de recuperação Auth (2026-12-12)

Candidato amplia o ensaio descartável para exportar e importar simultaneamente Auth e Firestore, criar uma conta fictícia de email/senha, confirmar o mesmo UID e autenticação após recuperação e recusar senha incorreta. O UID fictício fica apenas numa pasta temporária eliminada no final. Nenhuma credencial real, token persistido ou acesso a produção. CI pendente. Não representa recuperação de contas reais, provedores Google/telefone, claims, MFA, configuração de segurança ou ligação de todos os registos reais. Gate de publicação e aprovação do backup real mantidos.

- CI 48963420884 e 48963564061: recuperação Auth+Firestore sintética aprovada, oito registos e uma conta com UID e credenciais preservados. Não equivale a backup real. Gates de release inalterados.

## 15 de dezembro de 2026 — publicação bloqueada

Consultar o [ensaio de recuperação](RECUPERACAO-ISOLADA.md) e as [evidências da intervenção](INTERVENCAO-2026-12-15.md). A branch continua configurada para emuladores e o Android mantém desativada a variante de produção. Não promover esta branch diretamente. Faltam a decisão sobre autenticação individual, a cobertura integral de autorização, a validação de compatibilidade e a recuperação completa com custo demonstrado. Qualquer publicação precisa de autorização expressa adicional.

A [decisão de acesso autónomo](DECISIONS.md) define a experiência do aluno. O [serviço usado no ensaio](ACESSO-AUTONOMO.md) só funciona com os emuladores locais. Uma versão candidata requer verificação de identidade fora dos emuladores a custo adicional zero, validação integral das permissões e um plano de recuperação completo. A publicação continua dependente de autorização expressa.
