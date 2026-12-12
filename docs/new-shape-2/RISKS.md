# Riscos e bloqueios

Não incluir detalhes sensíveis num repositório público. Usar registo privado autorizado para vulnerabilidades específicas.

| ID | Prioridade | Risco | Mitigação / estado |
|---|---|---|---|
| NS-RISK-001 | P0 | Publicação automática de branch de desenvolvimento | Regra vercel.json autorizada; verificar após criação |
| NS-RISK-002 | P0 | Ambiente de teste contactar dados reais | Configuração isolada e validação fail-closed; aberto |
| NS-RISK-003 | P0 | Perda ou incompatibilidade de dados | Backup viável, validação e teste de recuperação; aberto |
| NS-RISK-004 | P0 | Exposição de informação sensível | Não incluir dados pessoais, segredos ou detalhes de falhas; aberto |
| NS-RISK-005 | P1 | Esgotamento de quota Firestore | Medir baseline, otimizar e testar; aberto |

## Atualização de 2026-12-11

NS-RISK-001: mitigação configurada em duas camadas; ver RELEASE.md. Risco residual de configuração alterada, eventos externos ou deploy manual. Não considerar a proteção uma autorização de publicação. NS-RISK-002 permanece aberto e bloqueia a execução das aplicações de desenvolvimento.

## NS-RISK-002 — 2026-12-11

Mitigação web implementada em candidato; validação dinâmica em falta. Android ainda não isolado; execução proibida. Não utilizar contas reais ou integrações externas durante testes. Risco aberto.

## NS-RISK-002 — candidato Android

Proteções Android propostas no código; risco permanece aberto até confirmação da compilação, do manifest, inicialização e tráfego de execução. Não instalar nem executar em dispositivos reais. Não usar dados, contas ou serviços externos reais.

## NS-RISK-002 — evidência adicional

Smoke test web e manifest APK aprovados no CI 48878146060. Risco Android de execução permanece aberto; teste em dispositivo virtual com restrição de rede preparado. Não usar dispositivo real ou produção. A alteração visual permanece sujeita a aprovação.

## NS-RISK-002 — evidência de 2026-12-12

CI 48902120768 confirma os testes de execução isolados web e Android. Risco mitigado para os cenários testados; não generalizar a todos os fluxos. Manter a restrição de rede, a configuração fictícia e o bloqueio de release até revisão final. Segurança de autorização e preservação de dados continuam por validar.
