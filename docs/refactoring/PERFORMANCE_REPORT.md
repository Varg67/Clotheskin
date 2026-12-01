# Desempenho e carga

## Medições pareadas

| Exercício | 0.6.1 | 0.6.2 candidata |
| --- | ---: | ---: |
| Limpeza de estado sem expiração, mediana | 249,29 µs | 5,73 µs |
| Limpeza de estado sem expiração, p95 | 347,07 µs | 13,44 µs |
| Cena estável por sete dias, intervalo de 30 min | 336 consultas e 336 escritas | 336 consultas e 336 escritas |
| Caracteres UTF-16 dos prompts na mesma cena estável | 1.001.280 | 1.001.280 |
| Estado final da mesma cena | 640 bytes | 783 bytes |
| Estado ao fim do cenário regular de 365 dias | 1.115 bytes | 1.242 bytes |
| Orçamentos de desempenho do projeto | 12/12 | 12/12 |

O microbenchmark chama `forgetOld` com os mesmos 96 registros válidos, o mesmo relógio e nenhum sonho ou Stop a limpar. Ele aquece as duas versões e alterna 25 pares de medições de 240 chamadas. A troca elimina duas serializações por entrada que já está em ordem. Reproduza com `node scripts/benchmark-cleanup.mjs <worktree-0.6.1>`. O tempo medido pertence à função local e não estima a latência de uma execução hospedada.

O cenário regular de 365 dias manteve 35.040 disparos, 12.411 consultas de leitura, 366 de sono, 365 de sonho e 13.506 escritas nas duas revisões. O campo opcional de movimento aumentou o tamanho do registro. A varredura de oito intervalos do app manteve as contagens de consultas e escritas. Métricas de tempo total e RSS do processo de simulação também variam com carga concorrente, JIT e GC. Não há estimativa de minutos, créditos ou tokens no Workshop a partir dessas medições.
