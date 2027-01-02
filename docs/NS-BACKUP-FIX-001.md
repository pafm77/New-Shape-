# NS-BACKUP-FIX-001: teste que falhava a partir do ZIP

2 de janeiro de 2027. Branch `development/claude-backup`. Só dados fictícios.
A ferramenta (`firestore-backup.cjs` e `copia.cjs`) não mudou.

## Causa

O teste pedia para gravar na pasta do próprio código e esperava
`inside-repository`. A ferramenta tem duas proteções, por esta ordem:

1. Há um `.git` acima do destino? `inside-repository`.
2. O destino está dentro da pasta do código? `inside the code folder`.

Num clone responde a primeira. Num ZIP não há `.git` e responde a segunda. A
cópia era recusada nos dois casos: o erro estava no teste. A investigar, apareceu
o mesmo defeito num terceiro sítio: a partir de uma pasta do OneDrive falhavam
dois testes, porque responde a proteção da nuvem.

## Correção

Cada proteção é verificada em pastas criadas pelo teste, sem depender do sítio
onde o código está. São 33 testes; havia 31.

Para confirmar que nada ficou mais fraco, retirei da ferramenta, uma de cada vez,
as proteções de Git, da pasta do código e da nuvem: em cada caso falharam 2 ou 3
testes, num clone e num ZIP.

## Versões

| Ferramenta | Versão | Verificado |
|---|---|---|
| Node.js | 26.15.1 | 33/33 |
| Firebase CLI | 16.0.1 | emulador Firestore 1.23.0; recusa Java 21 |
| Java | 25.0.5.1 (Windows), 25 (Linux) | 33/33 |
| Google Cloud CLI | 596.0.2 | Windows e Linux sem conta: a cópia para sem ler |

## Evidências

[CI em `cd37b96`](https://github.com/pafm77/New-Shape-/actions/runs/53292655643),
Linux e Windows:

- 33/33 num clone, no ZIP descarregado do GitHub e no mesmo ZIP dentro de uma
  pasta `OneDrive - Pessoal`, com espaços no caminho.
- Em Windows, os comandos de `BACKUP_ASUS.md` são lidos do guia e escritos numa
  janela `cmd`: testes, cópia sem conta, `check` e restauro de prova
  (`missing 0, extra 0, different 0, new broken links 0`), com a frase escondida.

As duas execuções anteriores falharam em Windows por erros do ensaio: o executor
não tem `unzip`, e a procura por «restore» também apanhava «firestore».

## Guia

Java 25 em vez de 21; nada a instalar no ASUS; restauro de prova com o caminho
entre `\"`; comando dos testes; qual das duas pastas do ZIP abrir.

## Limitações

- O ensaio corre num executor do GitHub, não no ASUS.
- Nunca correu contra o projeto real nem com a tua conta Google.
- `development/claude` tem o teste antigo. Não lhe mexi durante a auditoria.
- O protocolo NS-ORG-001 não está em nenhuma branch. Segui o que a missão diz
  dele: reutilizar ferramentas e não instalar nada no ASUS nem na app.

Ferramentas: Superpowers 7.1.0 (systematic-debugging e
verification-before-completion) e Stop Slop. Instaladas só no ambiente de ensaio:
Java 25, Firebase CLI 16.0.1 e Google Cloud CLI 596.0.2. Custo: 0 €.
