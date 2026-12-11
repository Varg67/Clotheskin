# Regressão de 11 de dezembro de 2026

A fase 10/12 avaliou a versão 0.6.2 da branch refactor/december-2026 em Linux, Node 24.24.0. Base 4247cf9. A main consultada estava em 8e1ca90 e o hotfix local em ca2e518. Revisão própria pelos critérios R11, R07, R08 e R10. A revisão independente está prevista para 12/12.

## Retomada após reabrir o painel

Hipótese testada: o horário de retomada e o consentimento salvo precisam sobreviver ao encerramento da sessão, inclusive durante a virada do dia em São Paulo. O teste usa o motor e o painel reais com arquivos em memória. Um segundo host simulado recebe cópias dos dois documentos e recarrega as preferências e o cartão.

| Etapa | Observação |
| --- | --- |
| Wake now às 23h59, com orçamento curto | A ação retornou “Update deferred until the next start.” e fez zero perguntas. A main e o hotfix falharam na asserção de retryAt. Ambos gravaram 00h14. |
| Branch de continuidade | Gravou 00h00 em retryAt e preservou sleep.wakeAt. Ao reabrir o painel, o cartão ainda mostrava “Lying in bed, sleeping.” e indicava a meia-noite no fuso de São Paulo. |
| Tick da meia-noite, após revogar o consentimento | A resposta foi “Status updated.”. O sonho ficou salvo, o cartão passou a “Lying in bed, awake.” e o controle Wake now desapareceu. Dois ticks com o mesmo horário produziram, ao todo, uma pergunta e zero notas ao Kin. |

A correção de retomada já estava presente na base. O commit b9176d6 acrescenta o teste de regressão. A primeira versão da asserção do painel fixava a hora de São Paulo em qualquer dispositivo. A asserção final compara o horário exibido no fuso do dispositivo. Os 14 testes de retry-flow passaram tanto em UTC como em America/Sao_Paulo.

## Resultados executados

| Bateria | Resultado |
| --- | --- |
| npm run build e npm run check | 343/343 testes principais e 12/12 de desempenho. Cobertura de linhas 99,05%, branches 94,41% e funções 97,41% no escopo configurado. |
| Chromium com playwright-core e host local | 25/25, incluindo falha e recuperação de preferências, foco, consentimento, espera do host e Wake now. |
| Auditoria suplementar | 55/57 em runtime e semântica. O teste separado do contrato de gravação com limitação temporária também passou. Total 56/58. |
| Simulação com relógio virtual | 2.592 combinações, 125 sequências de três ações e 96 rodadas de sete dias. O cenário anual com falhas processou 35.040 ticks, registrou 913 verificações de recuperação e reproduziu a mesma trilha com a mesma semente. |
| Variação de intervalo | Oito intervalos entre 15 e 240 minutos, cada um com 672 ticks em sete dias. |
| Mutação dirigida | 4/4 alterações detectadas numa cópia descartável. O ensaio de mesclagem aponta para o atual src/core/transitions.js. |
| CLI local em modo mock | Sete cenários, incluindo agenda, ação privada, envio autorizado e repetição sem segunda nota. |

## Duas falhas de concorrência conhecidas

No primeiro teste S14, duas execuções manuais simultâneas enviaram seis notas de visual para três chaves. No segundo, dois escritores leram a mesma versão de status.json. As duas operações responderam com sucesso e o arquivo final manteve “In the library.” para o primeiro Kin, cuja atualização dizia “In the study.”. A atualização do segundo Kin foi salva. Estes casos também constam da auditoria anterior. O guia da plataforma consultado descreve uma execução ativa por app. A garantia efetiva de serialização do host é uma pendência da validação real. As expectativas dos dois testes continuam registrando as falhas.

## Continuidade e reprodução

A última evidência datada na branch antes desta rodada era de 08/12. A consulta da referência do GitHub confirmou o mesmo SHA da cópia local. As entregas diárias de 09/12 (JSDoc e documentação técnica em inglês) e 10/12 (desempenho, tamanho e custo) carecem de commits ou relatórios verificáveis nessa sequência. Os resultados acima se aplicam à árvore testada.

Para reproduzir o novo cenário, rode node --test tests/retry-flow.test.js na revisão b9176d6. A suíte completa usa npm run check e npm run test:e2e. Os roteiros suplementares seguem o relatório de regressão do repositório. O arquivo JSON anexo contém as medições da simulação, intervalos, mutações e CLI. A execução utilizou dados sintéticos e zero créditos do Workshop. A validação do Polaris e do host real continua pendente.

[Evidências numéricas](2026-12-11-results.json) · [Auditoria anterior](REGRESSION_REPORT.md)
