# Os 28 cenários da conexão

O que o app tem que fazer, escrito antes do código. Os testes seguem este guia. Se um teste e o guia discordarem, um dos dois está errado: não se muda o guia para o teste passar.

**Ponto de partida, quando nada mais é dito:** régua em 30 minutos, Play às 10:02, primeiro envio às 10:15. "Falha" é conexão perdida. O Kindroid pode atrasar cada início em até 2 minutos.

**"Travado às 11:00"** quer dizer: falhas às 10:15, 10:30 e 11:00, próxima tentativa às 12:00.

## A trava

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 1 | Três falhas seguidas: 10:15, 10:30 e 11:00 | Amarelo nas duas primeiras. Às 11:00 trava, vermelho, próxima às 12:00 |
| 2 | Falhas às 10:15 e 10:30, resposta às 11:00 | Nunca trava. Verde. Próximo envio às 11:30 |
| 3 | Sem permissão às 10:15 | Trava na hora. Próxima às 11:15. A tela diz para conferir as permissões |
| 4 | Kin desligado do app antes das 10:15 | Trava na hora, e nenhuma pergunta sai. Próxima às 11:15 |
| 5 | O mesmo, e o Kin é ligado de volta às 10:40 | Continua travado, e a tela diz que o Kin está ligado de novo. Às 11:15 funciona e solta. Próximo envio às 11:45 |
| 6 | Kindroid atualizando desde as 10:15 | Tenta às 10:45 e 11:45, e aí trava. Próxima às 12:45 |
| 7 | Queda da 01:00 às 06:00, envios às :00 e :30, tela fechada | Falhas à 01:00, 01:15 e 01:45, que trava. Depois 02:45, 03:45, 04:45 e 05:45. Às 06:45 funciona sozinho. Próximo envio às 07:15 |
| 8 | Travado às 11:00, resposta às 12:00 | Solta. Verde. A contagem de falhas volta a zero. Próximo envio às 12:30 |
| 9 | Travado às 11:00, app interrompido no meio da tentativa das 12:00 | O início seguinte anota a tentativa como não terminada. Continua travado. Próxima às 13:00 |

## Você mexendo durante a trava

Todos partem de "travado às 11:00".

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 10 | Pause às 11:20 e Play às 11:40 | Pausado: sem luz. Depois: travado, próxima às 12:00. Com Play só às 12:40, próxima às 12:45 |
| 11 | Stop às 11:20 e Play às 11:22 | Solta. Envio às 11:30. Se falhar, é a primeira falha: amarelo, próxima às 11:45 |
| 12 | Régua em 15 minutos às 11:20 | Continua travado, próxima às 12:00. Quando funcionar, volta de 15 em 15 |
| 13 | Troca para outro Kin às 11:20 | Solta. Envio às 11:30 para o outro Kin |
| 14 | Stop às 12:00, com a pergunta fora | Fica parado e a resposta não é guardada. O Play seguinte começa do zero, sem trava |
| 25 | Só Play às 11:20, um toque | Solta, como no 11. Envio às 11:30 |

## Só a tela

O app funciona normalmente. Nenhum destes pode mostrar "Safety pause".

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 15 | Celular em modo avião das 10:20 às 12:20 | Vermelho, dizendo que é só a tela. O app envia às 10:45, 11:15, 11:45 e 12:15. Na volta, verde, com todos os envios na lista |
| 16 | Rede lenta: cada leitura leva 5 segundos | Amarelo, "This panel is slow". O app não muda. Acima de 8 segundos, a leitura conta como sem resposta |
| 17 | O Kindroid não salva a régua | Amarelo, "A choice was not saved", até salvar ou ser substituída |
| 18 | A tela aberta em dois aparelhos durante a trava | As duas mostram a mesma trava. Stop em uma aparece na outra em até 1 minuto |
| 19 | Celular bloqueado por 3 horas e reaberto | Lê na hora e mostra a situação de agora |
| 20 | Hora do celular 20 minutos adiantada ou atrasada | Não cria nem solta trava sozinha. Limite conhecido: com o celular atrasado, o Play pode não soltar |
| 26 | Tela aberta de um chat em grupo em que o Kin escolhido não está | Não diz que o Kin sumiu. Luz e próximo envio como sempre, e os botões funcionam |
| 27 | A lista de Kins não chega | Depois de 8 segundos, um aviso com "Try again". Some quando a lista chega |
| 28 | Pause e Stop seguidos no celular, que é bloqueado antes de salvar o Stop. Play no outro aparelho. O celular acorda 2 horas depois | O Stop não é mais enviado. O app continua, e o celular avisa que o Stop não foi salvo |

## Os botões de teste

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 21 | Travado às 11:00, teste com o Kin às 11:20, e ele responde | O teste diz que funcionou. `state.json` igual, letra por letra. Continua travado, próxima às 12:00 |
| 22 | Teste com o Kin perto das 10:15 | Fechado desde as 10:13 até o início ser visto, no máximo às 10:18. O envio não é pulado |
| 23 | Teste com o Kin sem resposta nenhuma | Desiste em 3 minutos e meio, vermelho no resultado do teste. O semáforo e o relógio não mudam |

## O registro

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 24 | Travado às 11:00, `state.json` estragado às 11:20, tudo ainda fora do ar | Amarelo, "The record is damaged". Às 11:30 o app guarda uma cópia e recomeça: falhas às 11:30, 11:45 e 12:15, que trava de novo. Próxima às 13:15 |
