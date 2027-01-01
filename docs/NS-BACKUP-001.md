# NS-BACKUP-001: cópia exclusiva da New Shape

1 de janeiro de 2027. Branch `development/claude-backup`, sobre a `main`
(`3f5f76d`). Nenhum projeto real foi acedido. Nada foi publicado nem integrado na
`main`. Procedimento: [cópia no ASUS](BACKUP_ASUS.md).

## O que estava mal

| Problema | Agora |
|---|---|
| A cópia descarregava **todas as contas do projeto**, partilhadas com as outras aplicações, com e-mails e resumos das palavras-passe | Não há código de contas na ferramenta |
| O comando guiado pedia a lista de bases do projeto e escrevia o nome das outras | Só pede a chave temporária |
| No caminho manual, a pasta de destino era verificada depois de ler, e uma pasta na nuvem era aceite | Verificada antes de ler; nuvem, rede e pasta do código recusadas |
| A função de escrita não recusava um projeto real | Recusa tudo o que não seja o emulador |
| A leitura real aceitava qualquer base e projeto | Só a base New Shape |
| O guia indicava 20 000 escritas por dia | São 40 000 unidades, partilhadas |

A opção é explícita: `node scripts/backup/copia.cjs --apenas-newshape`.

## Ficheiros

`scripts/backup/`: `firestore-backup.cjs`, `copia.cjs`, os dois testes,
`exclusivo.test.cjs` e `windows-check/` (ensaio). `scripts/firestore-test-target.cjs`,
`.github/workflows/backup-checks.yml`, `vercel.json` e `web/vercel.json` (só o
bloqueio de publicação desta branch), `docs/BACKUP_ASUS.md` e este registo.
Nenhum ficheiro da app.

## Testes

Só dados fictícios.

| O quê | Resultado |
|---|---|
| Testes da ferramenta, Node 22.24.0 e 26.15.1, Linux | 31/31 em cada |
| CI: Linux e Windows com Node 26.15.1 | verde |
| Cópia guiada num terminal Windows: frase escondida, acentos certos, ficheiro cifrado | passa |
| Comandos `check` e de restauro, numa cópia limpa sem `.git` | `missing 0, extra 0, different 0, new broken links 0` |
| Testes dos emuladores em `development/claude` com a mesma ferramenta | 100/100 |

O ensaio principal (`exclusivo.test.cjs`) corre a cópia guiada pelo caminho real,
com a rede desviada para o emulador, e três bases fictícias: um único pedido, só à
base New Shape; restauro noutra base; comparação de todos os documentos e campos
percorrendo as bases sem usar a consulta da ferramenta; as outras duas bases com
os mesmos documentos, campos e datas de escrita.

## Consumo estimado

Uma consulta, cerca de 256 unidades de leitura por MB guardado, sem escritas.
Com 10 MB: 2 560. Com 30 MB: 7 680 (15% das 50 000). A ferramenta recusa acima de
35 000 no total do dia. O tamanho real da base ainda não é conhecido.

## Limitações

- Nunca correu contra o projeto real: não está provado que a consulta única
  funcione no Firestore Enterprise, nem que a conta tenha permissão.
- Não sei em que menu a consola mostra o tamanho em MB.
- O ASUS e o `gcloud` verdadeiro não foram testados; no Windows usou-se um
  substituto.
- A resposta é lida para a memória: 614 MB com 30 MB guardados.
- As datas internas do Firestore por documento não são copiadas.
- Não há restauro para a base real nem cópia de contas.
- Sobre as outras duas bases: esta missão não fez nenhum pedido real, e a
  ferramenta não tem como as ler pelo comando guiado nem escrever nelas. Não
  observei o estado delas.

## Parecer

| Ação | Parecer |
|---|---|
| Cópia da base New Shape no ASUS | **GO com condições**: tamanho em MB visto na consola; leituras de hoje + cópia até 35 000; entre as 05:00 e as 07:00; código desta branch |
| Cópia de contas | **NO-GO**: não existe; precisa da tua aprovação |
| Restauro para a base real | **NO-GO**: não existe |
| Comando antigo, sem `--apenas-newshape` | **NO-GO**: apagar ZIPs antigos |

Ferramentas: Superpowers 7.1.0 (testes primeiro e verificação) e Stop Slop. UI UX
Pro Max não usado. Argent não instalado. Custo: 0 €.
