# Privacidade e RGPD: base para a avaliação

Documento de trabalho para o Pedro e para quem o aconselhe juridicamente.
**Não é um parecer jurídico** nem um registo de atividades aprovado. Descreve o que
o código faz; o que depende de decisão ou de confirmação está marcado **[decidir]**
ou **[confirmar]**.

## 1. Quem é quem

| Papel | Quem |
|---|---|
| Responsável pelo tratamento | o estúdio New Shape **[confirmar]** a entidade legal, o NIF e o contacto |
| Treinadores com conta própria na app | **[decidir]** se são do estúdio, subcontratantes ou responsáveis pelos seus alunos |
| Titulares | alunos, treinadores e pessoas com marcações |
| Encarregado da proteção de dados | **[confirmar]** se é obrigatório |

## 2. Dados tratados

| Categoria | Campos | Onde (Firestore) |
|---|---|---|
| Identificação e contacto | nome, telemóvel, data de nascimento, notas livres | `clients`, `pt_accounts` (e-mail, nome) |
| **Saúde** (categoria especial) | peso, altura, idade, sexo, massa gorda e muscular, gordura visceral, IMC, metabolismo, notas | `physical_assessments` |
| Treino (pode revelar saúde) | planos, cargas e repetições, esforço percebido, sensação, comentários | `workout_plans`, `workout_plan_items`, `workout_load_logs`, `workout_feedback` |
| Financeiros | mensalidades, valores, pagamentos, fidelizações | `payments`, `fidelizacoes`, `clients` |
| Presença | marcações, lista de espera, respostas semanais, avisos lidos | `bookings`, `waitlist_entries`, `week_responses`, `announcement_reads` |
| Acesso | contas, PIN cifrado por resumo (antigo), ligações de dispositivo | Authentication, `clients`, `portal_members` |
| Acesso (login novo, desligado) | e-mail, telemóvel, convites | Authentication, `student_access`, `client_accounts`, `invites`, `invite_checks`, `phone_index`, D1 |

Notas livres podem conter qualquer coisa: convém uma regra interna sobre o que lá escrever.
**[confirmar]** se há alunos menores. Segundo os comentários consultados, a Lei
n.º 58/2019, art. 16.º, fixa os 13 anos para o consentimento próprio em serviços
em linha; abaixo disso, consentem os responsáveis parentais.

## 3. Finalidades e fundamento

| Finalidade | Fundamento proposto **[decidir]** |
|---|---|
| Gerir treinos, marcações e conta | execução do contrato |
| Avaliações físicas e dados de saúde | consentimento explícito (art. 9.º, n.º 2, al. a) |
| Pagamentos e contabilidade | contrato e obrigação legal |
| Mensagens por WhatsApp | contrato ou consentimento |

**Consentimento hoje:** o registo feito pelo aluno pede uma caixa obrigatória
(«nome, telemóvel, marcações, treinos e avaliações físicas») e grava a data nas
notas da ficha. O login novo mantém o mesmo texto. **Lacunas a avaliar:**

- Alunos criados pelo treinador, e os que só ativam a conta nova, não passam por essa caixa.
- Não há aviso de privacidade (arts. 13.º e 14.º): responsável, prazos, direitos, subcontratantes, reclamação à CNPD.
- Não há forma de retirar o consentimento na app.
- Uma única caixa junta a execução do serviço e os dados de saúde.

## 4. Subcontratantes e transferências

| Fornecedor | Para quê | Dados | A tratar |
|---|---|---|---|
| Google (Firebase) | base de dados e contas | todos | termos de tratamento; **[confirmar]** a região da base e do Authentication |
| Vercel | alojar a app web | registos técnicos de acesso | termos de tratamento |
| Google Fonts | tipos de letra, carregados pelo browser | endereço IP | pode deixar de ser preciso alojando as letras na app |
| Google Sheets | importação feita pelo administrador | o que estiver na folha | **[confirmar]** se ainda se usa |
| WhatsApp (Meta) | convites e mensagens enviadas pelo treinador | número e texto | a mensagem sai do controlo da app |
| Cloudflare (**ainda não publicado**) | login por telemóvel | e-mail **em claro**, telemóvel só como HMAC; a palavra-passe passa pelo Worker sem ser guardada | termos de tratamento; base D1 na UE |

A app Android não inclui Analytics nem Crashlytics e pede só Internet e notificações.

## 5. Conservação **[decidir]**

Não há prazos definidos: os dados ficam até alguém os apagar. Proposta para discussão:

| Dados | Prazo proposto |
|---|---|
| Ficha, treinos, avaliações | 12 meses após o fim do contrato |
| Pagamentos | o prazo fiscal aplicável (**[confirmar]** com a contabilidade) |
| Convites | até expirarem ou serem usados |
| Cópias de segurança | as duas últimas; apagar as anteriores |

## 6. Direitos dos titulares

| Direito | O que existe | O que falta |
|---|---|---|
| Acesso e cópia | relatório PDF do aluno; exportação Excel do administrador | o PDF não cobre todos os dados |
| Retificação | o treinador edita a ficha | |
| Apagamento | **Eliminar** (só o administrador) apaga ficha e registos; no login novo, também acesso, convites, telemóvel e D1 | a conta em Authentication (e-mail) apaga-se à mão na consola; as cópias de segurança e as mensagens de WhatsApp não são tocadas |
| Limitação e oposição | **Desativar** o aluno | procedimento escrito |
| Pedidos | | um contacto publicado e registo dos pedidos (prazo de um mês) |

O apagamento de um aluno não remove o nome que esteja escrito em textos livres
(por exemplo, avisos do estúdio).

## 7. Segurança

Existe: ligações cifradas; regras de acesso no Firestore; login novo com convites de
uso único, limites de tentativas e revogação; cópia de segurança cifrada no
computador do responsável.

**Existe um problema de isolamento de acesso conhecido na versão em produção.** Os
detalhes foram transmitidos ao Pedro em privado e não ficam neste repositório. A
correção é publicar o login novo **e** fechar o acesso antigo.

Falta: autenticação em dois passos nas contas Google, Cloudflare, Vercel e GitHub
(**[confirmar]**); lista de quem tem acesso a cada uma; prova de restauro de uma cópia real.

## 8. Avaliação de impacto (AIPD)

O art. 35.º, n.º 3, al. b), exige-a para tratamento **em grande escala** de dados de
saúde. Um estúdio pequeno pode não atingir essa escala, mas há dados de saúde,
possíveis menores e um novo fornecedor. Recomenda-se fazer uma avaliação curta e
**[confirmar]** a lista da CNPD de tratamentos que a exigem (Regulamento n.º 1/2018),
que não foi consultada.

## 9. Registo de atividades

A dispensa para menos de 250 pessoas (art. 30.º, n.º 5) não se aplica a tratamentos
com dados de saúde, nem a tratamentos regulares. As secções 1 a 7 dão a base para o
escrever.

## 10. O problema de acesso: avaliar se houve incidente

**Uma vulnerabilidade não prova que houve violação de dados.** Também não prova o
contrário. A avaliação tem de ficar escrita (art. 33.º, n.º 5), qualquer que seja
a conclusão.

| Pergunta | Onde procurar |
|---|---|
| Desde quando e quem podia explorar? | histórico das regras e das versões; detalhes privados |
| Há sinais de acesso indevido? | consola Firebase: utilização e métricas; contas anónimas recentes; queixas |
| Há registos que mostrem quem leu o quê? | os registos de auditoria de leitura da Google Cloud vêm, em regra, **desligados**; **[confirmar]** no projeto |
| Que dados e quantas pessoas? | secção 2 |
| Que risco para as pessoas? | dados de saúde e contactos agravam |

Se a violação existir e houver risco para as pessoas, a notificação à CNPD é devida
em **72 horas** a partir do conhecimento (art. 33.º); com risco elevado, avisam-se
também os titulares (art. 34.º). Porque o problema já é conhecido, **recomenda-se
pedir aconselhamento jurídico agora**, sem esperar pela publicação da correção.
Não se sabendo se há registos de leitura, pode não ser possível demonstrar que
ninguém acedeu.

## Fontes e limites

Os sites oficiais (EUR-Lex, Diário da República, CNPD, documentação da Google Cloud)
não são acessíveis neste ambiente. Os pontos legais vêm de excertos de pesquisa e de
conhecimento geral: **confirmar nos textos oficiais antes de decidir**.

- [RGPD, art. 33.º (versão do Reino Unido, texto equivalente nestes pontos)](https://www.legislation.gov.uk/eur/2016/679/article/33)
- [WP29 sobre o art. 30.º, n.º 5](https://www.naih.hu/files/WP-29-POSITION-PAPER--Article-30-_5_-GDPR.pdf)
- [Lei n.º 58/2019, art. 16.º (comentário)](https://childreninthedigitalworld.twobirds.com/home/portugal)
- [Registos de auditoria do Firestore](https://cloud.google.com/firestore/docs/audit-logging)
