# Como o código se organiza

Para o app não virar um bloco só, e para nenhum valor ficar escrito em dois lugares.

## Onde mora cada valor

| O que é | Onde fica |
|---|---|
| Regra de um módulo (intervalos, esperas, keys) | `config.js` na pasta do módulo, em `src/core/` |
| O que o Kindroid limita ou responde | `src/core/kindroid.js` |
| Minuto e hora | `src/core/time.js` |
| Nomes dos arquivos salvos | `src/core/saved.js` |
| Tempos de uma execução | `run/limits.js` |
| Tempos da tela | `src/screen/config.js` |
| Tipos de campo das perguntas (texto, sim ou não) | `src/core/field.js` |
| O que "same" quer dizer, com as listas de palavras | `src/core/same.js` |
| Pergunta ao Kin | `question.js` na pasta do módulo |
| Frases da tela | Junto do que as mostra, em `src/screen/`: o relógio em `texts.js`, lugar e roupa em `cards.js`, sono e sonho em `sleep-card.js` e `dream-text.js`, semáforo em `connection-texts.js`, lista de envios em `draw.js` |
| Cores e medidas da tela | variáveis no começo de `screen/clock.css` |

Um valor usado uma vez só, que não decide nada, fica onde é usado.

## Regras

1. Um assunto por arquivo. Perto de 150 linhas, vale olhar se há dois assuntos.
2. Um módulo não usa outro módulo. Quem junta os módulos é o `run/`.
3. O módulo decide, o `run/` executa. Em `src/core/` nada fala com o Kindroid.
4. Um arquivo de teste para cada arquivo com regras, mais os testes do conjunto.
5. O que ninguém usa sai.

## O que acusa um erro sozinho

- Número sem nome dentro de uma função: o `npm run lint`.
- Estado, nome de arquivo ou key escrito fora do lugar, módulo que usa outro, função sem uso, `kin.json` diferente dos valores do código, tempos que não cabem: os testes.

## Para mudar um valor

Mude no lugar da tabela, rode `node v2/scripts/build-screen.mjs` e depois os testes.
