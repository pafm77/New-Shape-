# NS-CLAUDE-007: índices do Firestore Enterprise

31 de dezembro de 2026. **Nenhum índice foi criado.** Nada foi publicado,
integrado na `main` ou aplicado a dados reais. Custo: 0 €.

## Evidências recebidas do Pedro

A base da New Shape não tem índices. Query Insights: três consultas em 24 horas,
nada em 30 dias. 411 000 leituras e 99 000 escritas por mês; pico de cerca de
44 000 leituras num dia. Spark com quota partilhada.

## Feito

| Ponto | Resultado | Onde |
|---|---|---|
| 1. Auditar consultas | 41 entradas da app Web (`main` e candidata); o Android usa os mesmos campos; um teste apanha campos esquecidos | `indices/consultas.json` |
| 2–3. Índices e prioridades | 9 recomendados (aluno), 3 a criar primeiro; grupo que depende dos dados; grupo a não criar | [índices][doc] |
| 4. Particularidades Enterprise | um campo chega; sem `__name__` automático; densos por omissão; documento via índice paga 1 unidade ou mais | [índices][doc] |
| 5. Configuração isolada | ficheiro proposto, fora do `firebase.json`; deploy Vercel bloqueado na branch | `development/claude-indices` |
| 6. Impacto | escritas, armazenamento, construção e desempenho | [índices][doc] |
| 7. Validar com dados fictícios | cada consulta filtrada no emulador Enterprise e Standard | `indices/consultas.emu.test.cjs` |
| 8. Estimativas | modelo corrigido; análise local de uma cópia com os tamanhos reais | `indices/analisar-copia.cjs` |
| 9–10. Instruções e reversão | passo a passo, comandos, riscos | [índices][doc] |
| 11. Cópia de segurança | guia com o passo da análise; ferramenta guiada indica-o | `docs/GUIA_COPIA_E_CONSUMO.md` na branch |
| 12. Dossiê | atualizado | [dossiê](AUDITORIA_CODEX.md) |

[doc]: https://github.com/pafm77/New-Shape-/blob/development/claude-indices/docs/INDICES_FIRESTORE.md

## Erro corrigido

A NS-CLAUDE-006 calculava uma consulta com índice somando os bytes dos
documentos devolvidos. Os exemplos oficiais mostram que cada um paga pelo menos
1 unidade.

| Valor | Na 006 | Corrigido |
|---|---|---|
| Abertura ilustrativa do aluno, com índices | 22 | 141 |
| Login individual, 100 alunos, 12 planos, utilização alta, com índices | 21 100 | 38 800 |
| Idem, 500 alunos | 105 500 | 194 000 |

Também propunha índices para o treinador (por exemplo `sessions.startMillis`)
que podem tornar a consulta mais cara.

## Por fazer

1. Pedro: cópia de segurança e análise local.
2. Pedro: medir `bookings` no separador **Explanation** e aprovar o primeiro
   índice.
3. Depois de cada índice: medir de novo e ver o consumo.
4. Reduzir o que a área do treinador carrega exige alterar a app; não foi feito.

## Ferramentas

Superpowers 7.1.0 (testes primeiro e verificação) e Stop Slop. UI UX Pro Max não
usado. Argent não instalado. Só na pasta temporária da sessão: emulador
Firestore 1.23.0, `firebase-tools` 16.0.1 e Java 25; nada entrou na aplicação.
