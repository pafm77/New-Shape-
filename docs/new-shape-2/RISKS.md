# Riscos e bloqueios

Não incluir detalhes sensíveis num repositório público. Usar registo privado autorizado para vulnerabilidades específicas.

| ID | Prioridade | Risco | Mitigação / estado |
|---|---|---|---|
| NS-RISK-001 | P0 | Publicação automática de branch de desenvolvimento | Regra vercel.json autorizada; verificar após criação |
| NS-RISK-002 | P0 | Ambiente de teste contactar dados reais | Configuração isolada e validação fail-closed; aberto |
| NS-RISK-003 | P0 | Perda ou incompatibilidade de dados | Backup viável, validação e teste de recuperação; aberto |
| NS-RISK-004 | P0 | Exposição de informação sensível | Não incluir dados pessoais, segredos ou detalhes de falhas; aberto |
| NS-RISK-005 | P1 | Esgotamento de quota Firestore | Medir baseline, otimizar e testar; aberto |
