# Os cenários do sono

O que o app tem que fazer quando o Kin dorme, escrito a partir do contrato em [sleep.md](../modules/sleep.md), sem olhar o código. Os testes seguem este guia. Se um teste e o guia discordarem, um dos dois está errado: não se muda o guia para o teste passar.

**Ponto de partida, quando nada mais é dito:** Play às 22:02, régua em 1 hora, Kin A escolhido, tudo funcionando, fuso conhecido. Os envios saem aos 15 minutos de cada hora. O Kin diz que está acordado até as 22:15, diz que dorme às 23:15, dá 07:30 como hora de acordar e diz que acordou às 07:30. Não se lembra de nenhum sonho: o que o app faz com um está nos [cenários do sonho](cenarios-sonho.md). "Às 23:15" quer dizer: no início desse quarto de hora. "Descanso" é a pausa da noite, sem perguntas.

## Uma noite normal

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 1 | Diz que dorme às 23:15 | Depois da resposta, o app pergunta a hora de acordar, e não a roupa. O próximo envio é às 00:15 |
| 2 | Confirma às 00:15 | Pergunta a roupa, uma vez. Descansa até as 07:30 |
| 3 | A noite segue | Nenhuma pergunta entre 00:15 e 07:30. Nenhum envio conta como perdido |
| 4 | Às 07:30 diz que acordou | O sono foi das 23:15 às 07:30. Pergunta o sonho, e a roupa só no envio seguinte, às 08:30 |
| 5 | Início das 07:45 | O Kin recebe "Your last sleep was from about 23:15 to about 07:30." |
| 6 | O dia segue | O aviso não é contado de novo. É retirado às 19:30 |
| 7 | A pergunta das 00:15 | Traz "Your saved sleep: asleep since 23:15, waking up at 07:30." A das 23:15 e a das 08:30 não trazem |
| 8 | Régua em 15 minutos | Confirma às 23:30 e já descansa |
| 9 | Hora de acordar às 07:20 | Descansa até as 07:30. O sono foi até as 07:20 |

## Acordar fora da hora

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 10 | Às 00:15 diz que não dorme | Acordado. O sono foi das 23:15 às 00:15. Sem descanso, e a roupa é perguntada como sempre |
| 11 | O mesmo, e à 01:15 dorme de novo | É o mesmo sono, desde as 23:15, com a hora 07:30. O aviso, contado às 00:30, é retirado à 01:30. Descansa a partir das 02:15 |
| 12 | O mesmo, mas só dorme de novo às 02:15 | Passaram 120 minutos: é outro sono, desde as 02:15. O app pergunta a hora de novo |
| 13 | Às 07:30 ainda dorme | O app pergunta a hora de novo. Ele diz 09:00. Às 08:30 confirma, e o app descansa até as 09:00 |
| 14 | Ainda dorme sempre, e dá sempre uma hora que já passou | No máximo 3 perguntas de hora nesse sono. No "sim" seguinte, a roupa, uma vez. Depois só a pergunta do lugar, no ritmo |
| 15 | Cochilo: dorme às 14:15, diz 15:00, acorda às 15:15 | Uma pergunta de hora. O sono foi das 14:15 às 15:00 |

## Respostas que não ajudam

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 16 | A hora vem como "unknown", "7", "in the morning", "07:00-07:30", "7 or 07:30" ou "25:00" | Não é usada. Sem descanso. No próximo "sim" o app pergunta de novo, até 3 vezes |
| 17 | A hora vem como "7:30", "07:30", "07:30 AM", "7:30 a.m.", "07:30.", "07:30:00", "07h30" ou "[07:30]" | Vale 07:30. "7 AM" vale 07:00 |
| 18 | A hora fica a 12 horas ou mais | Não é usada |
| 19 | Às 00:15 o campo falta, ou diz "unknown" | Continua dormindo, não confirmado. Nada segue o envio, e não há descanso. Às 01:15 um "sim" inicia o descanso |
| 20 | Um só "sim" por engano às 15:15, e "não" às 16:15 | Uma pergunta de hora, nenhum descanso. O sono foi das 15:15 às 16:15, e é contado |
| 21 | O Kin nunca diz que dorme | Os envios, as perguntas da roupa e os avisos são os de antes deste módulo. Só o texto da pergunta do lugar mudou |
| 22 | Diz "sim", mas o lugar é outro e a ação é "cooking" | Vale o "sim". O app não julga pelas palavras |

## Você mexendo

Todos partem do descanso iniciado às 00:15.

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 23 | Um toque no Play às 03:05 | Envio às 03:15 |
| 24 | O mesmo, e ele ainda dorme | Descansa de novo até as 07:30, já nesse envio. A roupa não é perguntada de novo |
| 25 | Pause às 03:05 e Play às 03:20 | O descanso continua até as 07:30 |
| 26 | Pause às 03:05 e Play às 09:05 | Envio às 09:15. O sono foi até as 07:30 |
| 27 | A régua muda às 03:05 | O descanso continua até as 07:30 |
| 28 | Stop às 03:05 e Play às 03:20 | Envio às 03:30, com o sono salvo na pergunta |
| 29 | Troca para o Kin B às 03:05 | O B é perguntado às 03:15, sem o sono do A |
| 30 | Volta ao Kin A às 04:05 | O A é perguntado às 04:15, com o seu sono salvo |
| 31 | Stop às 03:05 e Play dois dias depois | O sono velho não vale: não vai na pergunta, não aparece na tela e não é contado |
| 32 | Stop durante a pergunta das 00:15 | A resposta é jogada fora. Sem descanso |
| 33 | Stop ou troca de Kin durante a pergunta da hora | A hora não é salva |
| 34 | Stop às 10:05, com o aviso no Kin | Retirado às 10:15 |

## Quando algo falha

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 35 | A pergunta da hora não chega | O envio valeu. No próximo "sim" o app pergunta de novo, e essa não conta nas 3 |
| 36 | A pergunta da roupa das 00:15 não chega | Não é repetida nessa noite. O descanso continua |
| 37 | O envio das 07:30 falha | Tenta às 07:45 e às 08:15, como qualquer envio |
| 38 | O Kindroid não inicia o app das 07:00 às 09:00 | Envia no primeiro início. Conta como perdido só o que passou depois das 07:30 |
| 39 | `sleep.json` não pode ser lido às 00:15, nem depois | O envio sai sem o sono salvo. Nada é salvo nele, não há descanso, e nada segue um "sim" |
| 40 | `sleep.json` demora | O início espera no máximo 2 segundos a mais |
| 41 | `sleep.json` estragado | Copiado para `sleep.damaged.json`, e começa de novo na resposta seguinte |
| 42 | O app é interrompido entre salvar o registro e salvar o sono às 00:15 | O descanso vale. Às 07:30 tudo segue |
| 43 | O app é interrompido entre salvar o registro e salvar o sono às 23:15 | O próximo "sim" conta como o primeiro |
| 44 | `state.json` estragado no descanso | O registro recomeça, e o app envia no próximo início |
| 45 | A trava de segurança está ligada, e a tentativa dá certo com um "sim" | A trava solta. Vale a regra de sempre para o descanso |

## Relógio e fuso

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 46 | O fuso não é conhecido | O app não pergunta a hora, não descansa e não põe o sono salvo na pergunta. Nada é contado ao Kin |
| 47 | A noite tem uma mudança de horário | Acorda às 07:30 do relógio da parede, com 1 hora a mais ou a menos de sono |
| 48 | A hora do servidor pula 3 dias adiante e volta | O descanso não segura o app por mais de 12 horas e 30 minutos. O sono anotado com aquela hora não vale |

## Na tela

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 49 | Aberta às 03:00 | "Asleep", com 07:30, e a contagem até lá. O semáforo não muda. O cartão mostra desde quando e até quando |
| 50 | Um toque no Play | Salvo no toque. A tela mostra o envio do próximo quarto de hora |
| 51 | Aberta às 08:00 | "Awake", das 23:15 às 07:30. "No dream remembered.", porque não se lembra de nenhum sonho |
| 52 | Resposta sem o campo | O cartão diz que a última resposta não disse se ele dorme |
| 53 | Aberta com outro Kin | O cartão é do Kin escolhido |

## O que o teste às cegas achou

Do 54 ao 58 e do 63 ao 84 são do app, do 59 ao 62 são da tela.

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 54 | Régua em 30 minutos. Cochilo das 14:15 às 15:20, e a hora vem como "3:20" | Não é usada. Às 14:45 o app pergunta de novo, ele diz "15:20", e às 15:15 o app descansa até as 15:30. O sono foi das 14:15 às 15:20 |
| 55 | A resposta traz `"same_place":"No."` com outro lugar, e `"asleep":"No."` | Vale o lugar novo, e o Kin está acordado |
| 56 | A resposta traz `"asleep":"[yes]"` e `"place":"[my bedroom]"` | Dorme, e o lugar é "my bedroom", sem os colchetes |
| 57 | Régua em 30 minutos. Pause às 23:50 e Play às 13:40. Às 13:45 está acordado, e às 14:45 cochila | O sono da noite foi das 23:15 às 07:30. O cochilo é outro sono, desde as 14:45 |
| 58 | Às 00:15 o fuso não é conhecido: o Kindroid não informa e `state.json` se perdeu. A hora 07:30 já está salva | Não descansa: envia de novo à 01:15. Se o fuso voltar e ele disser "sim", aí descansa |
| 59 | Pause às 23:50, tela aberta às 10:00 | O cartão diz "Since about 23:15. Was to wake up at 07:30." |
| 60 | A pergunta da roupa das 00:15 falha, tela aberta às 03:00 | O cartão da roupa diz "The app asks again when Isa is awake." |
| 61 | Régua em 15 minutos, tela aberta às 23:40, no descanso | "The app asks again at 07:30.", sem o dia |
| 62 | Régua em 15 minutos. Pelo teclado, muda para 30, o Kindroid demora 11 segundos, e a tela diz que não salvou. Seta para a esquerda, com a régua já no 15 | O 15 é salvo, ou a tela avisa que não foi |
| 63 | O Kin sempre explica: `"asleep":"yes, sleeping"`, `"yes (deeply)"` e, de manhã, `"no, just resting"` | A noite é igual à normal: descansa, e depois recebe o aviso |
| 64 | `"same_place":"no, I moved"` com `"place":"garden"` | Vale o lugar novo |
| 65 | `"asleep":"yes, no longer awake"`, `"yes, no, unknown"`, `"yes sleeping"` ou `"no-one"` | Sem resposta clara: continua como estava, não confirmado |
| 66 | A hora vem como "about 07:30", "tomorrow 07:30", "07:30 (alarm)", "Wednesday, 07:30" ou "07:30 (7:30 AM)" | Vale 07:30, e o app descansa como sempre |
| 67 | Camisa, jeans e tênis salvos. A resposta diz "no", com `"upper":"same"`, `"lower":"black skirt"`, `"shoes":"Same."` e `"accessories":"none"` | Fica a camisa, a saia preta e o tênis. A palavra "same" não é salva nem volta na pergunta |
| 68 | A resposta diz `"same_place":"no"` com `"place":"same"`. Outra vez, isso vem sem nenhum lugar salvo | O lugar salvo continua, a contar de agora. Sem lugar salvo, o lugar não é conhecido |
| 69 | A resposta usa `same\_place` e `same\_outfit`, com a barra. Ou `Place`, `ASLEEP` e `Wake_At` | Tudo é lido como sempre |
| 70 | A resposta traz `"place":"[my bedroom]."`, e a hora `"[07:30]."` | "my bedroom" e 07:30 |
| 71 | Camisa, jeans e tênis salvos. A resposta diz "yes, but I took off my shoes", com a camisa e o jeans copiados e `"shoes":"none"` | A roupa salva fica, com os tênis, não confirmada. O próximo envio pergunta de novo |
| 72 | Cozinha salva. `"same_place":"yes, just moved to the garden"` com `"place":"garden"` e uma ação nova | A cozinha fica, não confirmada, e a ação nova vale |
| 73 | `"same_place":"yes, still here"` com o lugar copiado, com `"same"` ou sem lugar. O mesmo na roupa, e uma parte que ainda não era conhecida vem escrita | Confirmado. A parte que faltava é preenchida |
| 74 | `"same_place":"yes"`, sem explicação, com outro lugar escrito | Vale o "yes": o lugar salvo, confirmado |
| 75 | `"asleep":"yes, false"` ou `"true, no"` | Sem resposta clara |
| 76 | O Kin sempre põe aspas dentro do texto: `"action":"reading "Dune" on the sofa"`. Na roupa, `"upper":"white "NASA" shirt"` | Tudo é lido, com as aspas no texto. A noite é igual à normal |
| 77 | Sempre com aspas simples: `{'place':'Isa's room','asleep':'yes'}` e `{'wake_at':'07:30'}` | O lugar é "Isa's room". A noite é igual à normal |
| 78 | Sempre com os nomes sem aspas: `{place: "sofa", asleep: true}` | A noite é igual à normal |
| 79 | Sempre sem a primeira chave, sem a última ou sem as duas | A noite é igual à normal |
| 80 | Sempre dentro de outra: `{"answer":{"place":"sofa","asleep":"yes"}}` | A noite é igual à normal |
| 81 | A resposta é cortada: `{"same_place":"no","place":"the gar`, ou logo depois de `"place":"garden"`, sem o resto | Nada é lido, e o lugar salvo fica, não confirmado |
| 82 | Um JSON certo, e depois outro sem a última chave, com um lugar diferente | O lugar não é claro. Nenhum dos dois é escolhido |
| 83 | Uma resposta mal escrita que diz o mesmo campo duas vezes, ou com algo entre os campos que não se encaixa | Nada é lido |
| 84 | O modelo repetido sem preencher, e depois uma resposta com aspas simples | A resposta é lida |

## Sempre

- O sono nunca faz um envio falhar e nunca atrasa um mais de 2 segundos, fora os 8 segundos que uma retirada de aviso já pode levar.
- O app só descansa depois de dois "sim" sem um "não" salvo entre eles, e só até uma hora que o Kin deu.
- Nunca mais de uma pergunta depois do envio.
- O Kin nunca é avisado de que está dormindo.
- Horas, nomes e textos do sono nunca aparecem no log nem no fim do envio.
