# Release e recuperação

Referência observada em 2026-12-11: main b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe. A Vercel reportou deployment de produção READY desse commit; não foi efetuado teste funcional ao serviço.

Branch autorizada: development/new-shape-2. O vercel.json da branch deve desativar deploy automático para esta branch. Verificar diff, SHA, estado da produção e ausência de novos deployments automáticos após a escrita. Não fazer deploy manual nem considerar a branch um ambiente de teste isolado por si só. Antes de executar: separar Firebase e identificador Android de teste quando necessário; não reutilizar credenciais de produção.

Gates: inventário funcional, builds, testes de regressão e autorização, consumo medido, compatibilidade de dados, backup viável e recuperação ensaiada, aprovação do proprietário. Preservar identificador e assinatura da aplicação Android oficial. Preferir alterações compatíveis e reversíveis; migração só se necessária e autorizada.

Rollback de código não repõe dados alterados: preparar recuperação de dados separadamente. Não assumir que exportação/backup gerido está disponível sem custo. Não publicar, promover, fazer merge nem alterar produção nesta fase.
