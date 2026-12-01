# Linha de base 0.6.1

A linha de base é o commit `20aab88cd2f5a64dee6b1edf3a4664d76fd5441e` da `main`, que inclui o PR #3. A suíte foi executada em um worktree Git separado com Node 24.22.3 e Chromium. O checkout mantinha as instruções e os arquivos gerados daquele commit.

| Verificação | Resultado da linha de base |
| --- | ---: |
| Testes da suíte principal | 303/303 |
| Cobertura de linhas, branches e funções nas áreas configuradas | 98,66%, 93,46% e 97,14% |
| Desempenho | 12/12 |
| Chromium com host simulado | 23/23 |
| Auditoria suplementar | 48/58, com as dez falhas registradas antes da refatoração |

A primeira tentativa usou um arquivo extraído sem metadados Git. Dois testes de inventário dependem do Git e falharam nessa configuração. Com o worktree correto, `npm run check` terminou com código zero.

O inventário de código, dependências, distribuição e complexidade usa o mesmo script para as duas versões. Para reproduzir a linha de base, execute `node scripts/audit-metrics.mjs 20aab88` a partir do candidato com as ferramentas de desenvolvimento instaladas. Consulte a [comparação](FINAL_METRICS.md) para o recorte e os números.
