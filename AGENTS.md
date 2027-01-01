# New Shape 2.0 — instruções de engenharia

- Repositório: pafm77/New-Shape-. Produção: main. Desenvolvimento autorizado: development/new-shape-2.
- Consultar docs/new-shape-2/ antes de trabalhar; identificar tarefa, branch, SHA e critérios de aceitação.
- Prioridades: P0 segurança, integridade e continuidade; P1 consumo Firestore e desempenho; P2 funcionalidades; P3 design opcional.
- Orçamento adicional: 0 €. Não ativar faturação nem serviços pagos.
- Não alterar main, promover releases, efetuar merges, alterar regras ou dados reais sem autorização expressa. Trabalhar apenas em branch autorizada. Preservar o bloqueio de deploy automático de vercel.json.
- Usar emulador ou projeto Firebase de testes, contas e dados fictícios; bloquear acesso a produção em builds de desenvolvimento. Não confiar apenas em variáveis opcionais ou proteção de URL. Não executar a aplicação até o isolamento de dados ser validado.
- Preservar compatibilidade Android/web e formatos de dados. Não remover funcionalidades para reduzir consumo. Alterações pequenas, reversíveis e com testes.
- Não expor credenciais, dados pessoais, informação clínica ou financeira. O repositório é público na verificação inicial: não registar detalhes sensíveis de vulnerabilidades nem segredos; usar canal privado autorizado.
- Não executar testes contra produção, nem operações destrutivas. Não declarar resultados sem evidência.
- Documentar alterações, ficheiros, testes realizados/não realizados, riscos, custos, branch e SHA. Comunicar bloqueios; não simular comunicação autónoma entre agentes.

- Decisão de 2026-12-12: manter o tema atual. Não alterar logótipo, paleta, tipografia, estilos, menus ou disposição visual sem nova autorização expressa. Preservar trabalho anterior; alterações estritamente funcionais continuam sujeitas aos critérios de segurança e regressão.

## Coordenação Antigravity / Codex / ChatGPT
- Consultar ANTIGRAVITY.md, TASKS.md, DEVELOPMENT_STATUS.md e HANDOVER.md. Não assumir comunicação automática entre ferramentas.
- Preservar integralmente todos os dados e campos antigos/desconhecidos. Não migrar produção. Validar backup e recuperação antes de publicação.
- Autorização visual posterior: plataforma web profissional inspirada na Elite Trainer, com identidade New Shape; manter visual móvel aprovado. Sem IA nem smartwatch. Conquistas na página inicial do aluno.
- Antigravity: branch dedicada development/antigravity apenas após confirmação do isolamento de deploy; sem merge automático. Enquanto não confirmada, apenas leitura ou trabalho local sem push. Registar tarefa, SHA base e ficheiros reservados antes de editar.

## Estado em 2026-12-31 (acrescentado na missão NS-CLAUDE-001)
As secções acima vêm sem alterações de `development/antigravity`. Algumas referências ficaram desatualizadas:
- `main` está em `3f5f76d` (New Shape 2.0, publicada). A versão 2.0.1 está em `development/new-shape-2.0.1`, por publicar.
- Claude trabalha em `claude/wizardly-brown-r7jd5x`, com deploy Vercel bloqueado nessa branch.
- `main` não tem bloqueio de deploy em `vercel.json`. Antes do primeiro push de uma branch nova, adicionar `git.deploymentEnabled.<branch> = false` em `vercel.json` e `web/vercel.json`.
- ANTIGRAVITY.md, TASKS.md, HANDOVER.md e `docs/new-shape-2/` existem nas branches de desenvolvimento e não na `main`.

## Ferramentas MACHADO 3.0
Guias de trabalho lidos de cópias fora do repositório. Sem hooks, plugins ou dependências na aplicação.

| Ferramenta | Versão verificada | Uso |
|---|---|---|
| Superpowers (obra/superpowers, MIT) | 7.1.0 | TDD, debugging sistemático, verificação antes de concluir |
| Stop Slop (hardikpandya/stop-slop, MIT) | commit `8da1f03` (sem número de versão no manifesto) | Revisão de texto de documentação e relatórios |
| UI UX Pro Max (nextlevelbuilder/ui-ux-pro-max-skill, MIT) | 2.15.0 | Disponibilidade confirmada; não usada (identidade visual congelada) |

Argent: não instalado.
Testes: manter `node --test` (Web) e JUnit (Android), já usados pelo projeto. Vitest e Testing Library não estão instalados.

## Estado após NS-CLAUDE-002
- Ponto de continuação em `docs/NS-CLAUDE-002.md`. Trabalho do Claude em `development/claude` (base 2.0.1); correção de perda de planos no PR #5, em rascunho.
- `security/student-accounts/` é um protótipo de emulador. Não publicar as suas regras.
- Cópias de segurança contêm dados pessoais: nunca dentro do repositório (`docs/RECUPERACAO.md`).

## Decisão do Pedro (NS-CLAUDE-003, 2026-12-31): login dos alunos
- Login = contacto telefónico + palavra-passe. O e-mail serve exclusivamente para recuperar a palavra-passe.
- Sem SMS e sem serviços pagos. Não substituir o telemóvel pelo e-mail como identificador sem autorização expressa.
- Protótipo em `security/student-accounts/` (desligado sem `VITE_STUDENT_AUTH_URL`). Não publicar Worker nem regras sem autorização.

## Estado após NS-CLAUDE-003
- Ponto de continuação em `docs/NS-CLAUDE-003.md`.
- Ao alterar `firestore.rules`, correr `python3 security/student-accounts/build-rules.py` (o CI confirma).
- Antes de concluir alterações ao login ou às regras, correr `security/student-accounts/e2e/run.mjs` (browser e emuladores).
- Ferramentas usadas: Superpowers 7.1.0, UI UX Pro Max 2.15.0 (uma consulta), Stop Slop. Argent não instalado.

## Estado após NS-CLAUDE-004
- Ponto de continuação em `docs/NS-CLAUDE-004.md`; auditoria em `docs/AUDITORIA_CODEX.md`.
- PR #5 é independente da candidata e continua em rascunho.
- Não voltar a uma versão anterior ao login individual depois de haver alunos ativados (`docs/VALIDACAO_DISPOSITIVOS.md`).
- Ferramentas usadas: Superpowers 7.1.0 e Stop Slop. Argent não instalado.

## Estado após NS-CLAUDE-005
- Ponto de continuação em `docs/NS-CLAUDE-005.md`. Candidata `cf33655`; PR #5 em rascunho.
- Proposta de CI na branch `development/claude-actions`; não a copiar sem o dono do workflow.
- Ao apagar alunos, manter a limpeza do login individual (`eraseStudentAccess`).
- Ferramentas usadas: Superpowers 7.1.0 (TDD e verificação) e Stop Slop. UI UX Pro Max não usado. Argent não instalado.

## Estado após NS-CLAUDE-006
- Ponto de continuação em `docs/NS-CLAUDE-006.md`. Candidata `48e59d0`; PR #5 em rascunho.
- Firestore Enterprise, quota diária partilhada por três bases. Uma consulta sem índice percorre a coleção inteira: evitar contagens, páginas e recargas completas. Não criar índices sem autorização.
- Não escrever `bookedCount` a partir das marcações descarregadas sem confirmar no servidor.
- Ferramentas usadas: Superpowers 7.1.0 (TDD e verificação) e Stop Slop. UI UX Pro Max não usado. Argent não instalado.

## Estado após NS-CLAUDE-007
- Ponto de continuação em `docs/NS-CLAUDE-007.md`. Proposta de índices em `development/claude-indices`; nenhum criado.
- No Enterprise, cada documento encontrado por um índice paga pelo menos 1 unidade: um índice numa consulta que devolve muito fica mais caro. Não criar índices sem autorização nem publicar índices com `firebase deploy`.
- Ferramentas usadas: Superpowers 7.1.0 (TDD e verificação) e Stop Slop. UI UX Pro Max não usado. Argent não instalado.

## Estado após NS-CLAUDE-008
- Ponto de continuação em `docs/NS-CLAUDE-008.md`. Código da candidata em `7174aa6`; PR #5 em rascunho.
- Sem índices, cada consulta paga a coleção inteira: não paginar nem pedir aluno a aluno para «poupar».
- A lista de alunos não carrega planos nem avaliações; a ficha carrega-os. Não voltar a carregá-los ao abrir o separador.
- `web/src/services/bundleCache.ts`: cópia de 10 minutos só para o treinador. Não a estender a pagamentos ou marcações sem autorização.
- Medir com `security/student-accounts/e2e/trainer-consumption.mjs`.
- Ferramentas usadas: Superpowers 7.1.0 (TDD e verificação) e Stop Slop. UI UX Pro Max não usado. Argent não instalado.

## Estado após NS-CLAUDE-009
- Ponto de continuação em `docs/NS-CLAUDE-009.md`; passos do Pedro em `docs/PROCEDIMENTO_PEDRO.md`. Código da candidata em `502fa4c`; PR #5 em rascunho, a juntar com *merge commit*.
- Atribuir, duplicar e eliminar planos leem a origem no servidor. Não voltar a passar os exercícios carregados no ecrã.
- No Android, uma gravação aplica-se com `SecondaryBundlePatch`; o registo devolvido tem de ser igual ao gravado.
- Antes de concluir alterações a dados, correr `security/student-accounts/e2e/preservation.mjs`.
- Com mais de 100 alunos fictícios, usar `VITE_E2E_ONE_QUERY_AT_A_TIME=1` no ensaio do treinador.
- Ferramentas usadas: Superpowers 7.1.0 (TDD e verificação) e Stop Slop. UI UX Pro Max não usado. Argent não instalado.

## Estado após NS-BACKUP-001
- Ponto de continuação em `docs/NS-BACKUP-001.md`. Entrega separada: `development/claude-backup`.
- A cópia real lê só a base New Shape. Não voltar a juntar código de contas à ferramenta: o Firebase Authentication é partilhado com outras aplicações. Copiar contas precisa de aprovação do Pedro.
- Não escrever nomes das outras aplicações em ficheiros do repositório.
- Ferramentas usadas: Superpowers 7.1.0 (TDD e verificação) e Stop Slop. Argent não instalado.
