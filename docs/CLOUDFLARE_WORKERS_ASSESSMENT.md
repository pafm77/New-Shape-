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
| **Limite de CPU (10 ms/pedido)** | **ATENÇÃO — risco real** | No plano Free o limite é **10 ms de CPU** por pedido HTTP (não conta espera de rede). Na VM de teste (Xeon 2.0 GHz, Node), 50 000 iterações de `PBKDF2-SHA256` custaram **~30,7 ms de CPU (mediana)**. No runtime real alojado da Cloudflare o hardware é mais rápido e há tolerância pontual, **mas não é garantido ficar sempre abaixo de 10 ms** sem teste real num Worker de staging (ou uso de Workers Paid, que custa dinheiro e está fora do orçamento) |
| **Proteção de chaves/segredos** | **Adequada** | Credenciais de conta de serviço guardadas apenas como *Worker Secrets* (cifradas, nunca no Git nem no cliente). Idealmente conta de serviço dedicada com papel mínimo (ler `clients`/`portal_members`/`settings`/`pt_accounts`, escrever `student_access`/`student_attempts` e atualizar `portal_members.clientId`) |
| **Latência** | **Baixa** | Worker corre na rede edge perto do utilizador (Lisboa/Europa). Um login faz ~4–6 chamadas REST ao Firestore (não contam para o CPU). Só é chamado no login/logout, nunca em leituras de planos/agenda |
| **RGPD** | **Controlável** | O Worker é subcontratante (DPA da Cloudflare disponível). Não guarda dados de alunos: lê do Firestore, verifica o PIN em memória e grava o vínculo `student_access`. Exige atualizar a política de privacidade (incluir Cloudflare como subcontratante). A localização do processamento é global/edge; o plano Free não fixa residência UE |
| **Testes locais** | **Validado** | `security/cloudflare-worker/worker.mjs` testado contra emuladores descartáveis (13 testes) e no runtime real `workerd` (`wrangler dev --local`, sem conta) |

## 3. Comparação: Opção A (Worker + PIN atual) vs. Opção B (Auth individual)

| Aspeto | **Opção A — Cloudflare Worker Free + `student_access`** | **Opção B — Firebase Auth individual por aluno** |
|---|---|---|
| Experiência atual (telemóvel + PIN 4 dígitos) | **Preservada a 100 %** | **Altera a UX** (email/password ou SMS; SMS no Firebase exige plano Blaze/pago) |
| PINs, números e documentos existentes | **Preservados sem migração** | Exige onboarding de cada aluno |
| Custo | **0 €** (enquanto respeitar o limite de CPU de 10 ms no Free) | **0 €** (email/password), sem custo extra |
| Segurança verificada no servidor | **Sim**: o servidor verifica o PIN com limite de 5 tentativas/15 min e grava `student_access` só lido/usado pelas regras Firestore | **Sim**: identidade nativa Firebase Auth (`uid` = aluno), sem segredo de conta de serviço nem limite de CPU |
| Dependência externa nova | Cloudflare Workers + 1 segredo de conta de serviço | Nenhuma (só Firebase) |
| Rollback | Desligar endpoint/regra e voltar ao fluxo anterior (reversível, mas atenções abaixo) | Requer manter compatibilidade durante transição |
| Principal risco | **CPU de 10 ms** em `PBKDF2` 50 000 no plano Free (só confirmável com teste em Worker real) | Atrito de adoção para alunos habituados ao PIN |

## 4. Recomendação técnica

1. **Não publicar a correção P0 enquanto o limite de 10 ms de CPU não for
   medido num Worker Free real** (com dados fictícios, num projeto de teste
   separado). Se ficar consistentemente acima de 10 ms e provocar falhas
   intermitentes:
   - não baixar as iterações de segurança dos hashes existentes;
   - avançar para **Opção B (email/password Firebase Auth individual)** a custo
     0 €, mantendo os dados/IDs existentes ligados ao `uid` através de `student_access`,
     ou avaliar alternativa gratuita sem limite de CPU de 10 ms.
2. **Enquanto a Opção A não estiver ativa**, não há fallback inseguro na
   arquitetura proposta: `student-read-policy.rules` nega tudo por defeito e só
   permite ler registos quando existe um vínculo `student_access` ativo com a
   mesma `accessVersion`.
3. **Sem detalhes sensíveis públicos:** este documento descreve arquitetura e
   limites; detalhes de vulnerabilidades permanecem fora da issue pública.

## 5. Decisões que exigem aprovação do Pedro Machado

1. Escolher **Opção A** (Worker Free + teste de CPU real) ou **Opção B** (Auth
   individual por email/password).
2. Se Opção A: criar conta Cloudflare gratuita, aceitar os termos, criar um
   projeto Firebase/conta de serviço de **staging** com permissões mínimas e
   inserir as chaves diretamente nos *Secrets* da Cloudflare (nunca por chat nem
   GitHub).
3. Atualizar a política de privacidade antes de ativar qualquer terceiro.
4. Decidir em separado sobre o alojamento da app web atual (termos Vercel Hobby).
