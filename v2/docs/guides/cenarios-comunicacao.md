# Os cenários dos avisos ao Kin

O que o app tem que fazer com os avisos (`kin tell` com key), escrito a partir do contrato em [communication.md](../modules/communication.md), sem olhar o código. Os testes seguem este guia. Se um teste e o guia discordarem, um dos dois está errado: não se muda o guia para o teste passar.

**Aviso** é um fato contado ao Kin. Você não o vê, mas o Kin passa a saber dele em todas as conversas, também em grupo e em ligações, e pode falar dele. Só existem dois: o do sono e o do sonho. Enquanto esses módulos não existem, um módulo de mentira pede os avisos nos testes.

**Ponto de partida, quando nada mais é dito:** Play às 10:02, régua em 1 hora, Kin A escolhido, tudo funcionando. Os envios saem aos 15 minutos de cada hora. O módulo quer o aviso do sono, por 8 horas, a partir das 22:00. O app começa a cada 15 minutos, e o Kindroid pode atrasar cada início em até 2 minutos. "Às 22:15" quer dizer: no início desse quarto de hora.

## Um dia normal

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 1 | O módulo quer o aviso às 22:00 | Contado uma vez, às 22:00. Vale até perto das 06:00 |
| 2 | Quer o mesmo aviso em todos os inícios até as 05:45 | Nada é contado de novo |
| 3 | Ainda quer o mesmo depois que ele acabou | Contado de novo no primeiro início depois do fim. Antes do fim, não |
| 4 | Às 23:00 o texto muda | O novo é contado às 23:00 e substitui o antigo. O Kin fica com um só |
| 5 | Às 23:00 não quer mais | Retirado às 23:00 |
| 6 | Deixa de querer depois que ele acabou | Nada é mandado. Só sai de `scene.json` |
| 7 | Quer o do sono até as 07:00. Às 07:00, só o do sonho | Às 07:00 retira o do sono, se ainda vale, e depois conta o do sonho |
| 8 | Nenhum módulo quer nada | Nenhum aviso, e `scene.json` não é salvo |
| 9 | A noite tem uma mudança de horário | O aviso vale 8 horas de verdade |

## Você mexendo

Todos partem do aviso contado às 22:00.

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 10 | Stop às 23:05 | Retirado às 23:15 |
| 11 | Pause às 23:05 e Play às 01:00 | Fica com o Kin o tempo todo. Nada é contado de novo |
| 12 | Pause às 23:05, e o texto muda às 23:30 | Nada é contado durante o Pause. Com Play às 01:05, o novo é contado às 01:15 |
| 13 | Pause às 23:05 até depois do fim | O aviso acaba sozinho e sai de `scene.json`. Nada é mandado |
| 14 | Troca para o Kin B às 23:05 | Às 23:15 retira do A e conta ao B |
| 15 | Pause, e depois troca para o Kin B | Retira do A. Nada é contado ao B até o Play |
| 16 | Stop às 23:05 e Play às 23:10 | Nenhum início viu o Stop: o aviso fica, e nada é contado de novo |
| 17 | Stop no instante em que o app ia contar o aviso, às 22:00 | O app lê os botões antes de contar. O aviso não sai |
| 18 | O Kin A é desligado do app às 23:05, e você escolhe o B | O B recebe o aviso normalmente. O do A continua anotado até o Kindroid aceitar a retirada ou até ele acabar. O app pode tentar retirá-lo |

## Quando algo falha

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 19 | O Kindroid recusa o aviso das 22:00 em diante | Tenta nos inícios das 22:00, 22:15, 22:45 e 23:45, e depois de hora em hora. Uma falha passageira é repetida uma vez no mesmo início |
| 20 | O mesmo, e o texto muda às 23:00 | O novo é tentado às 23:00, sem esperar as 23:45, e começa uma contagem própria |
| 21 | O Kindroid recusa a retirada das 23:00 em diante | Tenta com o mesmo espaço: 23:00, 23:15, 23:45, 00:45. Quando o aviso acaba, só sai de `scene.json` |
| 22 | O aviso chega ao Kin, mas a resposta se perde | O app não tem certeza e conta de novo. O Kin fica com um só |
| 23 | O app é interrompido no meio do aviso | Já estava anotado como "talvez". O início seguinte conta de novo |
| 24 | Só os avisos falham, das 21:50 às 01:10 | Depois da volta, o aviso é contado em até 1 hora. Nenhum envio do relógio muda por causa dele |
| 25 | `scene.json` estragado às 23:00 | Copiado para `scene.damaged.json`. O aviso que o módulo quer é contado de novo, e o da outra key é retirado. O relógio continua |
| 26 | `scene.json` não pode ser lido às 22:00 | Nenhum aviso nesse início. Vai no próximo |
| 27 | O módulo quer o aviso só a partir das 22:15, e o Kin demora 70 segundos para responder ao envio das 22:15 | O envio vem primeiro. Sem tempo para o aviso, ele espera o início das 22:30 |
| 28 | A primeira de duas chamadas falha: retirar o sonho e contar o sono | A outra é feita mesmo assim |
| 32 | Tudo sem conexão das 21:50 às 01:10 | O app nem consegue ler os seus arquivos. Contado às 01:15, no primeiro início depois da volta |
| 33 | O módulo não quer mais o aviso às 23:15, na hora de um envio | O aviso é retirado antes, e a pergunta do lugar já sai sem ele |
| 34 | O mesmo, mas o Kindroid recusa a retirada, ou não responde | A pergunta sai mesmo assim, no máximo 8 segundos mais tarde. A retirada é tentada de novo às 23:30 |
| 35 | A hora do servidor está 3 dias adiantada às 22:00 e volta ao normal às 22:15 | O aviso é contado de novo às 22:15, com o fim certo |
| 29 | Um arquivo dos botões está estragado | Nenhum aviso é contado nem retirado até ele ser salvo de novo |

## Erros do módulo que pede

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 30 | Texto vazio, com mais de 1.000 letras, prazo de 0 ou de 169 horas, ou uma key que não existe | Só esse aviso é recusado. O outro é contado. O que já estava com o Kin nessa key fica até acabar. O log diz qual key foi, sem o texto |
| 31 | O módulo quebra, ou responde num formato errado, das 23:00 às 23:45, e volta à meia-noite | O envio não muda. O aviso fica com o Kin o tempo todo, e nada é contado de novo. O log diz que o módulo falhou. Um Stop às 23:20 retira o aviso às 23:30 |

## Sempre

- O que ainda está com algum Kin está anotado em `scene.json`, com um fim que não é cedo demais.
- Um aviso nunca impede nem muda um envio. Só uma retirada pode atrasar a pergunta, no máximo 8 segundos. Se o Kin já demoraria mais de 1 minuto para responder, esses segundos podem faltar, e o envio conta como lento.
- O texto de um aviso nunca aparece no log nem no fim do envio.
