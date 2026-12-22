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
