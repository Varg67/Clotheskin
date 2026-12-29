# Os cenários do sonho

O que o app tem que fazer com o sonho do Kin, escrito a partir do contrato em [dream.md](../modules/dream.md), sem olhar o código. Os testes seguem este guia. Se um teste e o guia discordarem, um dos dois está errado: não se muda o guia para o teste passar.

**Ponto de partida, quando nada mais é dito:** o mesmo dos [cenários do sono](cenarios-sono.md). Play às 22:02, régua em 1 hora. O Kin dorme às 23:15, dá 07:30 como hora de acordar e diz que acordou às 07:30. À pergunta do sonho ele responde "yes" e "I was walking on a beach". "Às 07:30" quer dizer: no início desse quarto de hora.

## Uma noite normal

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 1 | Às 07:30 diz que acordou | Depois da resposta, o app pergunta o sonho, e não a roupa. A pergunta diz "You slept from about 23:15 to about 07:30." |
| 2 | Envio das 08:30 | Pergunta a roupa, como sempre. O sonho não é perguntado de novo |
| 3 | Início das 07:45 | O app conta os dois avisos: o do sono, e "Earlier, while you slept, you dreamed this: I was walking on a beach." |
| 4 | O dia segue | Nenhum dos dois é contado de novo. Os dois são retirados às 19:30 |
| 5 | Dorme de novo às 23:30 | Nada do sonho anterior vai em nenhuma pergunta. De manhã o app pergunta o sonho do sono novo |
| 6 | Dorme de novo às 14:30, com os avisos ainda no Kin | Os dois são retirados às 14:45 |

## Um cochilo depois da noite

Todos continuam o cenário 6: o Kin conta o sonho às 07:30 e dorme de novo às 14:30.

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 46 | Às 15:30 diz que acordou | O cochilo tem 1 hora: a roupa. Às 15:45 o app conta os dois avisos: o do sono, com as horas do cochilo, e o do sonho da noite, com a mesma frase. O do sonho é retirado às 19:30, e o do sono às 03:30 |
| 47 | Acorda às 15:30 e cochila de novo das 17:30 às 18:30 | Às 18:45 o sonho da noite é contado outra vez. Sai às 19:30 |
| 48 | Diz 17:30 como hora de acordar, e acorda às 17:30 | São 3 horas: o app pergunta o sonho deste sono. O da noite não volta, também se o Kin agora diz "no" ou nunca responde |
| 49 | O mesmo cochilo do 46, mas às 07:30 o Kin tinha dito "no" | Nenhum aviso de sonho |

## Quando não se pergunta

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 7 | Sem noite antes, com Play às 13:02: cochilo das 14:15 às 15:15 | Só a roupa. Nenhum aviso de sonho |
| 8 | Sem noite antes, régua em 15 minutos. Dorme às 14:00, diz 17:00 e acorda às 17:00 | São 3 horas exatas: o app pergunta o sonho |
| 9 | O mesmo, mas diz 16:45 e acorda às 16:45 | São 2 horas e 45 minutos: só a roupa |
| 10 | Às 00:15 diz que não dorme, à 01:15 dorme de novo, e acorda às 07:30 | Às 00:15 o sono tem 1 hora: a roupa. Às 07:30 é o mesmo sono, desde as 23:15, e o app pergunta o sonho |
| 11 | Um toque no Play às 03:05. Às 03:15 diz que não dorme e conta o sonho, às 04:15 dorme de novo e acorda às 07:30 | O sonho é perguntado só às 03:15. O aviso dele é contado às 03:30, sai às 04:30 e volta às 07:45, com o do sono |
| 12 | Pause às 23:50 e Play às 09:50. Às 10:00 diz que acordou | O sono foi até as 07:30, há 2 horas e 30 minutos: o app pergunta o sonho |
| 13 | O mesmo, com Play às 10:50 e envio às 11:00 | Passaram 3 horas e 30 minutos: só a roupa |
| 14 | O Kin nunca diz que dorme | Tudo é como antes deste módulo |
| 15 | Às 07:30 o campo do sono falta, ou diz "unknown" | O sonho não é perguntado. Às 08:30 diz que acordou, e aí é |

## O que o Kin responde

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 16 | "no" e "none" | Nenhum aviso de sonho. O do sono é contado como sempre |
| 17 | "no" com um texto ao lado | Vale o "no" |
| 18 | "yes" com "none", "None." ou sem o sonho | Não é conhecido. Nenhum aviso de sonho |
| 19 | O sonho, sem o campo `dreamed`, também quando o texto diz "I dreamed of a beach" | Vale o sonho |
| 20 | "unknown", "maybe" ou "yes, no", com um texto ao lado | Não é conhecido. Nenhum aviso de sonho |
| 21 | "yes, a strange one" com o sonho | Vale o sonho |
| 22 | Uma resposta vazia, ou o sonho contado sem JSON, e às 08:30 o sonho no JSON | A primeira não conta. O app pergunta de novo às 08:30, salva o sonho, e a roupa espera até as 09:30 |
| 23 | O sonho vem com aspas dentro, ou o JSON vem mal escrito de um dos jeitos que o app lê | O sonho é lido inteiro. No aviso, as aspas duplas viram simples |
| 24 | O sonho vem sem ponto final | O aviso e a tela põem um. Com "!" ou "?" no fim, não |
| 25 | O sonho tem 400 letras | Ficam no máximo 300, até o fim de uma palavra, com "…" logo depois dela e sem ponto final |
| 50 | Todas as respostas vêm sem JSON | Pergunta às 07:30, 08:30 e 09:30, e a roupa às 10:30. Nenhum aviso de sonho |
| 51 | "no" com o nome do campo estragado, `"dream-ed":"no"` ou `",dreamed":"no"`, e um texto em `dream` | Não é conhecido. Nenhum aviso de sonho. Se o estrago quebra o JSON inteiro, como em `{,dreamed":"no"`, a resposta não conta, e o app pergunta de novo |

## Quando algo falha, e você mexendo

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 26 | A pergunta do sonho das 07:30 não chega | O envio valeu. Às 08:30 o app pergunta o sonho, e a roupa espera até as 09:30 |
| 27 | A pergunta do sonho nunca chega | Tenta às 07:30, 08:30 e 09:30. Às 10:30 pergunta a roupa. Com a régua em 15 minutos: 07:30, 07:45 e 08:00, e a roupa às 08:15 |
| 28 | Stop durante a pergunta do sonho | A resposta é jogada fora. Com Play às 08:05, o app pergunta o sonho às 08:15 |
| 29 | Troca para o Kin B durante a pergunta | O sonho não é salvo em nenhum dos dois. Ninguém recebe aviso de sonho |
| 30 | Stop às 10:05, com os avisos no Kin | Os dois são retirados às 10:15 |
| 31 | Troca para o Kin B às 10:05 | Os dois são retirados do A às 10:15. O B não recebe nada do A |
| 32 | `sleep.json` não pode ser lido às 07:30, nem depois | O envio valeu. Pergunta a roupa. Às 08:30 diz que acordou, e o app pergunta o sonho |
| 33 | `sleep.json` não pode ser salvo depois da resposta sobre o sonho | O sonho se perde, e o app pergunta de novo às 08:30. São 3 perguntas no máximo, contando esta |
| 34 | O app é interrompido durante a pergunta do sonho | Pergunta de novo às 08:30 |
| 35 | Contar o aviso do sono falha às 07:45 | O do sonho é contado mesmo assim, e o contrário também |
| 36 | O fuso nunca é conhecido. O Kin acorda às 07:30, e o envio das 08:15 fica sabendo | O sonho é perguntado, sem as horas. O aviso do sonho é contado, o do sono não |
| 37 | A primeira resposta demora 70 segundos | Não sobra tempo. O sonho é perguntado no envio seguinte |

## Na tela

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 38 | Aberta às 08:00 | "Slept from about 23:15 to about 07:30." Embaixo, em linha própria: "Dream", e "I was walking on a beach." |
| 39 | Respondeu "no" | "No dream remembered." no lugar do sonho |
| 40 | Respondeu "unknown" | "The dream is not known." |
| 41 | A pergunta das 07:30 não chegou, ou a resposta não dá para ler, tela às 08:00 | "Isa has not told a dream yet." |
| 42 | O mesmo, com o app em Pause desde as 07:50, tela às 11:00. Ou sem Pause, depois da terceira pergunta sem resposta | A frase do sonho sumiu |
| 43 | Depois do cochilo do cenário 7 | O cartão não fala de sonho |
| 44 | Dorme de novo às 23:30, tela às 23:40 | "Asleep", sem o sonho |
| 45 | O sonho traz `<b>` ou uma frase muito longa | Aparece como texto, e cabe no celular |
| 52 | O cochilo do cenário 46, tela às 15:50 | "Slept from about 14:30 to about 15:30.", o sonho da noite em "Dream" e, em letra pequena, "From the sleep that ended at about 07:30." |
| 53 | O mesmo, tela às 19:35 | O sonho e a linha pequena sumiram |

E duas que não são do sonho, corrigidas junto com ele:

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 54 | Um cartão diz que o app pergunta de novo, e o app vai para Stop ou Pause | A promessa some dos três cartões. Com Play, volta |
| 55 | Troca do Kin Isa para o Kin B às 08:00 | "Last send" e a lista dizem "Isa · Reply in 4 s". Depois do primeiro envio ao B, "Last send" não traz nome, e a lista ainda diz Isa nos envios dela |

## Sempre

- Um sono guarda no máximo uma resposta sobre o sonho, o app pergunta no máximo 3 vezes, e o sonho nunca é perguntado enquanto o Kin dorme.
- Nunca mais de uma pergunta depois do envio.
- O sonho nunca muda o resultado de um envio, o ritmo, o descanso nem o semáforo.
- Um sonho nunca aparece com outro Kin. Com outro sono, só depois de um cochilo de menos de 3 horas, por até 12 horas depois da noite dele, e a tela diz de qual sono ele é.
- O texto do sonho nunca aparece no log nem no fim do envio.
