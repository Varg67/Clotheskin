# Dependências e limites de cada entrada

`node scripts/audit-metrics.mjs <ref>` lê os blobs do commit. Sem ref, lê a árvore de trabalho e inclui fontes novas ainda sem commit. O script usa o TypeScript já instalado em `tools/` para inventariar imports e reexports executáveis com destino literal. Tipos de JSDoc ficam fora do grafo. A saída JSON inclui arestas locais, dependências externas, ciclos por componente fortemente conectado e fechamento transitivo de cada entrada. A análise usa `main.js`, `run/` e `src/`. O bundle e a lista de instalação são medidas de distribuição independentes.

| Caminho | Bases em `20aab88` | Contrato da refatoração |
| --- | --- | --- |
| Motor Workshop | `main.js` → `run/program.js` → módulos em `src/core/`, e `run/kin.js` → `node:child_process` | O processo chama o CLI do Workshop pela fronteira de I/O. O motor puro continua utilizável com relógio, armazenamento e chamadas simulados. |
| Tela Workshop | `screen/index.html` → `screen/app.js` → `src/screen/main.js` como entrada do grafo de fontes | A tela continua um script clássico. Seu componente de sonho usa `src/core/dream.js` sem puxar os parsers `sleep.js` e `json.js`. |
| Desenvolvimento | `server.mjs` → `dev/index.html`, interface real e motor; arquivos em `tests/` e `scripts/` | O harness e os testes usam a própria lógica de produção com I/O controlado. Seus arquivos e ferramentas ficam fora da lista do Workshop. |
| Instalação | `kin.json`, `package.json`, motor e imports transitivos, HTML e seus recursos, dados `sample/` | O instalador define a lista exata a partir da revisão escolhida. O guia oficial do Workshop exige o lockfile versionado para instalação no início de cada execução. |

## Dependências externas

- O pacote raiz tem zero dependências npm em runtime. O adaptador de CLI usa apenas o módulo nativo `node:child_process`. Os módulos usados pelo painel e o motor injetável operam sem imports nativos.
- `tools/package.json` declara `@types/node`, `eslint` e `typescript`. O lockfile de desenvolvimento contém 81 entradas na base. Os metadados de licença registram Apache-2.0, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, ISC e MIT. O levantamento é dos metadados do lockfile, sem interpretação jurídica nem inferência sobre risco de versão.
- As chamadas `kin ask`, `kin tell`, `kin files`, `kin kins` e `kin end` são dependências da plataforma. O enquadramento do painel depende do protocolo `postMessage` do Workshop. O mock oficial pode verificar formato de CLI localmente. As propriedades que exigem hospedagem real estão no relatório de regressão.

## Comparação

Na base existem 29 módulos-fonte, 82 arestas locais e zero ciclos. O fechamento de `main.js` tem 16 módulos e o da entrada da tela tem 21. Oito são compartilhados. O painel distribuído ocupa 77.022 bytes e 76.952 unidades UTF-16. Consulte [métricas finais](./FINAL_METRICS.md) para a mesma medição no estado entregue e [relatório de código morto](./DEAD_CODE_REPORT.md) para os elementos retirados de cada fronteira.

[Guia técnico do Workshop](https://downloads.kinusercontent.com/workshop/GUIDE.md)
