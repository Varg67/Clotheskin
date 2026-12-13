# Clotheskin 0.6.2 | Caracterização de 3 de dezembro de 2026

Base d360ae9 na branch refactor/december-2026, com o runtime de 8e1ca90. Testes em cbcdf46. A [linha de base](2026-12-02-baseline.md) identificou a perda da retomada. A fase 02 do protocolo cobre a persistência, o contrato do Workshop simulado e a regressão (R07, R10, R11).

## Como reproduzir

Execute `node --test tests/retry-flow.test.js` com Node 24.22.3. Os nove casos usam o store real do painel, runProgram, o relógio e arquivos em memória de fakeKindroid. O canal simulado relê status.json após a ação e depois do cron. As verificações usam os textos do painel e a leitura do cartão. O conteúdo de uma resposta do motor pode diferir do alerta que a tela exibe.

| Cenário | Resultado observado |
| --- | --- |
| Leitura com orçamento de 20 segundos | Adiamento sem contar falha. O cartão antigo persiste e o cron lê uma vez às 02h15 UTC. |
| Leitura com erro 503 | Uma falha de serviço. O painel informa a falha e a nova leitura limpa os contadores. |
| Resposta inválida à leitura | Uma falha de resposta e zero de servidor. O painel preserva a leitura e se recupera no próximo ciclo. |
| status.json truncado | O motor recusa a leitura, preserva os bytes e evita perguntas. O painel retém o cartão anterior e se recupera após restaurar o arquivo. |
| Escrita rejeitada | O canal simulado propaga a exceção ao store, que oferece nova tentativa. O arquivo anterior permanece intacto. A repetição manual salva a leitura. |
| Leitura manual com erro 503 durante a noite | O cron respeita o sono às 02h15 e pergunta pelo sonho às 09h45, dentro da tolerância do agendador. |
| Despertar programado com erro 503 às 09h45 | Retomada às 10h00, uma pergunta, cartão acordado e erro limpo. |
| Wake now antecipado com orçamento curto ou erro 503 | Dois testes reproduzem a falha detalhada abaixo. |

## Defeito em aberto

Hipótese testada: um pedido explícito de despertar às 02h00 UTC deve voltar a perguntar pelo sonho no horário gravado para nova tentativa. O orçamento curto produz a mensagem de adiamento e o 503 produz falha. Ambos gravam retryAt às 02h15, com sleep.until às 09h50 e wakeAt às 10h00. O painel omite 02h15 na previsão. Às 02h15 o cron responde “No update is due yet.”, faz zero perguntas e mantém “Lying in bed, sleeping.”.

Os dois testes falharam antes da marcação TODO. Continuam executando e comparando com o resultado desejado. A fase 03 deve remover a marcação, repetir os casos e registrar o resultado após a correção. O critério é uma pergunta pelo sonho, noite encerrada, cartão acordado e retryAt limpo. Uma leitura comum malsucedida durante a noite também grava retryAt. Dar prioridade indiscriminada a esse campo causaria um despertar indevido.

## Verificações locais

npm run build e npm run check concluídos. Dos 329 testes, 327 passaram e dois permanecem em TODO. Cobertura de linhas de 98,95%. Os 12 testes de desempenho passaram. A etapa de caracterização só adicionou testes e documentação.
Os 23 cenários existentes de interface passaram em Chromium com host simulado. Os nove casos novos foram executados no Node. A validação com um Kin real fica pendente.
