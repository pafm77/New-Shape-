# Decisões

Registo inicial; identificadores propostos a reconciliar com o Control Center.

| ID | Decisão | Estado |
|---|---|---|
| NS-DEC-001 | Preservar aplicação atual e dados existentes | Aprovado |
| NS-DEC-002 | Orçamento adicional 0 € | Aprovado |
| NS-DEC-003 | Desenvolver em branch e ambiente isolados | Aprovado; isolamento Firebase pendente |
| NS-DEC-004 | Reutilizar base de produção no lançamento se compatível; evitar migração desnecessária | Estratégia proposta |
| NS-DEC-005 | Não publicar nem modificar produção sem autorização | Aprovado |
| NS-DEC-006 | Criar branch com proteção vercel.json contra deploy automático desde o primeiro commit | Aprovado em 2026-12-11; verificar após escrita |

| NS-DEC-007 | Aprovação pelo Pedro do conceito visual New Shape 2.0; implementar incrementalmente mantendo identidade e funcionalidades existentes | Aprovado em 2026-12-11; não autoriza publicação |

| NS-DEC-008 | Pedro determinou manter o tema atual, sem implementar as propostas visuais alternativas; não efetuar novas alterações estéticas sem autorização | Aprovado em 2026-12-12; desenvolvimento técnico prossegue |

## 15 de dezembro de 2026 — decisão pendente sobre o primeiro acesso

O proprietário tem de decidir se a ativação num dispositivo novo pode exigir confirmação do treinador. A escolha altera o primeiro acesso e a recuperação de contas. Preservar os números, identificadores, PINs e registos atuais em qualquer opção. Continuam proibidos a publicação, os serviços pagos e a utilização de dados reais.

| Critério | Confirmação individual pelo treinador | Acesso autónomo com serviço de confiança |
|---|---|---|
| Primeiro acesso | O treinador confirma a associação da conta do aluno à sua ficha num dispositivo novo. | Um serviço verifica a identidade e aplica a política de acesso sem intervenção habitual do treinador. |
| Alteração para o utilizador | Pode existir espera pela confirmação. Necessário definir o procedimento para o treinador indisponível e para a troca de dispositivo. | Menor alteração no percurso de entrada. É necessário resolver os perfis antigos sem PIN, a recuperação e os casos de identidade ambígua. |
| Custo | Permite testar a solução sem contratar infraestrutura adicional. É preciso medir o consumo e testar o comportamento no limite da quota. | Não há serviço externo aprovado. Exige prova de utilização comercial permitida, ausência de faturação adicional, tratamento de dados e disponibilidade. |
| Condições técnicas | Identidade individual persistente, validação do treinador, autorização por estúdio, confirmação de utilização única e revogação por dispositivo. | Verificação de identidade em ambiente controlado, proteção contra abuso, gestão de segredos, revogação e política de recuperação. |

**Recomendação para o próximo ensaio** — testar primeiro uma confirmação individual pelo treinador num ambiente descartável. A validação da associação tem de ser independente do dispositivo do aluno. Um atalho guardado ou um número de telemóvel não basta para obter autorização. A escolha do ensaio não autoriza qualquer mudança em produção.

Em ambos os casos é necessário confirmar que a mesma pessoa conserva o acesso após atualização, um dispositivo removido fica sem acesso, não há reatribuição automática a outra ficha e duas tentativas concorrentes produzem uma única decisão consistente. Medir leituras e escritas com o fluxo completo de ativação, revogação, recuperação e mudança de treinador.
