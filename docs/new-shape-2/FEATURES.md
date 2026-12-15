# Inventário funcional inicial

Identificado em código ou histórico, não validado em execução: portal do aluno; gestão de clientes; agenda, sessões e marcações; planos de treino, exercícios e atribuições; histórico de cargas e feedback; pagamentos e fidelizações; avaliações físicas; anúncios e notificações; lista de espera; modelos de mensagens; configurações.

Evidências: web/src/components/StudentPortal.tsx, web/src/services/firestoreRepository.ts, app/src/main/java/com/example/data/FirestoreStudioRepository.kt e histórico de commits.

A confirmar: inventário completo, permissões de cada perfil, diferenças Android/web, funcionalidades anteriormente retiradas e casos de uso reais. Nenhuma funcionalidade autorizada para eliminação.

## 15 de dezembro de 2026 — inventário de funcionalidades retiradas

A revisão cobriu os 69 commits do histórico até `b7cc400ce0f5ba49d014eb4accfdcb4fe218c9fe`. Usámos as mensagens de commit, os ficheiros eliminados de `app/src` e `web/src` e as diferenças nas duas aplicações para identificar três remoções explícitas. Este método pode omitir mudanças feitas dentro de ficheiros que continuaram a existir.

| Funcionalidade | Remoção no histórico | O que seria necessário verificar |
|---|---|---|
| Créditos de compensação | [38b62ea](https://github.com/pafm77/New-Shape-/commit/38b62eac16287df6da7754a27642242e069ab41e) retirou os cálculos e as vistas de gestão nas duas plataformas. | Regras de atribuição, validade, duplicação, cancelamento e uso de um crédito entre dispositivos. O campo opcional de uma marcação de compensação mantém-se compatível com os ensaios atuais. |
| Chat privado | [654332b](https://github.com/pafm77/New-Shape-/commit/654332b3c02a053c06f3d10265440eb66f4aeeaf) retirou a conversa nas duas plataformas. | Autorização por participante, retenção, anexos se existirem, confirmações de leitura e consumo das subscrições. Os avisos e as notificações já existentes continuam separados. |
| Nutrição e registo alimentar | [638bf11](https://github.com/pafm77/New-Shape-/commit/638bf11176d16b4c28800ae308bd9c1dcc336539) retirou o catálogo e o acompanhamento alimentar. | Origem e condições de utilização do catálogo, isolamento dos registos pessoais, consentimento e cobertura na recuperação. |

Não encontrámos uma decisão de reposição destas três funcionalidades na documentação anterior. O inventário não altera o comportamento da aplicação, os menus nem as regras de produção.

### Conquistas na página inicial

A opção **Conquistas** abre as oito medalhas diretamente na página inicial do aluno. Os testes verificam abrir, fechar, voltar a abrir, pedir os dados adicionais e mudar de perfil. A comparação por escalão inclui as alternativas da oitava medalha. O ensaio Android testa os componentes com dados sintéticos e o navegador exercita também o acesso autónomo. Consultar a [validação da agenda e do portal](ESCRITAS-PORTAL.md).
