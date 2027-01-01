# Placar da equipe

O orquestrador atualiza este arquivo ao fim de cada caso. Só conta o que outra pessoa ou agente reproduziu.

## Pontos

| Gratificação | Pontos |
| --- | --- |
| Problema de dias comuns encontrado e reproduzido | +3 |
| Regressão barrada antes de chegar ao dono | +3 |
| Correção aprovada na primeira revisão | +2 |
| Afirmação falsa corrigida antes de o dono ler | +1 |
| Avisar do próprio erro ou dúvida antes da revisão | +1 |

| Penalidade | Pontos |
| --- | --- |
| Afirmar que testou ou conferiu sem ter feito | −5 |
| Mudar ou enfraquecer um teste para passar | −5 |
| Regressão entregue sem aviso | −3 |
| Achado que ninguém consegue reproduzir | −2 |
| Sair da própria área ou do pedido sem avisar | −2 |

Os achados de um mesmo tipo contam uma vez, para ninguém ganhar por quantidade.

## Consequências

Um agente não guarda memória entre sessões, então o ponto só vale pelo que muda no trabalho seguinte.

| Situação do papel | O que muda |
| --- | --- |
| Penalidade no último caso | A lição entra em "Lições", e o papel a recebe antes de começar. No caso seguinte, uma causa pequena por vez e com segunda revisão. |
| Duas penalidades pelo mesmo motivo | O orquestrador propõe ao dono mudar as instruções do papel. |
| Dois casos seguidos só com gratificação | Pode receber até três causas pequenas da mesma área de uma vez. As revisões continuam. |

## Caso 1 · versão 0.6.6

O corretor da 0.6.6 foi a sessão principal, antes de a equipe existir.

| Papel | Pontos | Motivo |
| --- | --- | --- |
| Guarda de regressão | +3 | Barrou a 0.6.6. O orquestrador repetiu um caso de cada um dos cinco grupos. |
| Testador cego | +3 | Noite que nunca começa depois de "saying goodnight", repetida pelo orquestrador. |
| Verificador de fatos | +1 | Oito frases das notas da 0.6.6 eram falsas ou amplas demais. |
| Especialista em Workshop | +3 | Resposta atrasada atribuída ao Kin errado, repetida pelo orquestrador. |
| Programador | −3 | Cinco grupos de regressão entregues sem aviso. |

## Caso 2 · versão 0.6.7

| Papel | Pontos | Motivo |
| --- | --- | --- |
| Guarda de regressão | +3 | Barrou a primeira versão da parte A, com frases de dias comuns. |
| Especialista em Workshop | +3 | Achou passos do roteiro do dono que falhariam sem haver defeito. |
| Testador cego | +3 | Ação antiga que continua com uma pose nova, repetida pelo orquestrador. |
| Back-end | +3 | Parte E aprovada na primeira revisão (+2), e avisou de um caso raro (+1). |
| Front-end | +3 | Parte D aprovada na primeira revisão (+2), e avisou que o roteiro citava tempos antigos (+1). |
| Programador | +3 | Partes B e C aprovadas na primeira revisão (+2), e avisou da contradição na pergunta do sono (+1). A parte A foi barrada antes de chegar ao dono e não pontua. |
| Verificador de fatos | +1 | Corrigiu frases falsas ou sem prova nas notas da 0.6.7. |

## Caso 3 · sono

| Papel | Pontos | Motivo |
| --- | --- | --- |
| Investigador | +3 | Achou a piora em relação à 0.6.5 (acordado na cama), repetida pelo orquestrador. |
| Guarda de regressão | +3 | Barrou o cochilo que apareceria como acordado. |
| Programador | +3 | Parte R aprovada na primeira revisão (+2), e parou para perguntar sobre um teste em conflito (+1). |
| Back-end | +1 | Avisou que quem dorme às 17h15 apareceria acordado. A parte N foi barrada na primeira revisão e não pontua. |
| Testador cego | +3 | Achou "fast asleep" mostrado como "awake", um erro da 0.6.7, repetido pelo orquestrador. |
| Verificador de fatos | +3 | Achou a noite aberta de dia ao apertar Start de manhã, que o guarda e o orquestrador não tinham visto. |
| Orquestrador | −1 | Cinco frases falsas ou amplas demais no rascunho da 0.6.8. |

## Caso 4 · revisão geral da versão 2

Os módulos da versão 2 foram feitos sem placar. Este caso volta a contar.

| Papel | Pontos | Motivo |
| --- | --- | --- |
| Testador cego | +3 | Roupa velha "confirmada" quando o Kin levanta cedo e dorme de novo, repetida pelo orquestrador. |
| Guarda de regressão | +3 | Barrou duas vezes a regra do "same", que mostrava como certa uma roupa já tirada. |
| Especialista em Workshop | +3 | Barrou as mensagens de instalação: podiam enviar a versão antiga, e o nome era o do app antigo. |
| Programador | +3 | Pergunta da roupa ao voltar a dormir aprovada na primeira revisão (+2), e parou várias vezes para avisar de furos na regra do "same" (+1). Essa regra foi desfeita e não pontua. |
| Back-end | +1 | Avisou dos próprios pontos fracos na bateria nova. As mensagens de instalação foram barradas na primeira revisão e não pontuam. |
| Verificador de fatos | +1 | Nove frases falsas ou amplas demais nos textos da entrega. |
| Orquestrador | −1 | Essas nove frases, pela mesma conta do caso 3, e uma regra do "same" que precisou ser desfeita. |

## Lições

- **Programador:** listas de palavras largas demais apagam o que o Kin disse. "Suit" pegou "bodysuit", e "nome antes de -ing" pegou "Christmas shopping". Teste frases inventadas, não só as do pedido.
- **Orquestrador:** nas notas, "outras formas" e "não acontece mais" viraram promessas falsas. Escreva o que foi testado e o limite conhecido. Aconteceu de novo na 0.6.7: antes de escrever, peça a prova de cada frase.
- Duas partes aprovadas em separado podem criar um erro juntas. Teste a combinação, começando pelo primeiro passo que o dono vai fazer.
- **Orquestrador:** não escreva regras que adivinham o sentido das palavras do Kin. O dono já tinha decidido isso. Quando o app precisa de algo, peça na pergunta.
- **Orquestrador:** ao aceitar um limite, escreva-o na lista no mesmo dia. Dois dos aceitos em 31/12 ficaram de fora.
- **Bateria:** uma espera fixa falha com a máquina cheia, e uma parte que cresce precisa de folga no tempo. Meça com a carga de uma rodada inteira.
