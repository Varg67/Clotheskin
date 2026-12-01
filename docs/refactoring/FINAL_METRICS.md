# Métricas antes e depois

| Métrica | `20aab88` · 0.6.1 | `21b005f` · 0.6.2 candidata |
| --- | ---: | ---: |
| Arquivos JS de produção | 29 | 33 |
| Linhas de código | 2.590 | 2.808 |
| Linhas de comentário | 885 | 928 |
| Linhas em branco | 351 | 376 |
| Bytes dos fontes JS de produção | 210.922 | 224.251 |
| Módulos alcançáveis pelo motor / painel | 16 / 21 | 20 / 20 |
| Arestas de dependência internas / ciclos | 82 / 0 | 103 / 0 |
| Dependências npm de runtime | 0 | 0 |
| Entradas travadas no ambiente de desenvolvimento | 81 | 81 |
| Blocos exatos de cinco linhas repetidos entre arquivos | 0 | 0 |
| Complexidade ciclomática média / máxima | 3,31 / 12 | 3,39 / 12 |
| Arquivos / bytes na lista de instalação | 25 / 253.116 | 30 / 256.160 |
| Bytes de `screen/app.js` | 77.022 | 66.465 |
| Falhas de lint ou tipos na execução final | 0 | 0 |

As contagens de produção abrangem `main.js`, `run/` e `src/`. A lista de distribuição inclui manifesto, lockfile quando aplicável, código executável, painel e arquivos de amostra. O script separa linhas não vazias de código dos comentários removidos pelo bundler, lê imports e reexports do AST, calcula ciclos e alcançabilidade e usa a regra `complexity` do ESLint. A janela exata de cinco linhas detecta cópias textuais entre arquivos. Similaridade semântica e complexidade cognitiva não foram quantificadas.

O painel reduziu **10.557 bytes, ou 13,7%**. O motor ganhou os módulos explícitos de armazenamento, compartilhamento e continuidade. A lista de instalação cresceu **3.044 bytes** e passou a incluir o lockfile. As métricas globais de fonte e complexidade média subiram. O ganho arquitetural verificável está na retirada do parser e do sono do grafo do painel e na responsabilidade explícita dos módulos.

```sh
node scripts/audit-metrics.mjs 20aab88
node scripts/audit-metrics.mjs 21b005f
```

Os testes, a cobertura, as medições de tempo e as limitações estão nos relatórios de [regressão](REGRESSION_REPORT.md) e [desempenho](PERFORMANCE_REPORT.md).
