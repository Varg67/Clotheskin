# Os 24 cenários do relógio

O que o relógio tem que fazer, escrito a partir das regras já aprovadas em [clock.md](../modules/clock.md). Se um teste e o guia discordarem, um dos dois está errado: não se muda o guia para o teste passar. As falhas seguidas e a trava estão nos [cenários da conexão](cenarios-conexao.md).

**Ponto de partida, quando nada mais é dito:** régua em 30 minutos, Play às 10:02, envios às 10:15, 10:45, 11:15. O Kindroid pode atrasar cada início em até 2 minutos.

## O ritmo

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 1 | Play às 10:02 | Envios às 10:15, 10:45 e 11:15 |
| 2 | Play às 10:15:30, depois de o quarto de hora começar | Primeiro envio às 10:30, não às 10:15 |
| 3 | Cada intervalo, com Play às 10:02 | 15 min: 10:15, 10:30. 30 min: 10:15, 10:45. 45 min: 10:15, 11:00, 11:45. 1 hora: 10:15, 11:15 |
| 4 | O início das 10:45 chega às 10:47 | Conta como 10:45. O próximo é 11:15, sem acumular o atraso |
| 5 | A meia-noite e a virada do ano | O ritmo não muda, e a tela mostra a data certa |
| 6 | As duas noites de horário de verão | Sempre 30 minutos reais entre dois envios. Nenhum pulado, nenhum repetido |
| 7 | Viagem: o fuso muda | As horas na tela mudam, o ritmo não |

## A régua e os botões

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 8 | De 1 hora para 15 minutos às 10:40, último envio às 10:15 | Próximo às 10:45 |
| 9 | De 15 minutos para 1 hora às 10:20, último envio às 10:15 | Próximo às 11:15 |
| 10 | Régua mexida várias vezes seguidas | Vale a última posição, na tela e no arquivo |
| 11 | Rolar a página com o dedo começando na régua | O intervalo não muda |
| 12 | Pause às 10:20 e Play às 10:30 | O ritmo fica: próximo às 10:45 |
| 13 | Pause às 10:20 e Play às 10:50 | Próximo às 11:00, e depois às 11:30. O envio das 10:45 não conta como perdido |
| 14 | Stop às 10:20 e Play às 10:50 | Contagem nova: 11:00, 11:30 |
| 15 | Stop e a tela fechada no mesmo instante | Fica parado |
| 16 | Stop com a pergunta fora | Fica parado. A resposta não é guardada |
| 17 | Outro Kin escolhido com a pergunta fora | A resposta do primeiro não é guardada. O outro é perguntado no próximo quarto de hora |
| 18 | Stop num aparelho, e a régua mexida logo depois numa tela antiga em outro | Continua parado, com o intervalo novo |

## Quando algo dá errado

| | O que acontece | O que tem que acontecer |
|---|---|---|
| 19 | O início das 10:45 não vem | Um só envio às 11:00. Próximo às 11:30 |
| 20 | Nenhum início das 10:45 às 13:30 | Um só envio às 13:45, e não vários para compensar. A lista diz quantos se perderam |
| 21 | App interrompido no meio do envio das 10:45 | O início das 11:00 anota "Not finished" e tenta de novo |
| 22 | A resposta demora | Até 75 segundos é guardada. Acima disso conta como "Slow reply", e a próxima tentativa é 15 minutos depois do envio |
| 23 | Um arquivo das escolhas estragado, ou `state.json` estragado | Escolhas: nada é enviado, o arquivo não é tocado e a tela pede para escolher de novo. Registro: o app guarda uma cópia e recomeça |
| 24 | O Kindroid recusa salvar por excesso de pedidos | O app espera o tempo pedido, até 5 segundos, e tenta mais uma vez. O registro sai inteiro |
