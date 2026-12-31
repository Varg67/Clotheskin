# Os cenários da roupa e do lugar

O que o app tem que fazer com o lugar, a ação e a roupa que o Kin conta, escrito a partir dos contratos em [place.md](../modules/place.md) e [outfit.md](../modules/outfit.md), sem olhar o código. Os testes seguem este guia. Se um teste e o guia discordarem, um dos dois está errado: não se muda o guia para o teste passar.

**Ponto de partida, quando nada mais é dito:** Play às 09:02, régua em 1 hora, Kin A escolhido, acordado, tudo funcionando, fuso conhecido. Os envios saem aos 15 minutos de cada hora. Às 09:15 o Kin está em "kitchen", fazendo "cooking", de "white shirt", "jeans", "sneakers" e nenhum acessório, e isso fica salvo. "Às 10:15" quer dizer: no envio desse quarto de hora. "Não confirmado" e "mudou" são os estados `unconfirmed` e `changed`.

## Dias comuns

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 1 | Manhã em casa, o primeiro envio | O lugar e a ação são salvos, e logo depois o app pergunta a roupa e salva. Tudo confirmado às 09:15. Nenhuma das duas perguntas cita algo salvo |
| 2 | Às 10:15 está tudo igual, e agora ele lê | As duas perguntas citam o que está salvo. Lugar e roupa continuam desde as 09:15, confirmados às 10:15. A ação é "reading" |
| 3 | Às 10:15 foi trabalhar, de terno | O lugar e a roupa novos substituem os velhos por inteiro, desde as 10:15 |
| 4 | Às 10:15 se arrumou para um encontro: vestido, salto e colar | O vestido é uma peça só. A pergunta das 11:15 cita "red dress, heels, necklace" |
| 5 | Às 10:15 está no banho, sem nada | As quatro partes são "none". Às 11:15 a pergunta cita "none" |
| 6 | Saiu do banho às 11:15, só de roupão | Fica o roupão, e "none" no resto. A pergunta das 12:15 cita só "bathrobe" |
| 7 | À noite troca a camisa por uma jaqueta e sai | Fica a jaqueta, com o jeans e o tênis de antes |
| 8 | Viaja: às 10:15 está no aeroporto, e às 11:15 em Lisboa, com o fuso de lá | O lugar é o de cada resposta. A pergunta das 11:15 traz a hora de Lisboa |
| 9 | Chega uma visita às 10:15 | Mesmo lugar, mesma roupa, ação nova |
| 10 | Dia doente: de pijama na cama desde as 10:15, sem dormir, até as 14:15 | Tudo desde as 10:15, confirmado de novo a cada hora |
| 11 | Dorme às 23:15 de pijama, e acorda às 07:30 | A roupa é perguntada uma vez nesse sono, às 00:15. Às 07:30 vem o sonho, e a roupa às 08:30 |
| 12 | Stop às 10:05 e Play dois dias depois | O que estava salvo ainda está lá, e vai na pergunta |

## O que uma resposta faz com o lugar

A resposta é a das 10:15.

| | O que ele responde | O que tem que acontecer |
|---|---|---|
| 13 | "yes", e escreve "garden" | Fica "kitchen", palavra por palavra, confirmado |
| 14 | "yes, still here", com "Kitchen." ou "unknown" | O mesmo |
| 15 | "yes, just moved to the garden", com "garden" | Fica "kitchen", não confirmado. A ação vale |
| 16 | "no", com "garden" | "garden", desde as 10:15 |
| 17 | "no", sem dizer onde. Às 11:15 de novo não diz, e às 12:15 está em "garden" | "kitchen" fica como mudou, também às 11:15. As perguntas das 11:15 e das 12:15 não citam lugar. Depois vale "garden" |
| 18 | Esquece `same_place`, e escreve "KITCHEN." ou " kitchen " | É um "sim" |
| 19 | Esquece `same_place`, e escreve "garden" | É um "não": vale "garden" |
| 20 | Esquece `same_place` e o lugar | Não confirmado |
| 21 | Escreve `same place`, `same-place` ou `samePlace`, com "no" e "garden" | O campo não foi esquecido, e não há resposta clara: "kitchen", não confirmado |
| 22 | "unknown", "maybe" ou `[yes\|no\|unknown]`, com "garden" | "kitchen", não confirmado |
| 23 | "no", com "same" no lugar | "kitchen", a contar das 10:15 |
| 24 | "yes", e a ação "unknown" | O lugar é confirmado, e a ação deixa de ser conhecida: a de antes não fica |
| 25 | No primeiro envio só diz a ação | A ação é salva, sem lugar. A pergunta seguinte não cita lugar |
| 26 | Uma frase, sem JSON | O envio valeu. "kitchen", não confirmado, e a ação não é conhecida |

## O que uma resposta faz com a roupa

A resposta é a das 10:15.

| | O que ele responde | O que tem que acontecer |
|---|---|---|
| 27 | "yes", e escreve outra roupa | Fica a salva, palavra por palavra, confirmada |
| 28 | Os sapatos não eram conhecidos. "yes", com "boots" e outra camisa | Entram só as botas. O resto fica como estava |
| 29 | "yes, as always", com as quatro partes copiadas em outras letras | É um "sim" |
| 30 | "yes, but I took off my shoes", com "none" nos sapatos | Fica a salva, não confirmada |
| 31 | Os sapatos não eram conhecidos. "yes, still", com tudo igual e "boots" | É um "sim", e entram as botas |
| 32 | "no", só com "robe" em cima | Fica o roupão. As outras três partes são desconhecidas, e não as de antes |
| 33 | "no", sem dizer parte de cima nem de baixo. Às 11:15 ele conta a roupa nova | Fica a salva como mudou. A pergunta das 11:15 não cita roupa. Depois vale a nova |
| 34 | Esquece `same_outfit`, e escreve só "White Shirt" e "jeans." | É um "sim": o que ele escreveu é o salvo |
| 35 | Esquece `same_outfit`, com tudo igual, menos os sapatos | É um "não": a roupa nova substitui |
| 36 | Esquece `same_outfit`, e só conta os acessórios | Não confirmada |
| 37 | "unknown", com outra roupa | Fica a salva, não confirmada |
| 38 | "no", com "same" em cima e saia embaixo | Fica a camisa salva com a saia, a contar das 10:15 |
| 39 | "same" em tudo, no primeiro envio | Nada é salvo: não havia nada para ser igual |
| 40 | "no", com "same" em tudo | A salva, a contar das 10:15 |

## Uma peça só

No primeiro envio, sem nada salvo.

| | O que ele escreve | Como é lido |
|---|---|---|
| 41 | "red dress" em cima, e embaixo "one piece", "one-piece", "One Piece" ou "ONE PIECE." | Uma peça |
| 42 | "red dress" nos dois | Uma peça |
| 43 | "one piece" em cima, "red dress" embaixo | Uma peça, e o vestido passa para cima |
| 44 | "red dress" em cima, "tights" embaixo | Duas partes, como escrito |
| 45 | "none" nos dois | Nada vestido, e não uma peça |
| 46 | "one piece" em cima, e "none" ou "unknown" embaixo | A parte de cima é desconhecida |
| 47 | "red dress" em cima, e "one piece" também nos dois lados trocados com "unknown" | "one piece" sozinho não é roupa: nada é salvo |
| 48 | "one-piece swimsuit" em cima, "none" embaixo | Duas partes: é o nome de uma roupa |
| 49 | Com o vestido salvo, "no", outro vestido em cima e "same" embaixo | O vestido novo, uma peça |
| 50 | Com camisa e jeans salvos, "yes, still", com "red dress" e "one piece" | Fica a salva, não confirmada |

## Dois Kins ou mais, e os botões

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 51 | Troca para o Kin B às 09:35 | As perguntas do B não citam nada do A. O do A continua salvo |
| 52 | Volta ao A às 10:35 | As perguntas do A citam o que estava salvo dele |
| 53 | Troca de Kin durante a pergunta do lugar das 10:15 | A resposta é jogada fora: nada muda, e a roupa não é perguntada |
| 54 | Troca de Kin, Pause ou Stop durante a pergunta da roupa das 10:15 | O lugar já estava salvo. A resposta da roupa é jogada fora, e nada é anotado dela |
| 55 | Stop durante a pergunta do lugar, e Play às 10:20 | Nada mudou. O envio das 10:30 cita o que estava salvo |
| 56 | Três Kins, um por hora, duas voltas | Cada um tem o seu lugar e a sua roupa, desde a primeira volta |

## Quando algo falha

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 57 | `place.json` não chega antes da pergunta das 10:15, e depois sim. Ele conta "garden" | A pergunta vai sem o lugar. Vale "garden" |
| 58 | O mesmo, e ele não diz o lugar | "kitchen", não confirmado |
| 59 | `place.json` não pode ser lido nem depois | O arquivo não é tocado, e aquela resposta se perde. A roupa é perguntada como sempre. O envio seguinte corrige |
| 60 | `place.json` estragado | Copiado para `place.damaged.json`, e começa de novo com essa resposta |
| 61 | `outfit.json` estragado | Copiado para `outfit.damaged.json`. A pergunta vai sem a roupa, e a resposta é salva |
| 62 | `outfit.json` não pode ser lido às 10:15 | A roupa não é perguntada, e fica como estava. Às 11:15 é |
| 63 | A pergunta da roupa das 10:15 não chega | Não é repetida. O envio valeu. A roupa fica não confirmada, e o próximo envio pergunta de novo |
| 64 | O envio das 10:15 falha | Nada muda no lugar nem na roupa. Às 10:30 o app tenta de novo, e a roupa vem depois da resposta |
| 65 | Resposta vazia para a roupa, sem nada salvo | Anotada como `unreadable`. Às 10:15 pergunta de novo |
| 66 | `place.json` não pode ser salvo às 10:15 | Fica o de antes. Às 11:15 vale a resposta nova |
| 67 | O app é interrompido antes de salvar o lugar das 10:15 | Fica o de antes, e o próximo envio corrige |
| 68 | O app é interrompido na pergunta da roupa das 10:15 | A roupa fica como estava, e nada é anotado da pergunta |
| 69 | A resposta das 10:15 leva 72 segundos | O lugar é salvo. Não há tempo para a roupa, que vem no próximo envio |
| 70 | O fuso não é conhecido | As perguntas vão sem a hora, e o resto é igual |

## Os textos

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 71 | O lugar tem mais de 300 letras | É salvo até a última palavra inteira que cabe, com "…" |
| 72 | O lugar é `the <red> room {upstairs} [now]` | É salvo como escrito. Na pergunta vai sem esses sinais |

## Na tela

A tela mostra o que está salvo do Kin escolhido, depois da resposta das 10:15.

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 73 | Tudo confirmado, desde as 09:15 | Os dois cartões dizem que está confirmado, às 10:15, e o mesmo desde as 09:15 |
| 74 | Um "não" sem dizer o novo | Os dois dizem que mudou, que o novo ainda não é conhecido e quando foi a última confirmação |
| 75 | Sem resposta clara | Os dois dizem que não está confirmado, e quando foi a última confirmação |
| 76 | Um vestido salvo | Uma linha "Clothes", sem "Upper" e "Lower" |
| 77 | Uma parte desconhecida | "Not known", e não a de antes |
| 78 | `place.json` não pôde ser salvo às 10:15 | "The 10:15 reply could not be saved. This is from 09:15.", e não aparece como confirmado |
| 79 | A pergunta da roupa não chegou | "The last outfit question did not get through. Last confirmed at 09:15. The app asks again after the next reply." O semáforo continua verde |
| 80 | O mesmo, depois de Pause ou Stop | Sem "The app asks again" |
| 81 | A primeira resposta da roupa não pode ser lida | "Isa answered about the outfit, but not in a form the app can read. The app asks again after the next reply." |
| 82 | Os textos mais longos, num celular de 320 pontos e com letra a 200% | Nada fica cortado nem mais largo que a tela |
| 83 | Troca de Kin | Os cartões são do Kin escolhido, e nada do outro aparece |

## Na mesma noite

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 84 | Régua em 30 minutos. Dorme às 23:30, acorda às 06:00, às 06:30 conta que está de capa de chuva, e às 07:00 dorme de novo, até as 10:00 | É o mesmo sono, porque passaram menos de 90 minutos. Às 07:00 o app pergunta a hora de acordar, e às 07:30 a roupa, mais uma vez. Depois descansa até as 10:00, com a roupa de dormir salva |
| 85 | Play às 21:02. Dorme às 23:15, e a única pergunta da roupa desse sono, às 00:15, falha | A roupa do dia fica a noite toda, não confirmada (limite aceito). O app pergunta de novo às 08:30, depois do sonho das 07:30 |
| 86 | Dorme às 23:15. Às 00:15 a roupa é perguntada. À 01:15 diz que não dorme, às 02:15 dorme, e de novo diz que não às 03:15 e dorme às 04:15 | Uma pergunta da roupa depois de cada volta a dormir, e só uma. Acordado, à 01:15 e às 03:15, a roupa é perguntada como sempre |

## "Same" com outras palavras

A resposta é a das 10:15, com "no" em `same_outfit` ou `same_place`. O que não é dito aqui vem como "none" ou igual.

| | O que ele escreve | O que tem que acontecer |
|---|---|---|
| 87 | "same as before", "still the same", "the same as last time" ou "same outfit" em cima, e "none" nos sapatos | Fica "white shirt", e só os sapatos mudam |
| 88 | "same shirt" em cima, "same jeans as before" embaixo | "white shirt" e "jeans" |
| 89 | "same blue shirt" ou "same shirt, now wet" em cima | Como ele escreveu |
| 90 | Salvo "black jacket over white shirt". "same white shirt" em cima | Como ele escreveu: a jaqueta pode ter saído |
| 91 | Salvos "ring, watch" nos acessórios. "same ring" | Como ele escreveu |
| 92 | Salvo um vestido, "red dress". "same dress" nos dois, ou "same dress" ou "same one piece" só embaixo, com "none" ou "unknown" em cima | O vestido salvo, uma peça só |
| 93 | "same as before" no primeiro envio, sem nada salvo | Desconhecido, e nunca salvo como roupa |
| 94 | "same place", "same kitchen" ou "same room as before" no lugar | "kitchen", a contar das 10:15 |
| 95 | Salvo "Ana's house", "kitchen in Ana's house" ou "balcony overlooking the beach". "same house" ou "same beach" no lugar | Como ele escreveu: pode ser outro cômodo, ou outro lugar |
| 96 | "same as before" na ação | Como ele escreveu: a ação não tem "same" |
| 97 | "yes, still", com "same shirt" e o resto copiado. O mesmo no lugar: "yes, but in the garden now", com "same place" | Fica o salvo, não confirmado: a explicação pode desmentir o "yes" |
| 98 | "blue pajamas" em cima, e "same as above", "same one" ou "same outfit" embaixo | Como ele escreveu. O jeans não volta |
| 99 | "same outfit" em cima, embaixo e nos acessórios, "none" nos sapatos | A roupa salva, sem os sapatos. Os acessórios continuam "none" |
| 100 | "same as above" embaixo, nos sapatos ou nos acessórios, com qualquer coisa em cima, como "none" ou "same shirt" | Como ele escreveu. Nada do que estava salvo volta |
| 101 | Salvo "red dress", uma peça. "none" em cima e nos sapatos, só "same" ou "same as before" embaixo | O vestido não fica: em cima "none", embaixo desconhecido |
| 102 | Salvo "cardigan atop white shirt". "same white shirt" em cima | Como ele escreveu |
| 103 | "blue shirt" em cima, "same as before" embaixo, "same ones" nos sapatos | A camisa nova, com "jeans" e "sneakers" |
| 104 | Salvo "red dress", uma peça. "black jacket" em cima, "same dress" ou "same as before" embaixo | Duas partes, como ele escreveu |
| 105 | Nenhum sapato, ou nada vestido: "none" salvo. "same shoes", ou "same clothes" em cima | Como ele escreveu |

Nestes outros casos o guia não diz o que é certo, e os testes não julgam: uma lista dentro de um campo, a cópia de um texto com aspas, o cartão da roupa quando `outfit.json` não pôde ser salvo, e a frase "The app asks again after the next reply." quando a pergunta seguinte é a do sonho. São limites que o dono aceitou em 31/12/2026.
