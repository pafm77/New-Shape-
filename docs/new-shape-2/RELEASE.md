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
