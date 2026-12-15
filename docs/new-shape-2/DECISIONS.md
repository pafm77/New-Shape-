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

## NS-DEC-009 — Acesso autónomo do aluno

**Aprovado por Pedro Machado em 15 de dezembro de 2026.** O aluno pode entrar num novo dispositivo sem esperar pela confirmação do treinador. A aprovação das contas profissionais mantém-se separada. Conservar os números, identificadores, PINs e registos existentes. O proprietário poderá rever a opção mais tarde.

No [ensaio do portal](ACESSO-AUTONOMO.md), o aluno usa o seu telemóvel e PIN atual. Para uma ficha sem PIN ou um novo registo, o emulador simula a verificação do telemóvel. A escolha do fluxo não autoriza contratar serviços, enviar mensagens, alterar produção ou publicar.

### Opções analisadas antes da decisão

| Critério | Confirmação individual pelo treinador | Acesso autónomo com serviço de confiança |
|---|---|---|
| Primeiro acesso | O treinador confirma a associação da conta do aluno à sua ficha num dispositivo novo. | Um serviço verifica a identidade e aplica a política de acesso sem intervenção habitual do treinador. |
| Alteração para o utilizador | Pode existir espera pela confirmação. Necessário definir o procedimento para o treinador indisponível e para a troca de dispositivo. | Menor alteração no percurso de entrada. É necessário resolver os perfis antigos sem PIN, a recuperação e os casos de identidade ambígua. |
| Custo | Permite testar a solução sem contratar infraestrutura adicional. É preciso medir o consumo e testar o comportamento no limite da quota. | Não há serviço externo aprovado. Exige prova de utilização comercial permitida, ausência de faturação adicional, tratamento de dados e disponibilidade. |
| Condições técnicas | Identidade individual persistente, validação do treinador, autorização por estúdio, confirmação de utilização única e revogação por dispositivo. | Verificação de identidade em ambiente controlado, proteção contra abuso, gestão de segredos, revogação e política de recuperação. |

A validação deve decorrer num serviço de confiança. Um atalho guardado ou um número de telemóvel isolado não comprovam a identidade. Antes de uma versão candidata, verificar a continuidade do acesso, a revogação por dispositivo, a recuperação e os custos de todas as operações.
