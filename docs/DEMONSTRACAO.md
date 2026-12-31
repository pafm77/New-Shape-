# Demonstração com dados fictícios

## A. No teu computador (pronta a usar, 0 €)

Abre duas janelas: a do treinador e um «telemóvel». Podes enviar um convite,
ativar a conta, sair, entrar, recuperar a palavra-passe e ver a área do aluno.

**Separada da produção:** o ficheiro que liga a app ao Firebase é trocado por um
que só conhece o emulador, e as janelas não conseguem chegar à internet. Nada é
publicado. Os dados desaparecem ao fechar.

**Instalar uma vez:** [Node.js 22](https://nodejs.org) e
[Java 21](https://adoptium.net). Descarregar a branch `development/claude`
(*Code → Download ZIP*), extrair, e na pasta `security/student-accounts/e2e`:

```
npm run setup
npm run demo
```

O `setup` descarrega algumas centenas de MB. O `demo` mostra no terminal os
passos a seguir. Para terminar: `Ctrl+C`.

**Limites:** o convite não passa pelo WhatsApp (abre direto na outra janela) e o
e-mail não é enviado (o link aparece no terminal). Não serve para testar em
telemóveis reais.

**Testado:** em Linux, a partir de uma cópia limpa, com verificação automática
(`DEMO_CHECK=1`). O `npm run setup` completo e o Windows **não** foram testados.

## B. Alojada, para telemóveis reais (avaliação; nada criado)

É possível sem custos, mas precisa de autorização e de contas tuas.

| Peça | Onde | Custo |
|---|---|---|
| Projeto Firebase só de demonstração, plano Spark, base `(default)` | Firebase | 0 € |
| Página da app | Firebase Hosting do mesmo projeto | 0 € dentro da quota gratuita |
| Worker e base D1 de demonstração | Cloudflare Free | 0 € |

Condições antes de a criar:

1. A app tem a configuração de **produção** por omissão. A versão alojada tem de
   trocar o ficheiro de ligação inteiro, como a demonstração local, e não apenas
   definir variáveis: uma variável esquecida ligaria à produção.
2. Verificação na compilação de que o identificador do projeto real não aparece
   no resultado.
3. Regras publicadas só no projeto de demonstração.
4. Só dados inventados e números de telemóvel fictícios; o registo aberto limitado
   a quem tem o link.

O que só este ambiente permite: iPhone Safari, Android Chrome, app no ecrã
principal, e-mail numa caixa real e convite por WhatsApp.
