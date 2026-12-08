# Legibilidade e complexidade — 8 de dezembro de 2026

Fase 07/12. Base [9449faa](2026-12-07-state.md) em refactor/december-2026. [Implementação ce2ce83](https://github.com/Varg67/Clotheskin/commit/ce2ce83fa85c34224bf72e3271600032a062b291). A main estava em 8e1ca90 e o hotfix local em ca2e518. Revisão própria conforme R05, R03, R07, R08, R10 e R11. A revisão independente R12 permanece para 12/12.

## Hipótese e verificação

A seleção de evento, o estado da noite e a renovação de notas estavam misturados com operações de entrada e saída. A hipótese foi que separar as decisões permitiria remover gravações repetidas no código sem alterar a ordem ou a quantidade de chamadas em execução.

Apliquei um diagnóstico local mais rigoroso aos dois módulos alterados. O limite permanente de 12 do repositório foi mantido. Execute em cada revisão com as ferramentas de desenvolvimento instaladas.

```sh
node tools/run.mjs eslint run/program.js run/disclosure.js --rule 'complexity: [error, 10]'
node scripts/audit-metrics.mjs HEAD
```

O diagnóstico falhou na base com quatro ocorrências e passou na candidata. Nenhum defeito funcional novo foi reproduzido. Os dois testes adicionados passaram em ambas as revisões. Eles cobrem a precedência do Kin informado pelo host, o fallback de eventos antigos, a operação desconhecida e a preservação de uma noite sem repetir a confirmação.

| Função | Antes | Depois | Regra extraída e complexidade |
| --- | ---: | ---: | --- |
| runProgram | 12 | 7 | eventError (6) rejeita eventos antes de ler arquivos |
| onAction | 12 | 9 | actionKinId (4) dá prioridade ao Kin do host |
| afterReading | 11 | 2 | nightAfterReading (10) decide manter, encerrar ou confirmar a noite |
| lookFacts | 12 | 9 | hasRecentLook (5) verifica a marca da nota e a janela de renovação |

A leitura é gravada antes da pergunta extra de sono. Os demais caminhos concluídos usam uma única chamada comum de sucesso. O campo doing vem da observação atual. Uma pose de repouso por si só não encerra uma noite confirmada. A marca da roupa completa pode evitar uma nota repetida, sem enviar detalhes antigos.

A média de complexidade passou de 3,42 para 3,41 e o máximo global continuou em 12. Cinco funções ainda atingem 12, contra oito na base. Permanecem kindOfPiece, applyPieces, cleanLocation, normalizeStatus e describeDoing. A distribuição passou de 256.103 para 255.699 bytes, com 31 arquivos, 34 módulos de produção, 109 ligações e zero ciclos.

## Comparação local

- Em cópias isoladas das duas árvores, instrumentei temporariamente tests/retry-flow.test.js após update e tick com TZ=America/Sao_Paulo. As 30 linhas com resposta, status.json bruto, cartão, previsão, erro e perguntas foram idênticas. SHA-256 0820ec74945e6831eef3f75867d33bba0356370fbdcaf3a6697081d749c7ce79. Os dois registros adicionais em relação ao dia 7 incluem a proteção de configurações ilegíveis.
- O Wake now adiado continuou retornando “Update deferred until the next start.” e indicando no painel a previsão da pergunta. O teste na fronteira de 15 minutos confirmou uma única retomada.
- Comparei 42 cenários usando fakeKindroid, com três estados iniciais (sem noite, confirmada, negada), sete observações posteriores (postura, sono, postura com sono, café, localização, sono encerrado e observação de um bebê dormindo) e compartilhamento ligado ou desligado. Respostas, arquivos, perguntas, notas e quantidades de gravações coincidiram.
- Comparei 96 projeções de lookFacts com três campos, quatro marcas anteriores, com e sem roupa consolidada e idades de 0, 39.599.999, 39.600.000 e 43.200.000 ms. Nenhuma divergência. Essas duas matrizes foram experimentos locais temporários.
- Linux, Node 24.22.3 e ferramentas locais com lockfile idêntico. npm run build e npm run check passaram. Foram 342/342 testes principais, zero TODO, cobertura de linhas de 99,05% no recorte configurado e 12/12 testes de desempenho. Chromium com playwright-core, painel real e host simulado, 25/25 cenários.

Não houve acesso a dados reais, consumo de créditos ou instalação no Workshop. A compatibilidade com o host real e o Polaris segue pendente.
