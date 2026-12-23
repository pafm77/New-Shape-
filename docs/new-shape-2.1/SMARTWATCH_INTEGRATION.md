# New Shape 2.1 — Integração com smartwatches (documentação técnica)

> **Estado: apenas documentação.** Nada disto está implementado. A implementação
> só começa com autorização expressa do Pedro Machado. Nenhuma marca ou modelo é
> declarado compatível sem testes reais em dispositivo.

## 1. Objetivo

Importar **resumos de treino** (data, duração, tipo, calorias estimadas,
frequência cardíaca média/máxima, distância quando existir) feitos com relógios
ou pulseiras, associá-los ao aluno e mostrá-los no histórico — com custo 0 € e
**no máximo uma escrita Firebase por resumo de treino**.

Fora de âmbito: dados contínuos (sono, passos minuto-a-minuto, ECG, SpO2),
leitura em tempo real durante o treino, IA.

## 2. Arquitetura proposta

```mermaid
flowchart LR
  W["Relógio / pulseira"] --> H["App do fabricante"]
  H --> HC["Health Connect (Android)"]
  H --> AH["Apple Saúde (iPhone)"]
  H --> ST["Strava (opcional)"]
  HC --> APP["App Android New Shape (processamento local)"]
  AH --> SC["Atalho iOS (Atalhos)"]
  SC --> WEB["Web New Shape (formulário de importação)"]
  ST --> WEB
  APP --> FS["Firestore: 1 documento por resumo"]
  WEB --> FS
```

Princípios:
1. **Processamento local**: agregação, filtragem e deduplicação feitas no
   dispositivo do aluno; só o resumo final é enviado.
2. **Uma escrita por resumo**: documento com ID determinístico (ver §5) escrito
   uma vez; reimportações não criam duplicados nem escritas extra.
3. **Sem servidores pagos**: Spark não tem Cloud Functions; integrações que
   exijam webhooks/servidor OAuth (Garmin, Polar, Strava…) ficam dependentes de
   decisão sobre endpoint gratuito (mesma questão da autenticação 2.0.1).

## 3. Plataformas e fabricantes

| Origem | Caminho técnico | Requisitos / custos | Estado de compatibilidade |
|---|---|---|---|
| **Android Health Connect** | Leitura de `ExerciseSessionRecord` + registos associados (FC, calorias, distância) na app Android, com permissões por tipo de dado | Gratuito. Health Connect integrado no Android 14+; nas versões anteriores é uma app separada. Publicação na Play Store exige declaração de uso de dados de saúde | A testar. Prioridade 1 (cobre muitas marcas que sincronizam com Health Connect) |
| **Apple Watch (Apple Saúde + Atalhos)** | A New Shape não tem app iOS nativa. Proposta: Atalho iOS que lê o último treino do Apple Saúde e envia o resumo para a web New Shape (link/formulário autenticado) | Gratuito. Depende de ações disponíveis na app Atalhos na versão de iOS do aluno; manual (aluno corre o atalho) | A testar em iPhone real. Sem HealthKit direto (só app iOS nativa o permite) |
| **Huawei Health Kit** | SDK Health Kit (HMS) ou, se a app Huawei Saúde sincronizar com Health Connect, via Health Connect | Exige registo de programador Huawei e aprovação de acesso aos dados | A testar; aprovação não garantida |
| **Garmin** | Garmin Connect → (a) Health Connect quando suportado, (b) Strava, (c) Garmin Health/Activity API | API oficial exige candidatura ao programa de programadores e servidor para receber dados | A testar; caminho (a)/(b) preferido |
| **Xiaomi (Mi Fitness / Zepp Life)** | Sincronização da app do fabricante com Health Connect ou Strava | Sem custo previsto | A testar por modelo/app |
| **Amazfit (Zepp)** | App Zepp → Health Connect / Strava | Sem custo previsto | A testar |
| **Fitbit** | App Fitbit → Health Connect; ou API Web Fitbit/Google (OAuth, servidor) | API em transição para serviços Google; confirmar condições | A testar |
| **Polar** | Polar Flow → Strava; ou Polar AccessLink API (OAuth, servidor) | Registo gratuito de cliente; exige servidor para OAuth | A testar |
| **Suunto** | App Suunto → Strava / Health Connect; API Suunto por parceria | API por candidatura | A testar |
| **COROS** | App COROS → Strava; API por parceria | API por candidatura | A testar |
| **Strava (alternativa)** | OAuth do aluno + leitura das atividades | Gratuito com limites de pedidos publicados pela Strava; exige servidor para troca de tokens; cumprir os termos da API (não partilhar dados de um atleta com terceiros, não usar para treino de IA, mostrar atribuição "Powered by Strava") | A testar; depende de endpoint gratuito |

**Compatibilidade real por modelo:** criar uma tabela de testes
(`marca / modelo / firmware / app do fabricante / SO do telemóvel / caminho /
resultado / data / testador`). Só depois de um teste real com sucesso se pode
escrever "testado" — nunca "garantido".

## 4. Consentimento e RGPD

- Dados de saúde são **categoria especial** (art. 9.º RGPD): exigem
  **consentimento explícito**, específico e revogável.
- Ecrã de consentimento antes da primeira importação: que dados, finalidade
  (histórico de treino visível ao PT do estúdio), conservação, como revogar.
- Registar no aluno: `wearableConsent: { version, grantedAt, revokedAt }`.
- Revogar = parar importações e oferecer apagar os resumos importados.
- Minimização: guardar só o resumo; nada de séries brutas de FC/GPS.
- Atualizar a política de privacidade antes do lançamento.
- O PT só vê dados dos seus alunos (depende do isolamento 2.0.1 concluído).

## 5. Prevenção de duplicados

- ID do documento determinístico:
  `sha256(clientId + origem + idOrigem)` quando a origem fornece ID; senão
  `sha256(clientId + origem + inícioArredondadoAoMinuto + duraçãoArredondada)`.
- Escrita com `create` (falha se já existe) → reimportar não duplica.
- O mesmo treino vindo por duas origens (ex.: Garmin via Health Connect e via
  Strava): regra local de sobreposição (> 80 % do intervalo de tempo) e
  preferência por uma origem principal escolhida pelo aluno.

## 6. Modelo de dados proposto (1 escrita por resumo)

`users/{studioId}/wearable_sessions/{deterministicId}`

```
clientId, source, sourceId?, type, startAt, endAt, durationSec,
calories?, avgHr?, maxHr?, distanceM?, importedAt, schemaVersion: 1
```

Sem atualizações posteriores (imutável); apagar apenas pelo aluno/PT.
Regras Firestore a escrever pelo especialista de regras, com testes no emulador.

## 7. Limites gratuitos e custos

- Firestore Spark: quotas diárias gratuitas de leituras/escritas/armazenamento
  (confirmar valores atuais na consola). Estimativa: 1 escrita por treino
  importado; ex.: 50 alunos × 4 treinos/semana ≈ 200 escritas/semana.
- Health Connect, Apple Saúde/Atalhos: sem custo.
- APIs de fabricantes/Strava: normalmente gratuitas mas exigem **servidor** e
  aprovação; no plano Spark não há Cloud Functions → depende de solução de
  endpoint gratuito (decisão do Pedro) ou ficam fora da 2.1.
- Contas de programador: Google Play (já existente), Apple (não necessária para
  o caminho Atalhos), Huawei (registo).

## 8. Ordem sugerida (após autorização)

1. Health Connect na app Android (protótipo com dispositivos reais).
2. Importação manual/Atalho iOS para Apple Watch.
3. Strava (se houver endpoint gratuito aprovado).
4. APIs diretas de fabricantes apenas se houver procura e aprovação.

## 9. Riscos

- Alterações de APIs/termos dos fabricantes.
- Variação de dados entre modelos (calorias e FC calculadas de forma diferente).
- Revisão da Play Store para permissões de saúde.
- Dependência do isolamento seguro entre alunos (2.0.1) antes de guardar dados
  de saúde.
