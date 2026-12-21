# Ensaio de recuperação isolada

**NS-TASK-008 · 21 de dezembro de 2026** — Âmbito exclusivo dos emuladores descartáveis da branch `development/new-shape-2`. Nunca utilizar dados reais, contas externas, credenciais de serviço ou uma exportação de produção neste procedimento.

## Preparação

1. Confirmar a branch, o SHA e o isolamento do ambiente. Verificar os ficheiros `firebase.test.json`, `scripts/firestore-test-target.cjs` e o trabalho `firestore` em `.github/workflows/new-shape-isolated.yml`.
2. Usar um executor limpo, com as versões do workflow, sem credenciais externas. Reservar exclusivamente para o ensaio as portas locais 8085 para Firestore e 9099 para Auth. Se alguma estiver ocupada por outro serviço, interromper o ensaio nesse executor. Nunca limpar uma instância desconhecida.
3. Executar `node --test scripts/firestore-test-target.test.cjs scripts/synthetic-recovery.test.cjs`. O único projeto permitido é `demo-new-shape`. É obrigatório confirmar o destino antes de executar qualquer operação de teste.
4. Usar a etapa `Rehearse synthetic Firestore backup and restore` do workflow. A pasta de trabalho temporária e a remoção no fim estão limitadas ao executor. Não arquivar exportações, ficheiros de identidade, credenciais ou tokens nos resultados do CI.

## Execução automatizada

| Fase | Ação | Critério de passagem |
|---|---|---|
| Origem | Iniciar os dois emuladores vazios. Executar `scripts/synthetic-recovery.cjs seed`. | As coleções da amostra estão inicialmente vazias. São criados 44 documentos fictícios. As escritas são agrupadas. Todos os valores lidos do servidor e as contagens das coleções de teste coincidem. |
| Identidade | Executar `scripts/synthetic-auth-recovery.cjs seed` com o caminho temporário definido no workflow. | Conta criada no emulador, autorização individual válida, autorização antiga sem acesso e contador de tentativas preservado. UID e endereço fictício ficam num ficheiro temporário de acesso restrito. |
| Cópia durante escritas | Executar `scripts/synthetic-recovery.cjs export-active`. O comando chama `emulators:export` enquanto um único escritor atualiza marcação e ocupação em lotes atómicos. | Há metadados para a cópia intermédia. Após a exportação, um último lote fixa a revisão final. O número fica em `final-revision.json`, fora das cópias. |
| Cópia final | Parar a escrita e deixar `--export-on-exit` exportar Auth e Firestore. | Há metadados para a cópia final, o ficheiro de identidade e o número da última revisão. |
| Restauro intermédio | Importar a primeira cópia em emuladores novos e usar `verify-active` e `synthetic-auth-recovery.cjs verify`. | A revisão é pelo menos 2 e anterior à última. A marcação e o contador correspondem à mesma revisão. |
| Restauro final | Importar a segunda cópia noutra instância vazia e usar `verify-final` e `synthetic-auth-recovery.cjs verify`. | A revisão coincide exatamente com a última. As duas verificações comparam os dados sem recriar registos em falta. |
| Acesso | Autenticar a identidade restaurada, obter o token apenas em memória e testar a política experimental. | UID preservado, palavra-passe e PIN corretos aceites, incorretos recusados. O plano, item, carga, feedback, avaliação e pagamento próprios estão acessíveis. O plano de outro aluno, o mesmo identificador noutro estúdio, a integração administrativa e o acesso com versão expirada são recusados. |
| Encerramento | Confirmar a conclusão do trabalho e a limpeza da pasta temporária. | Registar só o SHA, ID do CI, contagens previstas, resultado e eventuais limitações. |

### O que é comparado

O conjunto principal contém 44 documentos. Uma marcação cancelada com identificador novo e o campo opcional de compensação acompanha uma marcação com o formato anterior. Cobre as 21 subcoleções nomeadas nas regras do estúdio de teste, incluindo referências duplicadas entre dois estúdios, uma conta PT fictícia, perfis com e sem PIN e um registo aninhado. Os testes conservam strings de telemóvel com zeros iniciais ou prefixo, tipos numéricos, datas, listas e valores nulos. Não são usados segredos de integração. O inventário inclui apenas os nomes explícitos no formato atual do ficheiro de regras.

Com as dependências de teste e variáveis de isolamento do workflow, `node scripts/synthetic-recovery.cjs inventory` verifica os nomes e a unicidade dos caminhos em memória sem iniciar o Firebase. O ensaio completo de exportação e importação permanece obrigatório.

O segundo programa valida separadamente a conta de teste, três autorizações do protótipo, um contador e uma reserva de registo. O ensaio exige que tanto o dispositivo com versão antiga como o dispositivo bloqueado continuem sem acesso após o restauro. Os códigos temporários e as confirmações em memória não fazem parte da cópia. A política experimental é carregada de novo no ensaio. A configuração das regras não é recuperada a partir da cópia.

### Falha ou divergência

- Interromper a validação. Preservar a referência de código e o identificador do trabalho sem copiar valores sensíveis. Não reconstruir o destino em modo `seed` para fazer passar a verificação.
- Distinguir problemas de instalação, exportação, integridade e permissões. Reproduzir com novos emuladores vazios. Verificar também uma tentativa de acesso recusada.
- Se a correção exigir recuar código, trabalhar apenas na branch autorizada, verificar o SHA remoto, preparar um commit de correção reversível e voltar a executar a matriz. Nunca reescrever o histórico, restaurar dados reais ou promover uma versão.

## Cobertura a completar antes de uma versão candidata

O inventário seguinte resulta do código e das regras versionadas. Não houve consulta a uma base real. Uma coleção referida no código pode não existir em todos os estúdios.

| Área | Casos ainda por demonstrar além da amostra |
|---|---|
| Contas e acessos | Diversos prestadores de identidade, privilégios reais, recuperação de conta sem PIN e reativação autorizada entre dispositivos. |
| Agenda | Vários escritores independentes, interrupções de rede e reconciliação de alterações simultâneas em semanas distintas. |
| Treino e avaliações | Planos sem aluno ou agendados, histórico extenso, formatos antigos de avaliações e consistência de todas as relações. |
| Gestão | Fidelizações sobrepostas, pagamentos parciais, integração externa desativada em segurança e reconciliação de referências externas. |
| Configuração | Definições por estúdio, índices, versões das regras, recursos externos e ficheiros quando aplicável. Inventariar referências a segredos sem copiar o seu conteúdo. |

Antes de qualquer ação real faltam aprovação expressa, solução de cópia integral com limite de custo comprovado, cifragem, retenção, controlo de acesso, janela consistente de escrita, tolerâncias de perda e recuperação e prova de reversão numa instância independente. O sucesso deste ensaio só atesta o conjunto fictício identificado.

## Resultado de 15 de dezembro

A etapa de recuperação no [CI 49486137568](https://github.com/pafm77/New-Shape-/actions/runs/49486137568), commit `1d3a444a10fc62626f76408e6b946ea67f084936`, terminou com sucesso para a amostra de 27 documentos principais, três documentos de controlo do protótipo e uma conta Auth fictícia. O inventário local confirmou 21 nomes de subcoleções. O resultado não demonstra que o universo de dados reais se limita a estas estruturas.

Com o [acesso autónomo](ACESSO-AUTONOMO.md), o [CI 49498085902](https://github.com/pafm77/New-Shape-/actions/runs/49498085902) passou o ensaio ampliado de 27 documentos principais, cinco documentos de controlo e uma identidade Auth fictícia. A autorização bloqueada e a reserva do registo foram recuperadas na nova instância. O dispositivo bloqueado continuou sem poder consultar o plano.

O trabalho Firestore do [CI 49607551337](https://github.com/pafm77/New-Shape-/actions/runs/49607551337), commit `3d98d517d69303f8426eac9e81048fe288771557`, passou o ensaio com 28 documentos principais. A nova amostra inclui o identificador, estado de cancelamento, campo de compensação e datas de uma marcação fictícia. Continuam a ser verificados os cinco registos de controlo e uma identidade Auth.

## Resultados locais de 21 de dezembro de 2026

A amostra cobre três semanas, grupos, uma sessão privada, falta, compensação, uma substituição com cancelamento e um horário antigo sem contador. A validação cruza alunos, horários e semanas, rejeita duplicados confirmados, recalcula a ocupação e verifica a capacidade mesmo quando falta o contador antigo. Uma marcação alterna entre `PENDING` e `CONFIRMED` e o contador alterna entre 1 e 2. Ambos recebem o mesmo `updatedAt` em cada lote.

Cada verificação lê uma vez cada coleção abrangida para comparar os caminhos completos, os tipos e os valores esperados. Os cinco documentos de controlo são verificados separadamente, incluindo a ausência de autorizações adicionais nas coleções conhecidas. A conta Auth fictícia foi validada nos dois destinos de cada ensaio.

| Ensaio local | Revisão durante escritas | Revisão final | Resultado |
|---|---|---|---|
| 1 | 29 | 32 | Passou |
| 2 | 42 | 45 | Passou |
| 3, etapa do workflow em execução local | 50 | 55 | Passou |
| 4, após reconstrução | 43 | 47 | Passou |
| 5, a partir do patch aplicado numa cópia limpa | 32 | 35 | Passou |

A tabela inclui os ensaios completos. Durante uma tentativa adicional em paralelo com a compilação, a leitura do emulador ultrapassou o limite de 10 segundos do SDK. A validação parou, sem aceitar a cópia. O quinto ensaio usou emuladores novos depois de a compilação terminar, sem alargar o limite ou alterar os critérios.

Nos dois primeiros ensaios, tratar a cópia intermédia como final causou a falha esperada. No segundo, depois da verificação normal, uma autorização fictícia adicional no destino descartável também foi rejeitada sem registar o identificador. As exportações e ficheiros temporários de identidade não integram a entrega.

O ensaio cobre um escritor de agenda e uma identidade estável. Não descobre coleções desconhecidas, não testa alterações simultâneas à identidade nem recupera automaticamente escritas posteriores ao ponto de cópia. A validação continua a depender da referência final independente. Os resultados dizem respeito apenas aos emuladores.
