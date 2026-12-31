# Avaliação técnica — Cloudflare Workers Free para autenticação segura (2.0.1)

> **Desenho substituído.** Este documento avalia o login antigo por telemóvel e
> PIN. A avaliação do desenho atual está em [AVALIACAO_WORKER](AVALIACAO_WORKER.md).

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
| **Limite de CPU (10 ms/pedido)** | **EXCEDE EM PICOS — risco confirmado** | No plano Free o limite contratado é **10 ms de CPU** por pedido HTTP (não conta espera de rede). Na VM de teste (Xeon 2.0 GHz, Node), 50 000 iterações de `PBKDF2-SHA256` custaram **~30,0–30,7 ms de CPU (mediana)**. **Teste real em Worker Free descartável (24/12/2026, hash fictício, sem Firebase/segredos):** resumo *Overview* mostrou **55 invocações, `9 ms` CPU Time, `0` erros**; *Observability* mostrou **`51 Success · 0 Errors`**, mas nos **17 pedidos visíveis do burst concorrente** (`$workers.cpuTimeMs`), os valores variaram entre **`7` e `20 ms`** (mediana **`9 ms`**, **`11 ≤ 10 ms`**, **`6 > 10 ms`**: `12, 14, 15, 15, 19, 20 ms`). Embora a Cloudflare tenha tolerado todos os pedidos sem erro (flex pontual do runtime), **não se deve depender de tolerância não documentada para autenticação em produção** — sob maior carga ou aplicação estrita do limite podem surgir erros `1102` |
| **Proteção de chaves/segredos** | **Adequada** | Credenciais de conta de serviço guardadas apenas como *Worker Secrets* (cifradas, nunca no Git nem no cliente). Idealmente conta de serviço dedicada com papel mínimo (ler `clients`/`portal_members`/`settings`/`pt_accounts`, escrever `student_access`/`student_attempts` e atualizar `portal_members.clientId`) |
| **Latência** | **Baixa** | Worker corre na rede edge perto do utilizador (Lisboa/Europa). Um login faz ~4–6 chamadas REST ao Firestore (não contam para o CPU). Só é chamado no login/logout, nunca em leituras de planos/agenda |
| **RGPD** | **Controlável** | O Worker é subcontratante (DPA da Cloudflare disponível). Não guarda dados de alunos: lê do Firestore, verifica o PIN em memória e grava o vínculo `student_access`. Exige atualizar a política de privacidade (incluir Cloudflare como subcontratante). A localização do processamento é global/edge; o plano Free não fixa residência UE |
| **Testes locais e reais** | **Validado (evidência de pico >10 ms)** | `security/cloudflare-worker/worker.mjs` testado contra emuladores descartáveis (13 testes) e no runtime real `workerd` (`wrangler dev --local`, sem conta). Benchmark isolado `PBKDF2 50 000` testado em Worker Free real (51/51 `Success`, 0 erros, mas 6/17 amostras visíveis >10 ms, máx. 20 ms) |

## 3. Comparação: Opção A (Worker + PIN atual) vs. Opção B (Auth individual)

| Aspeto | **Opção A — Cloudflare Worker Free + `student_access`** | **Opção B — Firebase Auth individual por aluno** |
|---|---|---|
| Experiência atual (telemóvel + PIN 4 dígitos) | **Preservada a 100 %** | **Altera a UX** (email/password ou SMS; SMS no Firebase exige plano Blaze/pago) |
| PINs, números e documentos existentes | **Preservados sem migração** | Exige onboarding de cada aluno |
| Custo | **0 €** (mas com risco de erros `1102` se o limite de 10 ms for aplicado estritamente) | **0 €** (email/password), sem custo extra |
| Segurança verificada no servidor | **Sim**: o servidor verifica o PIN com limite de 5 tentativas/15 min e grava `student_access` só lido/usado pelas regras Firestore | **Sim**: identidade nativa Firebase Auth (`uid` = aluno), sem segredo de conta de serviço nem limite de CPU |
| Dependência externa nova | Cloudflare Workers + 1 segredo de conta de serviço | Nenhuma (só Firebase) |
| Rollback | Desligar endpoint/regra e voltar ao fluxo anterior (reversível, mas atenções abaixo) | Requer manter compatibilidade durante transição |
| Principal risco | **CPU acima de 10 ms em picos** (`7–20 ms` medidos em `PBKDF2 50 000`; 6/17 amostras >10 ms antes de somar RS256/JSON) | Atrito de adoção para alunos habituados ao PIN |

## 4. Recomendação técnica

1. **Pedro escolheu avaliar/avançar com a Opção A (23/12/2026), mas os logs
   reais por pedido recomendam cautela.** Em *Observability* (`$workers.cpuTimeMs`),
   **6 em 17 amostras visíveis do burst excederam `10 ms` (12–20 ms)**, embora
   todos tenham devolvido `Success` (0 erros). O `worker.mjs` completo ainda
   acrescenta validação JWT RS256, JSON e eventual assinatura periódica (1x/hora)
   da conta de serviço.
   - **Não baixar as iterações de segurança** dos hashes `PBKDF2 50 000`.
   - **Não depender da tolerância não documentada da Cloudflare** sem revisão
     explícita na auditoria do Codex (26/12).
   - **Alternativas limpas a 0 €:** (a) **Opção B — Firebase Auth individual
     (email/password)**, onde o Google valida a credencial sem limite de 10 ms e
     sem segredo de conta de serviço; (b) **outro serviço serverless gratuito**
     com margem de CPU > 100 ms e termos comerciais compatíveis; (c) só se
     aceite custo futuro (>0 €): Cloudflare Workers Paid.
2. **Enquanto a Opção A ou B não estiver ativa**, não há fallback inseguro na
   arquitetura proposta: `student-read-policy.rules` nega tudo por defeito e só
   permite ler registos quando existe um vínculo `student_access` ativo com a
   mesma `accessVersion`.
3. **Sem detalhes sensíveis públicos:** este documento descreve arquitetura e
   limites; detalhes de vulnerabilidades, subdomínios privados e IDs de conta
   permanecem fora do repositório e da issue pública.

## 5. Decisões que exigem aprovação do Pedro Machado

1. Com os novos dados de CPU (`7–20 ms`, 6/17 >10 ms), decidir após a auditoria
   de 26/12 se: (a) mantém **Opção A** no Cloudflare Workers Free aceitando o
   risco residual (e testando o fluxo completo em staging); (b) avalia outro
   endpoint gratuito com mais CPU; ou (c) migra para **Opção B** (Firebase Auth
   individual email/password a 0 €).
2. Se avançar com Worker em staging: criar conta de serviço dedicada com
   permissões mínimas e inserir as chaves diretamente nos *Secrets* (nunca por
   chat nem GitHub).
3. Atualizar a política de privacidade antes de ativar qualquer terceiro.
4. Decidir em separado sobre o alojamento da app web atual (termos Vercel Hobby;
   migração futura do site estático para Cloudflare Pages é uma alternativa a 0 €).
