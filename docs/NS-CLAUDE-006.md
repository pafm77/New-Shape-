# NS-CLAUDE-006: quotas reais e otimização Firebase

31 de dezembro de 2026. Nada publicado, sem merge, sem dados reais, sem índices
criados, 0 €.

| Ponto | Estado | Onde |
|---|---|---|
| 1. Documentação com os valores confirmados | concluído | [consumo](CONSUMO_FIREBASE.md) |
| 2. Impacto do login para 50 a 500 alunos | concluído, simulado | [consumo](CONSUMO_FIREBASE.md#login-individual-impacto-recalculado) |
| 3. Causas dos picos | parcial: três confirmadas no código, a principal depende da consola | [consumo](CONSUMO_FIREBASE.md#causas-possíveis-dos-picos) |
| 4. Otimizações seguras | concluído o que é código | abaixo |
| 5. Redução de 50 a 80% | **não demonstrada** | depende de índices e de medição |
| 6. Grupo abaixo de 35 000 por dia | **não demonstrado**; o pico atual já passa | |
| 7. Cópia compatível com Enterprise | parcial: documentação sim, ensaio real não | [recuperação](RECUPERACAO.md) |
| 8. Estimativa e procedimento da cópia | concluído | [guia](GUIA_COPIA_E_CONSUMO.md) |
| 9. Ferramenta com paragem segura, dados fictícios | concluído no emulador | `scripts/backup/` |
| 10. Separar a base | avaliado, sem migração | [consumo](CONSUMO_FIREBASE.md#separar-a-new-shape-no-futuro-só-avaliação) |
| 11. Login por telemóvel; e-mail só para recuperação | sem alterações | |
| 12. Dossiê de auditoria | atualizado | [dossiê](AUDITORIA_CODEX.md) |

## Alterações de código

| Commit | Alteração |
|---|---|
| `cbf8930` | vagas: não baixar a contagem a partir de marcações parciais (Web e Android) |
| `00e7be4` | um carregamento por módulo (Web; `requestGate` do trabalho do Antigravity) |
| `33602c9` | grupos de 8 planos só para contas individuais |
| `7267a59` | planos guardados sem recarregar tudo (Web) |
| `1d0d446` | o mesmo no Android |
| `d031101` | cópia numa única consulta, com orçamento e paragem |
| `48e59d0` | documentação, índices propostos e nova simulação |

A verificação das vagas no servidor parte da ideia do commit `81516d0` do
Antigravity, com uma consulta por grupo de 30 aulas em vez de uma contagem por
aula.

## Onde continuar

1. Pedro: captura da lista de índices e, se autorizado, criar os índices um a um
   ([proposta](INDICES_FIRESTORE.md)).
2. Pedro: cópia de segurança, com os dois números da consola.
3. Decidir se a correção das vagas sai num PR próprio para a `main`.
4. Auditoria do Codex.

Ferramentas: Superpowers 7.1.0 (testes primeiro e verificação) e Stop Slop.
