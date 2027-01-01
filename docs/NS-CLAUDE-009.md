# NS-CLAUDE-009: consolidação da candidata

1 de janeiro de 2027. Branch `development/claude`. Código da app em `502fa4c`.
Nada foi publicado, integrado na `main` ou aplicado a dados reais.

## O que mudou

| Alteração | Web | Android |
|---|---|---|
| Botão **Atualizar** para o treinador (planos, avaliações, pagamentos, avisos) | sim; sem rede avisa e mantém o ecrã | sim; **não visto num aparelho** |
| Atribuir, duplicar e eliminar um plano leem o plano e os exercícios no momento | sim | sim |
| Depois de gravar um exercício, uma carga, um agrupamento ou uma avaliação, o ecrã aplica o que foi gravado em vez de descarregar tudo | já fazia | **novo** |

Porquê o segundo ponto: com a cópia de 10 minutos, ou num ecrã aberto há muito, a
cópia de um plano podia levar cargas antigas. O ensaio mostrou-o (40 kg em vez dos
99 kg registados noutro aparelho).

No telemóvel o botão fica no início do conteúdo: no topo não cabia a 360 px.

## Consumo

Unidades calculadas (Enterprise sem índices) sobre consultas observadas num
browser. Não é uma fatura.

| Passo | 50 alunos | 200 alunos |
|---|---|---|
| Abrir a app | 633 | 2 336 |
| Lista de alunos | 41 | 161 |
| Abrir uma ficha | 897 | 3 597 |
| Duplicar um plano (antes: 0) | 245 | 975 |
| Tocar em Atualizar, com tudo aberto | 939 | 3 759 |
| Recarregar e ir ao Treino | 1 512 | 5 861 |
| Eliminar um aluno com 6 planos | 1 567 | 6 254 |

**Android, estimativa (não medida num aparelho):** cada exercício acrescentado ou
carga registada relia o treino inteiro, cerca de 880 unidades com 50 alunos e
3 500 com 200. Passa a zero. Um plano de 10 exercícios poupa cerca de 8 800
unidades com 50 alunos.

## 200 alunos no emulador

O emulador fecha o canal quando passa de 10 000 mensagens pendentes, uma por
documento. Long polling piora. Pedir uma coleção de cada vez resolve: com
`VITE_E2E_ONE_QUERY_AT_A_TIME=1`, todos os controlos passam com 200 alunos e
76 915 documentos. A alternativa é só do ensaio; a app não mudou. O comportamento
de um projeto real com este volume continua sem teste.

## PR #5 na candidata

- `88c3a52` é antecessor da candidata.
- As funções que decidem o que se apaga são iguais nos dois lados, e os testes do
  PR são os mesmos ficheiros.
- Simulação: juntar o PR à `main` com *merge commit* deixa a candidata igual; com
  *squash* dá 5 conflitos.

## Preservação dos dados

`preservation.mjs`: dados no formato antigo (campos em falta e desconhecidos, uma
coleção e uma subcoleção que a app não conhece), regras de produção, login novo
desligado. Treinador em todos os separadores, aluno pelo link atual, comparação de
todos os documentos e da data da última escrita.

- Nenhum documento apagado. Os 8 documentos antigos não foram escritos.
- Criados ao navegar: a semana em curso, o aparelho do aluno e a marca de aviso
  lido.
- Reescrito: `settings/studio`. A app completa `cutoffMinutes` e
  `reminderLeadMinutes` quando faltam. Sem `cutoffMinutes`, põe o prazo de
  cancelamento em 15 minutos, mesmo que exista um `cutoffHours` antigo. Este
  código está na `main`, a versão publicada, por isso a base real já o terá
  corrido.
- Duplicar um plano só cria documentos.

Separadores visitados: Início, Alunos e uma ficha, Treino, Marcações, Agenda,
Exercícios, Avaliação, Finanças, Assiduidade, Avisos e Fidelizações.

**O ensaio é só da Web.** No Android li o código: as escritas que a candidata
acrescenta criam documentos novos ou usam `update`, que mantém os outros campos.
Não foi corrido num aparelho.

## Testes

| Conjunto | Resultado local | No CI |
|---|---|---|
| Web, unitários | 71/71 | sim |
| Browser: `trainer-consumption.mjs`, com 50 e com 200 alunos | 17/17 em cada | não |
| Browser: `preservation.mjs` | 7/7 | não |
| Browser: `run.mjs` (login por telemóvel) | 60/60, 0 erros de página | não |
| Browser: `consumption.mjs` | 5/5 | não |
| Emuladores: contas, Worker, regras, leituras, cliente, cópia | 88/88 | sim |
| `firestore.test.js`, regras de produção e geradas | 16/16 em cada | sim |
| Android: JUnit sem dependências do Android | 25/25 (4 novos) | sim |
| Android: compilação e todos os JUnit | — | sim |

O login pede telemóvel e palavra-passe, sem campo de e-mail; o e-mail só serve a
recuperação. Nada disto foi testado com e-mail real ou em telemóveis.

## Riscos

| Nível | Risco |
|---|---|
| P0 | A perda de planos continua em produção até o PR #5 ser publicado |
| P0 | A fragilidade de privacidade do acesso atual continua até o login novo estar publicado e o link antigo fechado |
| P0 | Não há cópia de segurança real |
| P1 | O pico diário da New Shape (cerca de 44 000) está perto do limite partilhado (50 000) |
| P1 | A contagem de vagas errada continua em produção; o PR #5 não a corrige |
| P1 | O restauro para a base real não existe nem foi ensaiado |
| P1 | Worker, e-mail de recuperação e convites nunca correram fora do emulador |
| P2 | A redução de 50 a 80% não está demonstrada; não há índices |
| P2 | As alterações Android não foram experimentadas num aparelho |
| P2 | Sem aviso de privacidade nem prazos de conservação |
| P2 | Num estúdio novo, os dados de exemplo são recusados pelas regras (não investigado) |
| P3 | Um exercício acrescentado num ecrã desatualizado pode repetir a ordem de outro |
| P3 | Na Web, uma carga de aluno pode demorar 10 minutos a aparecer sem Atualizar |

## Funcionalidades por concluir

- Login por telemóvel: publicar Worker e regras, convidar alunos, fechar o link
  antigo. A app Android nativa não tem login de aluno.
- Ambiente alojado de ensaio: não criado.
- Índices Firestore: propostos, não criados.
- Redução de minutos do CI e repositório privado: propostos, não aplicados.
- Restauro para produção: por desenhar.
- Web profissional para computador (NS-AG-007 do Antigravity): não auditei nesta
  missão se as alíneas estão completas.

## O que falta até publicar

Sem datas: quase tudo depende de passos teus e do Codex, para os quais não tenho
base para estimar dias.

| Etapa | Depende de | Código por fazer |
|---|---|---|
| 1. Cópia real | tu, cerca de 20 minutos, entre as 05:00 e as 07:00 | nenhum |
| 2. Publicar o PR #5 | 1, auditoria do Codex, um APK assinado por ti | nenhum, salvo o que a auditoria encontrar |
| 3. Publicar a candidata sem login novo | 2, lista de validação no telemóvel | abrir o pull request; corrigir o que a lista encontrar |
| 4. Índices, um de cada vez | 1 | nenhum; criam-se na consola |
| 5. Ambiente de ensaio e telemóveis reais | decisão de o criar | preparar o alojamento de ensaio |
| 6. Login por telemóvel | 3 e 5, conta Cloudflare, aviso de privacidade | publicar Worker e regras; aviso de privacidade; o que o ensaio encontrar |

Todas precisam da tua autorização menos a 1. A 6 é a mais longa e a menos
previsível, porque nada do login correu fora do emulador.

## Passos que precisam do Pedro

[Procedimento de copiar, validar, atualizar e recuperar](PROCEDIMENTO_PEDRO.md).

Ferramentas: Superpowers 7.1.0 (testes primeiro e verificação) e Stop Slop. UI UX
Pro Max não usado. Argent não instalado. Custo: 0 €.
