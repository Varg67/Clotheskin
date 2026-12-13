# Clotheskin 0.6.2 | Retomada do despertar em 4 de dezembro de 2026

A fase 03 partiu de [895920e](2026-12-03-characterization.md). A correção e os testes estão em [92b54de](https://github.com/Varg67/Clotheskin/commit/92b54dea386d0d78f3a830afa863dcab026101ba). Os papéis R07, R10 e R11 orientaram as verificações de estado, agendamento e regressão.

## Causa

O agendador usava o horário mais tardio entre sleep.until e retryAt. Uma tentativa antecipada de acordar o Kin deixava o prazo original da noite intacto. Em consequência, a tentativa salva para 02h15 ficava bloqueada até a manhã. O mesmo campo retryAt também serve para erros de leitura comum. Dar prioridade a ele em toda noite poderia disparar perguntas sobre sonhos sem pedido de despertar.

O motor agora antecipa o início da janela da pergunta sobre o sonho quando o despertar é solicitado, inclusive em caso de falha ao listar os Kins. Preserva wakeAt e a leitura de sono até encerrar a noite. O intervalo de recuperação do serviço continua limitando a próxima tentativa. Para adiamentos por falta de tempo, o app usa o próximo quarto de hora estritamente posterior ao início da operação. A regra também se aplica a leituras adiadas.

## Evidências

Execute `node --test tests/retry-flow.test.js`. Na base com os dois TODO reativados e três testes adicionais, sete casos passaram e cinco falharam. Após a correção, todos os doze passaram.

| Caso | Antes | Depois |
| --- | --- | --- |
| Wake now às 02h00 com 20 segundos de orçamento ou erro 503, intervalo de 15 minutos | Às 02h15 o cron fazia zero perguntas, devolvia “No update is due yet.” e o cartão continuava dormindo | O painel prevê 02h15. O cron faz uma pergunta, devolve “Status updated.”, limpa sleep e retryAt e mostra “Lying in bed, awake.” |
| Orçamento curto às 02h14 | retryAt às 02h29 | Às 02h15 o pedido é retomado uma única vez, inclusive repetindo o gatilho |
| Falha ao listar os Kins | O pedido de despertar se perdia | A recuperação da lista permite perguntar pelo sonho no horário de nova tentativa |
| Segundo erro 503 | A segunda tentativa era ignorada | Nova tentativa às 02h45, sem pergunta às 02h30 |
| Leitura comum com erro durante a noite | A noite seguia até o horário normal | O controle continuou passando |

Uma simulação adicional em America/Sao_Paulo às 02h00 locais mostrou “Waking up: the dream question comes around 2:15 AM.”. Após a retomada, a previsão passou para 02h30.

## Validação e limites

Node 24.22.3, build regenerado, npm run check aprovado com 332/332 testes principais, zero TODO, 98,95% de linhas cobertas e 12/12 testes de desempenho. Os 23 cenários existentes do painel passaram no Chromium com host simulado. Os testes novos usam o store, o motor e os formatadores reais com arquivos em memória. O Workshop real e o Polaris continuam pendentes.

O esquema v1 continua compatível. Entradas antigas que registraram uma falha antes desta correção podem ter o mesmo retryAt para leitura e despertar. O motor respeita o prazo original nesses casos ambíguos. Um novo pedido explícito de despertar aplica a regra corrigida.
