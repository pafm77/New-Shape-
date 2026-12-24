# Avaliação técnica — Cloudflare Workers Free para autenticação segura (2.0.1)

> **Estado:** avaliação e protótipo isolado apenas. **Nada foi provisionado,
> publicado nem ligado à app.** Orçamento: **0 €**. Nenhuma alteração em `main`,
> Firebase de produção, Vercel ou domínio.

## 1. Porque é que o Vercel Hobby não serve

Os termos da Vercel restringem o plano **Hobby** a utilização pessoal e não
comercial (`https://vercel.com/legal/terms`). A New Shape é uma ferramenta de
um negócio (estúdio de treino pessoal), pelo que não se deve assumir que o
Vercel Hobby é elegível para um endpoint de autenticação nem para o alojamento
a longo prazo. (Nota: mudar o alojamento da app atual exige decisão separada do
Pedro; fora de âmbito desta fase.)

## 2. Resultado da avaliação — Cloudflare Workers Free

| Critério | Resultado | Observação |
|---|---|---|
| **Custo** | **0 €** | Plano Workers Free, sem cartão nem faturação ativada |
| **Uso comercial** | **Permitido (com ressalvas)** | O Self-Serve Subscription Agreement da Cloudflare não tem proibição de uso comercial no plano Free; não há SLA nem suporte técnico dedicado. Recomenda-se ao Pedro confirmar os termos vigentes no momento da adesão |
| **Quotas gratuitas** | **100 000 pedidos/dia** | Reset às 00:00 UTC; 50 subpedidos/invocação; 128 MB RAM. Para um estúdio pequeno/médio, centenas de logins/dia ficam muito abaixo do limite |
| **Compatibilidade criptográfica** | **Compatível com os hashes existentes** | Web Crypto `PBKDF2-SHA256` suporta até **100 000 iterações** no `workerd`; os hashes atuais da New Shape usam **50 000**. Validado contra os hashes Node existentes (mesmos bytes) |
| **Limite de CPU (10 ms/pedido)** | **TESTADO — margem apertada** | No plano Free o limite é **10 ms de CPU** por pedido HTTP (não conta espera de rede). Na VM de teste (Xeon 2.0 GHz, Node), 50 000 iterações de `PBKDF2-SHA256` custaram **~30,0–30,7 ms de CPU (mediana)**. **Teste real em Worker Free descartável (24/12/2026, hash fictício, sem Firebase/segredos):** **55 invocações, `9 ms` CPU Time no cartão resumo (Overview), `0` erros** (50 pedidos automáticos: 30 sequenciais + 20 em paralelo, 50/50 `HTTP 200`, mediana rede+execução 56,2 ms, máx. 121,7 ms). A margem de ~1 ms até aos 10 ms é curta; falta confirmar p99 na página `Metrics` e testar o fluxo completo (JSON + RS256 ID token + REST) antes de aprovar produção |
| **Proteção de chaves/segredos** | **Adequada** | Credenciais de conta de serviço guardadas apenas como *Worker Secrets* (cifradas, nunca no Git nem no cliente). Idealmente conta de serviço dedicada com papel mínimo (ler `clients`/`portal_members`/`settings`/`pt_accounts`, escrever `student_access`/`student_attempts` e atualizar `portal_members.clientId`) |
| **Latência** | **Baixa** | Worker corre na rede edge perto do utilizador (Lisboa/Europa). Um login faz ~4–6 chamadas REST ao Firestore (não contam para o CPU). Só é chamado no login/logout, nunca em leituras de planos/agenda |
| **RGPD** | **Controlável** | O Worker é subcontratante (DPA da Cloudflare disponível). Não guarda dados de alunos: lê do Firestore, verifica o PIN em memória e grava o vínculo `student_access`. Exige atualizar a política de privacidade (incluir Cloudflare como subcontratante). A localização do processamento é global/edge; o plano Free não fixa residência UE |
| **Testes locais e reais** | **Validado (benchmark sintético)** | `security/cloudflare-worker/worker.mjs` testado contra emuladores descartáveis (13 testes) e no runtime real `workerd` (`wrangler dev --local`, sem conta). Benchmark isolado `PBKDF2 50 000` testado em Worker Free real (55/55, `9 ms` CPU Time, 0 erros) |

## 3. Comparação: Opção A (Worker + PIN atual) vs. Opção B (Auth individual)

| Aspeto | **Opção A — Cloudflare Worker Free + `student_access`** | **Opção B — Firebase Auth individual por aluno** |
|---|---|---|
| Experiência atual (telemóvel + PIN 4 dígitos) | **Preservada a 100 %** | **Altera a UX** (email/password ou SMS; SMS no Firebase exige plano Blaze/pago) |
| PINs, números e documentos existentes | **Preservados sem migração** | Exige onboarding de cada aluno |
| Custo | **0 €** (enquanto respeitar o limite de CPU de 10 ms no Free) | **0 €** (email/password), sem custo extra |
| Segurança verificada no servidor | **Sim**: o servidor verifica o PIN com limite de 5 tentativas/15 min e grava `student_access` só lido/usado pelas regras Firestore | **Sim**: identidade nativa Firebase Auth (`uid` = aluno), sem segredo de conta de serviço nem limite de CPU |
| Dependência externa nova | Cloudflare Workers + 1 segredo de conta de serviço | Nenhuma (só Firebase) |
| Rollback | Desligar endpoint/regra e voltar ao fluxo anterior (reversível, mas atenções abaixo) | Requer manter compatibilidade durante transição |
| Principal risco | **Margem curta de CPU** (`9 ms` medidos vs. limite de `10 ms` Free em `PBKDF2 50 000`, sem RS256/JSON incluídos ainda) | Atrito de adoção para alunos habituados ao PIN |

## 4. Recomendação técnica

1. **Pedro escolheu avançar com a Opção A (23/12/2026) — mas não publicar a
   correção P0 antes de confirmar o p99 e o fluxo completo.** O benchmark real
   mostrou **`9 ms` CPU Time** (55 invocações, 0 erros), o que é promissor, mas
   o `worker.mjs` completo acrescenta validação JWT RS256, JSON e eventual
   assinatura periódica (1x/hora) da conta de serviço. Se em staging real
   ocorrerem erros `1102` (CPU):
   - não baixar as iterações de segurança dos hashes existentes;
   - voltar a decidir com o Pedro (ex.: **Opção B — email/password Firebase
     Auth individual** a custo 0 €, mantendo os dados/IDs existentes ligados ao
     `uid` através de `student_access`).
2. **Enquanto a Opção A não estiver ativa**, não há fallback inseguro na
   arquitetura proposta: `student-read-policy.rules` nega tudo por defeito e só
   permite ler registos quando existe um vínculo `student_access` ativo com a
   mesma `accessVersion`.
3. **Sem detalhes sensíveis públicos:** este documento descreve arquitetura e
   limites; detalhes de vulnerabilidades, subdomínios privados e IDs de conta
   permanecem fora do repositório e da issue pública.

## 5. Decisões que exigem aprovação do Pedro Machado

1. **Opção A selecionada** para validação; criar conta de serviço dedicada de
   **staging** (quando aprovado após a auditoria de 26/12) e inserir as chaves
   diretamente nos *Secrets* da Cloudflare (nunca por chat nem GitHub).
2. Confirmar o percentil **p99 de CPU** em `Metrics` do Worker de ensaio e,
   depois, apagar esse Worker descartável.
3. Atualizar a política de privacidade antes de ativar qualquer terceiro.
4. Decidir em separado sobre o alojamento da app web atual (termos Vercel Hobby;
   migração futura do site estático para Cloudflare Pages é uma alternativa a 0 €).
