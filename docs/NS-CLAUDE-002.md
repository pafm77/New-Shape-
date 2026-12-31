# NS-CLAUDE-002: proteção de dados e preparação da correção

31 de dezembro de 2026.

| Fase | Estado | Onde |
|---|---|---|
| 1. Correção de perda de planos | PR #5 em rascunho, por aprovar | `claude/wizardly-brown-r7jd5x` |
| 2. Contas por aluno (opção B) | protótipo de regras e biblioteca, só emulador | `security/student-accounts/` |
| 3. Links do NS-AUTH-003 | componente pronto e desligado | `web/src/components/StudentAccountLinks.tsx` |
| 4. Cópia e restauro | ferramenta testada no emulador | `scripts/backup/`, [RECUPERACAO](RECUPERACAO.md) |
| 5. Repositório privado | avaliado, sem alterações | [REPOSITORIO_PRIVADO](REPOSITORIO_PRIVADO.md) |

`development/claude` parte de `development/new-shape-2.0.1` (`bf59112`) e inclui a correção do PR #5.

## Ponto de continuação

Por ordem:
1. Decisão sobre o PR #5 (publica a Web; o Android precisa de APK novo).
2. Decisões sobre as contas: alunos sem e-mail, convite por aluno, momento da transição.
3. Ecrãs do aluno (entrar, ativar, recuperar) e botão de convite na ficha.
4. Agenda, marcações e escritas do aluno nas regras novas. É a maior parte em falta.
5. Cópia real dos dados e restauro no emulador, com autorização.

## Ferramentas

Superpowers 7.1.0 (testes primeiro, verificação) e Stop Slop (texto). UI UX Pro Max 2.15.0 não foi necessário: o ecrã reutiliza o cartão existente. Argent não instalado. Sem dependências novas na app.
