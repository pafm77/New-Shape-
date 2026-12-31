# NS-CLAUDE-003 — estado em 31 de dezembro de 2026

Branch `development/claude`. PR [#5](https://github.com/pafm77/New-Shape-/pull/5) em rascunho. `main` intacta em `3f5f76d`. Nada publicado, nenhum dado real tocado.

## Estado por fase

| Fase | Estado | Falta |
|---|---|---|
| 1. PR #5 | concluída | decisão de merge |
| 2. Cópia e restauro | parcial | a cópia real, no computador do Pedro |
| 3. Login por telemóvel | parcial | aprovação do Worker e publicação; ensaio em telemóvel real |
| 4. Transição | parcial | plano escrito; nenhum convite real |
| 5. Links (NS-AUTH-003) | concluída no protótipo | publicação |
| 6. Segurança e compatibilidade | parcial | notificações do sistema e PDF não ensaiados |
| 7. Consumo Firebase | parcial | só há contagens em emulador |
| 8. Actions e repositório privado | parcial | alterações no workflow dos outros agentes |
| 9. Versão candidata | parcial | APK assinado, dispositivo real, auditoria independente |

## Evidência

- Testes Web: 44.
- Emuladores (contas, Worker, regras, cliente, cópia): 59, mais os 16 de `firestore.test.js` contra as regras atuais e contra as novas.
- Browser, app completa (`security/student-accounts/e2e/run.mjs`): 41 verificações, incluindo cada escrita da área do aluno com o acesso antigo fechado. Com a funcionalidade desligada, mais 4 verificações confirmam o comportamento de hoje.
- CI verde em `06f591e` (Web com build de produção, Firestore, Android). Sem estados de publicação da Vercel.

Defeitos encontrados e corrigidos nesta missão, todos no protótipo ou no CI, nenhum em produção:

- com o acesso antigo fechado, o aluno não conseguia marcar aulas nem confirmar avisos;
- o link antigo ficava num ecrã sem saída depois do fecho;
- os testes de emulador falhavam no CI desde o primeiro commit do protótipo (saída forçada do processo).

## Consumo Firebase

Contado no browser com o emulador: a abertura da área do aluno faz 15 pedidos em desenvolvimento, 13 sem as repetições do `StrictMode`; 21 depois de percorrer os separadores.

Estimativa, **não medida**: nas regras novas, um aluno com conta paga cerca de 3 leituras de regras por pedido. Com 100 alunos e 3 aberturas por dia, são 12 000 a 21 000 leituras adicionais por dia, **24% a 42% das 50 000 gratuitas**. A estimativa de 6% da NS-CLAUDE-002 estava baixa. Durante a transição, quem usa o link antigo paga mais 1 leitura por pedido.

Antes do piloto:

1. medir na consola o consumo atual de um dia normal;
2. testar a ordem das condições (ficha própria antes do link antigo), que deve poupar 1 das 3;
3. retirar as cláusulas antigas depois do fecho.

Não retirar a leitura da ficha: é ela que corta o acesso quando o PT desativa um aluno na app Android.

A meta de reduzir 50% a 80% continua sem prova em produção.

## GitHub Actions

Dezembro, por job e arredondado ao minuto: **2 530 minutos**, dos quais 2 343 no workflow «New Shape 2 - isolated checks» (branches de outros agentes; não alterado). Um repositório privado gratuito inclui 2 000.

Neste CI: execuções ultrapassadas canceladas, pushes só de documentação ignorados, cache do npm. Nenhum teste retirado.

Recomendação ao responsável pelo outro workflow: `concurrency` com `cancel-in-progress` (42 de 97 execuções começaram com a anterior ainda a correr) e ensaios Android em emulador só a pedido (são o maior gasto). Só depois mudar a visibilidade ([avaliação](REPOSITORIO_PRIVADO.md)).

## Versão candidata

`development/claude`: 2.0.1 (`versionCode` 2), com a correção do PR #5 e o login novo desligado.

**Atualizar:** cópia de segurança → merge autorizado → a Vercel publica a Web → APK assinado para Android.

**Reverter:** ver a [tabela atualizada](VALIDACAO_DISPOSITIVOS.md#reversão) (NS-CLAUDE-004); o *Instant Rollback* deixa de ser seguro quando houver alunos ativados. O APK anterior não instala por cima de um `versionCode` maior sem desinstalar; publicar uma correção com `versionCode` 3. Planos já apagados não voltam sem cópia.

**APK (no computador do Pedro):**

```sh
export KEYSTORE_PATH=/caminho/my-upload-key.jks
export STORE_PASSWORD=... KEY_PASSWORD=...
./gradlew assembleRelease
```

A chave e as palavras-passe não entram no repositório. Sem a mesma chave da versão instalada, o Android recusa a atualização.

**Num telemóvel real, antes de publicar:**

- atualizar por cima da versão instalada e confirmar que os dados continuam;
- apagar um plano «da plataforma» e confirmar que os de outros alunos ficam;
- ativar, entrar, recuperar e sair (Android Chrome e iPhone Safari, também como app instalada);
- mensagem de recuperação recebida numa caixa real, sem ir para o lixo;
- convite enviado por WhatsApp;
- notificações antes do treino e fim do descanso.

A app Android não tem login de alunos: exige a conta Google e a «área do aluno» é um modo dessa sessão. Os alunos entram pela Web, por isso o login novo não precisa de ecrãs nativos.

## RGPD

A app trata dados de saúde (art. 9.º). Recomendações, a validar com aconselhamento jurídico:

- Avaliar por escrito a limitação de acesso comunicada ao Pedro fora deste repositório. A existência de uma fragilidade não prova que houve violação de dados.
- Havendo indícios de acesso indevido, o prazo de notificação à CNPD é de 72 horas a contar do conhecimento (art. 33.º); risco elevado obriga a informar os alunos (art. 34.º).
- Registar a avaliação, mesmo concluindo que não há violação (art. 33.º, n.º 5).
- Antes de publicar o Worker: acordo de subcontratação da Cloudflare (art. 28.º) e informação aos alunos atualizada.
- Não adiar o fecho do acesso antigo.

## Ferramentas

- Superpowers 7.1.0: testes antes da correção, debugging sistemático, verificação antes de concluir.
- UI UX Pro Max 2.15.0: uma consulta sobre formulários de autenticação.
- Stop Slop: revisão dos textos.
- Argent não instalado. Sem subagentes de revisão: a auditoria independente fica para o Codex.

Custos adicionais: 0 €.

## Ponto de continuação

1. Decisões do Pedro (merge do PR #5, cópia real, Worker, alunos sem e-mail, recuperação assistida).
2. Medir o consumo na consola e testar a ordem das condições das regras.
3. Ensaiar a reversão com um aluno já ativado.
4. Botão no painel do PT para fechar e reabrir o acesso antigo (hoje é na consola).
5. Auditoria do Codex à versão candidata.
