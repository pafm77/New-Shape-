# Lista de validação manual

Para o Pedro. **Nada disto está feito.** Só há duas formas de testar o login novo
antes de publicar: a [demonstração no computador](DEMONSTRACAO.md) (secção 0) ou o
ambiente alojado de ensaio, que ainda não existe e precisa de autorização.

Candidata testada (SHA): ________  Data: ______  Aparelho e versão: ______________

## 0. Já possível: demonstração no computador

- [ ] Perfil do treinador: **Entrada na app (alunos já registados)** e, por baixo,
      **Convite para novo aluno**, ambos a copiar o link.
- [ ] Ficha da Ana: **Enviar convite de ativação** → abre «Ativar a tua conta».
- [ ] Ativar com 910000001 e uma palavra-passe → área do aluno com os planos.
- [ ] Sair e entrar com telemóvel e palavra-passe; não há campo de e-mail.
- [ ] Palavra-passe errada → «Telemóvel ou palavra-passe incorretos.»
- [ ] **Esqueci-me da palavra-passe** → o link aparece no terminal.
- [ ] Ficha: **Repor acesso sem e-mail** pede que confirmes como verificaste a identidade.
- [ ] **Passagem para contas individuais** → *Ver estado* mostra quem falta.
- [ ] O aspeto é o aprovado (cores, logótipo, menus).

## 1. APK: atualização por cima (Android real)

Como [compilar e assinar](VALIDACAO_DISPOSITIVOS.md#apk-compilar-e-assinar-com-a-chave-original).
Antes: [cópia de segurança](GUIA_COPIA_E_CONSUMO.md).

- [ ] Anotar versão, número de alunos, um plano de um aluno e a agenda da semana.
- [ ] As duas linhas `SHA-256` de `apksigner` são iguais.
- [ ] Instalar **sem desinstalar**; a sessão continua.
- [ ] O que anotaste está lá; a versão é 2.0.1.
- [ ] Lembrete de aula daqui a 1 hora chega com o ecrã desligado.
- [ ] O aviso de fim de descanso toca.
- [ ] Relatório PDF de um aluno abre.

## 2. Web do treinador (computador e telemóvel)

- [ ] Entrar, ver agenda, marcações, pagamentos e avaliações como antes.
- [ ] Criar e editar um plano num aluno de teste; gerar o PDF do plano.
- [ ] Apagar um plano «da plataforma» num par de planos de teste: **os de outros
      alunos ficam**.
- [ ] Mensagens WhatsApp continuam a abrir com o texto certo.
- [ ] Alunos → abrir uma ficha: aparece «A carregar planos de treino…» e depois
      os planos; o botão do relatório só responde nessa altura (Web e APK).
- [ ] Fechar a app, registar uma carga como aluno de teste, reabrir: o registo
      pode demorar até 10 minutos a aparecer; tocar em **Atualizar** mostra-o já.
- [ ] Mudar um plano num aparelho e tocar em **Atualizar** no outro: aparece a
      mudança. Sem rede, o aviso diz que não atualizou (Web).
- [ ] APK: acrescentar dois exercícios, agrupar, separar e registar uma carga: o
      ecrã mostra o resultado sem fechar a app, e continua igual depois de
      **Atualizar**.
- [ ] APK: o botão **Atualizar** cabe no ecrã e não tapa nada.

Os pontos que escrevem dados usam a base **real**: fazer só com alunos de teste
criados por ti, ou no ambiente de ensaio.

## 3. iPhone (Safari), no ambiente de ensaio

Repetir com a app adicionada ao ecrã principal.

- [ ] Abrir o convite recebido no WhatsApp → «Ativar a tua conta».
- [ ] Ativar; fechar e reabrir: continua com sessão.
- [ ] O teclado abre em modo de número no campo do telemóvel.
- [ ] O preenchimento automático guarda telemóvel e palavra-passe.
- [ ] Relatório PDF abre e permite guardar.
- [ ] Notificações (só com a app no ecrã principal).

## 4. Android (Chrome), no ambiente de ensaio

- [ ] Os mesmos passos da secção 3.
- [ ] Entrar num segundo aparelho: os mesmos dados.

## 5. Recuperação por e-mail (caixa real de teste)

- [ ] Pedir com um telemóvel com e-mail → chega, e **não vai para o lixo**.
- [ ] A nova palavra-passe entra; a antiga não.
- [ ] Os outros aparelhos pedem a nova palavra-passe.
- [ ] Pedir com um número que não existe → a mesma mensagem no ecrã.
- [ ] Mudar o e-mail em **A minha conta** e confirmar no novo endereço.

## 6. Convites

- [ ] O convite da ficha segue para o número certo no WhatsApp.
- [ ] Um convite já usado não serve outra vez.
- [ ] Um convite antigo deixa de servir quando se envia um novo.
- [ ] Com o telemóvel errado, o convite não ativa.
- [ ] **Convite para novo aluno** cria uma ficha nova, sem acesso a outras.
- [ ] Registar um número que já existe não cria ficha duplicada.

## 7. Atualização e reversão

- [ ] Seguir a ordem de [atualização](VALIDACAO_DISPOSITIVOS.md#atualização).
- [ ] No ensaio: desligar o login novo com um aluno ativado; o aparelho dele não
      aparece como pedido de treinador.
- [ ] Voltar a ligar: entra com a mesma palavra-passe.

## Se algo falhar

Anotar o passo, o aparelho, o que apareceu e uma captura **sem dados de alunos**.
Não continuar para a publicação.
