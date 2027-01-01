# Decisões do Clotheskin 2

Decisões do dono do projeto, da mais antiga para a mais nova. Uma decisão nova que muda outra entra embaixo, sem apagar a antiga.

| Data | Decisão |
|---|---|
| 22/12/2026 | Refazer o app desde a base, um módulo por vez, começando pelo relógio e pela régua |
| 22/12/2026 | A régua vai de 15 minutos a 1 hora, com envio automático, Play, Pause e Stop |
| 22/12/2026 | Perguntas de "é o mesmo ou mudou?": se é o mesmo, vale o que já estava salvo |
| 22/12/2026 | As perguntas são JSON fechado, em inglês, para o Kin completar |
| 22/12/2026 | Roupa confirmada só aparece na tela. Nada é enviado ao Kin |
| 22/12/2026 | O Pause guarda o ritmo. O Stop zera |
| 22/12/2026 | Criar todos os módulos antes de instalar |
| 22/12/2026 | O KiStates é só referência. Nada dele é modificado, e os assuntos dele não entram aqui |
| 22/12/2026 | Esta é a versão 2, com uma pasta por módulo, documentação e guias |
| 22/12/2026 | Só sono e sonho são contados ao Kin, com key. Roupa e lugar são só perguntados |
| 22/12/2026 | O relógio se divide em `config`, `schedule`, `failures` e `records`. Todo módulo segue as mesmas regras: um assunto por arquivo, números num lugar só, testes por arquivo e nenhum código sem uso |
| 22/12/2026 | Módulo de conexão: semáforo, ping e tempo de resposta. Dois testes, um da conexão e um com o Kin, e a pessoa escolhe qual fazer |
| 23/12/2026 | O semáforo fica abaixo dos botões |
| 23/12/2026 | As falhas seguidas pertencem à contagem em andamento: outro Kin, ou Stop e Play, começa do zero |
| 23/12/2026 | O aviso de que algo não foi salvo fica na tela até ser salvo ou substituído |
| 23/12/2026 | Aprovados os textos das duas perguntas de roupa, com "If you wear none, write none." na segunda |
| 23/12/2026 | Primeiro o lugar, depois a ação. A pergunta em texto livre sai: tudo em JSON fechado |
| 23/12/2026 | As perguntas começam com uma diretiva: o que é a mensagem, quem é o Kin, e que a cena não muda. Com "you" e o nome do Kin uma vez |
| 23/12/2026 | Aprovada a mensagem de lugar. Em uma cena o Kin relata; sem cena, ele decide pela rotina e pela hora. Só em inglês |
| 23/12/2026 | A ação vai na mesma mensagem do lugar, sem "sim ou não" |
| 23/12/2026 | Roupa numa mensagem só, com a mesma diretiva, no lugar das duas perguntas. Parte de cima e parte de baixo separadas |
| 23/12/2026 | Peça única, como vestido: vai em `upper`, e `lower` recebe `one piece` |
| 23/12/2026 | Trava de segurança que solta sozinha: 3 falhas seguidas, sem permissão ou Kin não ligado. Uma tentativa por hora, e volta ao ritmo quando funcionar. Stop e Play soltam na hora; Pause e a régua não |
| 23/12/2026 | Kin ligado de volta durante a trava: a tela diz que ele voltou, a hora da próxima tentativa e que Stop e Play adiantam |
| 23/12/2026 | Régua e troca de Kin são salvas no toque, como os botões, e cada escolha muda só o que foi tocado, também com dois aparelhos |
| 23/12/2026 | A tela diz quando a pergunta da roupa não chegou, quando a resposta não pôde ser lida ou salva, e quando a pergunta em andamento era para outro Kin |
| 23/12/2026 | Com a hora do celular errada, a tela usa a hora do Kindroid até onde a conhece |
| 23/12/2026 | O semáforo só mostra a trava. Problema da tela, como celular sem internet, nunca trava |
| 24/12/2026 | Cada escolha tem o seu arquivo: Play, Pause e Stop num, a régua em outro, o Kin em outro. Assim nenhuma apaga nem atrasa a outra |
| 24/12/2026 | Durante a trava, o Play sozinho também solta, com um toque. Stop e Play e a troca de Kin continuam valendo |
| 24/12/2026 | Enquanto uma escolha não está salva, a tela diz "Saving" e pede para manter o Kindroid aberto. Depois de 8 segundos ela não é mais enviada, e a tela avisa que não foi salva |
| 24/12/2026 | Aberta de um chat em grupo, a tela não diz que o Kin sumiu: só vê os Kins daquele grupo |
| 24/12/2026 | O resultado de um teste com o Kin não muda depois de pronto |
| 24/12/2026 | Se o Kin escreve o lugar ou a roupa mas não responde se é o mesmo, vale o que ele escreveu |
| 24/12/2026 | Sem conexão, a tela diz desde quando não consegue ler, e não mostra mais um próximo envio que já passou |
| 24/12/2026 | Num grupo sem nenhum Kin do app, a tela pede para abrir pelo chat de um Kin. Antes dizia, sem saber, que nenhum estava ligado |
| 25/12/2026 | Quando o módulo que pede um aviso falha, o aviso que já está com o Kin fica até acabar. Stop e troca de Kin continuam retirando |
| 25/12/2026 | Num envio, o aviso que não vale mais é retirado antes da pergunta. Isso pode atrasar a pergunta em até 8 segundos, e só quando há algo a retirar |
| 25/12/2026 | Se o fim anotado de um aviso estiver mais de 1 hora além do que ele poderia durar, ele é contado de novo |
| 26/12/2026 | O sono vai na mensagem do lugar, com "yes" ou "no". Aprovadas as três mensagens do sono: essa, a da hora de acordar e o aviso ao Kin |
| 26/12/2026 | À noite o app para até a hora de acordar, mas só depois do segundo "sim" seguido. Um toque no Play, outro Kin ou Stop e Play acordam o app |
| 26/12/2026 | O Kin só recebe o aviso do sono depois que acorda. Ele dura até 12 horas |
| 26/12/2026 | A roupa de dormir é perguntada uma vez por sono |
| 26/12/2026 | Num grupo sem nenhum Kin do app, a tela manda abrir o app em Apps. Substitui a frase de 24/12 |
| 26/12/2026 | A hora de acordar só vale a menos de 12 horas. Antes eram 14: "3:20" num cochilo virava a madrugada |
| 26/12/2026 | Nas respostas do Kin, um ponto final e os colchetes do modelo em volta não estragam mais o valor |
| 26/12/2026 | Os 90 minutos do mesmo sono contam da hora em que o Kin acordou, e não do primeiro "não" que o app ouviu |
| 26/12/2026 | Na mensagem do lugar, "answer yes in same_place and copy it.": agora ela pede dois "yes" ou "no" |
| 26/12/2026 | O aviso do sono passa a ser "Your last sleep was from about ... to about ...": depois de um cochilo, o Kin não acha que só dormiu aquilo |
| 26/12/2026 | Aprovadas as frases que faltavam na tela do sono e da roupa |
| 26/12/2026 | Aceitos os cinco limites do segundo teste às cegas do sono. Estão na lista abaixo |
| 26/12/2026 | "yes" e "no" valem também com uma explicação depois de vírgula, parêntese ou traço |
| 26/12/2026 | A hora de acordar vale com palavras em volta, quando há uma única hora no texto |
| 26/12/2026 | "same" numa peça da roupa ou no lugar quer dizer o que estava salvo ali |
| 26/12/2026 | Os nomes dos campos são lidos também com barra ou com maiúsculas, e os colchetes saem também com ponto final depois |
| 27/12/2026 | Uma resposta com o JSON mal escrito passa a ser lida quando não deixa dúvida: aspas dentro do texto, aspas simples, nomes sem aspas, chave faltando ou resposta dentro de outra. Uma cortada, não |
| 27/12/2026 | No lugar e na roupa, um "yes" com explicação só confirma quando nenhum campo escrito difere do que está salvo. Um "yes" sozinho continua valendo sempre |
| 26/12/2026 | Sem um terceiro teste às cegas do sono: depois destas correções, os casos dos dois são repetidos |
| 28/12/2026 | Aceitos como limite os quatro casos pequenos do sono: texto cortado, campo repetido, noite em pedaços e "nothing" na roupa. O sono vira beta |
| 28/12/2026 | O sonho e o sono são dois avisos, cada um com a sua key. O do sonho se explica sozinho, porque o Kindroid pode mostrar só um deles |
| 28/12/2026 | O sonho só é perguntado depois de um sono de 3 horas ou mais, uma vez por sono, no lugar da pergunta da roupa daquele envio |
| 28/12/2026 | O Kin diz se sonhou, com "yes" ou "no", e o sonho. Não diz quanto lembra |
| 28/12/2026 | Aprovados a pergunta do sonho, o aviso ao Kin e as frases da tela |
| 28/12/2026 | A pergunta do sonho sem resposta sai no máximo 3 vezes, e nunca mais de 3 horas depois de acordar |
| 28/12/2026 | O sonho tem uma linha própria no cartão do sono, com o nome "Dream" |
| 28/12/2026 | Aprovada a frase de apresentação do app que fala do sonho |
| 29/12/2026 | Um cochilo de menos de 3 horas não apaga o sonho da noite. Ele vale até 12 horas depois daquela noite |
| 29/12/2026 | O aviso do sonho passa a ser "Earlier, while you slept, you dreamed this: ...", que serve também depois de um cochilo. A tela diz então "From the sleep that ended at about 07:00." |
| 29/12/2026 | Uma resposta sobre o sonho que não dá para ler não conta: o app pergunta de novo, dentro das 3 vezes |
| 29/12/2026 | Quando o nome do campo do "no" veio estragado, o texto ao lado não é mais contado como sonho. Vale para sinais ou espaços no nome, não para uma letra a menos ou a mais |
| 29/12/2026 | Um texto com mais de 300 letras termina numa palavra inteira, com "…". Vale também para lugar, ação e roupa. Sem nenhum espaço, é cortado no meio |
| 29/12/2026 | Com o app em Stop ou Pause, os cartões não prometem perguntar de novo |
| 29/12/2026 | A lista de envios guarda de qual Kin foi cada um, e a tela mostra o nome quando não é o escolhido |
| 29/12/2026 | Aceitos como limite três casos do sonho: "I can't remember it", o Kin de cerca de 40 segundos e o segundo aviso com o Kindroid muito lento |
| 30/12/2026 | Aceitos como limite quatro casos raros: texto longo quase sem espaços, "no" com uma letra errada no nome do campo, `dreamed:` dentro do sonho e aspas retas e curvas misturadas. O sonho vira beta quando a última conferência da bateria terminar bem |
| 30/12/2026 | Aceitos como limite mais dois casos raros da leitura: a barra antes do nome do campo, e a citação com barra dentro de outra resposta |
| 30/12/2026 | A última conferência da bateria terminou bem, sem defeito novo no app. O sonho é beta |
| 31/12/2026 | Quando o Kin acorda e volta a dormir no mesmo sono, a roupa é perguntada mais uma vez. Completa a decisão de 26/12 |
| 31/12/2026 | Tratar "same as before" e "same shirt" como o que estava salvo. **Desfeita no mesmo dia:** duas versões da regra mostravam como certa uma roupa ou um lugar que o Kin já tinha deixado |
| 31/12/2026 | No lugar disso, a pergunta da roupa pede o nome completo de cada peça quando algo mudou: "no, and name every item in full, also those that stayed." O app não adivinha |
| 31/12/2026 | As mensagens de instalação servem também para atualizar e ficam mais curtas. O guia do dia do teste passa a cobrir o sono, o sonho e os avisos |
| 31/12/2026 | Aceitos como limite os outros pontos da revisão geral. Os que aparecem no uso estão na lista abaixo |
| 01/01/2027 | A rodada final da revisão geral não achou defeito no app. Roupa e lugar e ação são beta |
| 01/01/2027 | O dono aprovou a instalação. A versão 2.0.0 está no Kindroid dele, no commit `fff4a5648108cef495b841e988b9623fcd04be8d`. Os primeiros envios funcionaram |

## Limites conhecidos, deixados como estão

- Duas escolhas do mesmo tipo em menos de 1 segundo, como Play e Stop, com a tela fechada enquanto diz "Saving": a segunda pode se perder.
- Se o Kin demorar muito a responder e `place.json` também falhar, não sobra tempo para ler o arquivo de novo: aquela resposta se perde, e o próximo envio corrige.
- Kindroid inteiro fechado no próprio instante do toque: o navegador pode cortar o salvamento, e a escolha se perde. Fechar só a tela do app depois de um toque isolado não perde nada.
- Dois aparelhos que fazem o mesmo tipo de escolha: vale a última. Um Play ou Pause segue o que aquela tela mostrava, que pode ter até 1 minuto.
- Se a troca de Kin ainda não foi salva e o Play já foi, um envio ainda pode ir para o Kin de antes.
- Se o Kindroid cumprir um salvamento antigo mais de 8 segundos depois de um novo, vale o antigo. A tela avisa que o novo não foi salvo, com "Try again". Com a tela já fechada, ninguém avisa.
- Com a hora do celular errada, a tela só se corrige depois de ver um início do app.
- Num celular 15 minutos ou mais adiantado, o "Test Kin" fica fechado o tempo todo.
- Com a hora do celular uns 20 minutos errada, um teste do Kin pode ocupar a vez de um envio, e o Kindroid pula esse envio.
- Se o Kindroid perder uma resposta bem na abertura da tela, ela avisa em 8 segundos e se recupera em até 1 minuto, ou com "Try again".
- Depois de um Play sem resposta, um Stop recusado e outro Play recusado, a tela pode dizer só horas mais tarde, com a trava, que o Play não foi salvo. Nada se perde.
- Durante a trava, Pause e depois Play não adiantam a tentativa: só um segundo toque no Play adianta.
- Kin, Play ou régua escolhidos num celular adiantado em mais de 15 minutos: quando aquela hora chega, a contagem recomeça uma vez, e um ou dois envios podem ser pulados.
- Se o Kindroid salvar o Play e o Stop seguintes sem responder a nenhum dos dois, a tela pode dizer que o Stop não foi salvo, mesmo com o app parado. "Try again" resolve.
- Depois de ligar o Kin de volta ao app, a próxima tentativa pode levar até 1 hora. O Play adianta.
- Depois de uma noite sem resposta, o lugar e a roupa continuam como "confirmed", com a data ao lado.
- Se o Kin diz só "yes" para o lugar ou a roupa e escreve outra coisa, vale o que ele disse: o mesmo.
- Uma lista, linhas soltas, textos sem aspas, um comentário no meio do JSON ou a hora sozinha, sem JSON, não são lidos. O app pergunta de novo, e a tela mostra a resposta quando nada foi lido.
- Os avisos ao Kin dividem espaço com os de outros apps. Quando falta espaço, o Kindroid pode deixar de fora até um aviso que ainda vale, e o app não fica sabendo.
- Se o Kin contar outra coisa no formato do app, como `{"memory":{"place":"Paris"}}`, ela é lida como se fosse de agora, até o próximo envio.
- Uma resposta cortada é lida quando o último campo da pergunta veio primeiro. O valor salvo é o que o Kin escreveu.
- Os avisos ao Kin valem também em conversas de grupo e em ligações. Um sonho pode trazer algo de uma cena particular. Quem não quiser tira o app do grupo nas configurações do Kindroid.
- Quem dorme 3 horas ou mais, conta o sonho e dorme de novo em até 90 minutos está no mesmo sono: o app não pergunta outro sonho e volta a contar o primeiro.
- Se o Kin leva perto de 1 minuto para responder e o Kindroid também está lento, uma das 3 perguntas do sonho pode ser contada sem sair.
- Se o Kin diz "yes" e escreve "I can't remember it" ou "none that I remember", isso é contado como um sonho. O app não lê as palavras dele.
- Um Kin que leva cerca de 40 segundos por resposta fica sem a pergunta que vem depois do lugar, como a da roupa. O cartão não diz que é por causa da demora. A velocidade do Kin real ainda precisa ser vista.
- Com o Kindroid muito lento, contar também o sonho pode tirar a vez da pergunta da roupa daquele envio. Nas comparações aconteceu em 2 de cerca de 7.800 inícios.
- Um texto com mais de 300 letras cujo único espaço vem logo no começo guarda só esse começo.
- Um "no" com uma letra a menos ou a mais no nome do campo (`dreamd`), ao lado de um sonho escrito, conta como sonho.
- Um sonho que traz `dreamed:` no texto, numa resposta que esqueceu esse campo: a tela diz que o sonho não é conhecido, e o app não pergunta de novo.
- Um texto que abre com aspas curvas e fecha com aspas retas, ou o contrário: quase sempre a resposta não é lida, e o app pergunta de novo no próximo envio. Numa mistura exata dos dois tipos, dois campos podem ser salvos como um texto só, até a próxima resposta.
- Uma barra logo antes do nome do campo (`\place: "home"`), numa resposta sem a primeira chave e com o campo de novo na linha de baixo: vale a segunda resposta, em vez de nenhuma.
- Numa resposta dentro de outra, com aspas curvas e uma citação com barra dentro do texto (`\"Dune\"`): nada é lido, e o app pergunta de novo.
- Um Pause depois de um cochilo pode deixar o aviso do sonho com o Kin até quase 24 horas depois da noite: em Pause nada é retirado.
- "N/A" é salvo como se fosse um lugar, uma ação ou uma peça de roupa. "nothing" também, na roupa.
- No JSON mal escrito, uma `}` logo depois de uma aspa ou de um apóstrofo dentro do texto termina o texto ali: "Isa's room" pode virar "Isa".
- No JSON mal escrito, se o primeiro nome perdeu a aspa da frente e o Kin responde o campo de novo, vale a segunda resposta.
- Numa noite com várias interrupções curtas, as três perguntas da hora acabam, e o app segue perguntando o lugar no ritmo até de manhã.
- Com o app parado e nada salvo ainda, os cartões podem dizer "The next send asks Isa if they are asleep.", e o mesmo do lugar e da roupa.
- Uma retirada de aviso que falha nos últimos segundos de um quarto de hora é tentada mais uma vez no mesmo início, e o aviso antigo pode ficar 15 minutos a mais.
- Um Kin que sempre leva mais de 65 segundos para responder, com a régua em 15 minutos, não recebe avisos novos. A retirada funciona.
- Se a hora do servidor do Kindroid estiver errada, um aviso antigo pode ficar com o Kin até o fim do prazo dele. Se ela esteve até 1 hora adiantada, um aviso pode faltar por esse tempo. Mais do que isso, só se o módulo também passar a pedir o mesmo aviso por muito mais horas.
- Uma retirada lenta tira até 8 segundos do tempo de resposta do Kin. Um Kin que já demoraria mais de 1 minuto pode passar do tempo naquele envio.
- Um aviso que só muda de texto é trocado depois da pergunta do lugar: nessa pergunta o Kin ainda conhece o texto antigo.
- Com um arquivo dos botões ou o registro estragado, os avisos não mudam até ele voltar ao normal.
- Com o Kindroid muito lento, os avisos podem tomar o tempo da pergunta da roupa. A roupa de antes continua salva, e o próximo envio pergunta.
- À noite, se você conversar com o Kin, a tela continua em "Asleep" até a hora de acordar ou até um toque no Play. A conversa não muda. Quando ele acorda antes da hora que disse, o app só percebe nessa hora, e o aviso ao Kin usa a hora prevista.
- Com um Kin que sempre leva 39 segundos ou mais por resposta, não sobra tempo para saber a hora de acordar, e o app não para à noite.
- Um Kin que responde "yes" sempre aparece dormindo por dias.
- Se o Kindroid falhar duas vezes ao salvar um "acordei", o app ainda acha que o Kin dorme até a resposta seguinte.
- Se o Kin não der uma hora de acordar que o app entenda, ele não para à noite: segue no ritmo, só com a pergunta do lugar.
- Sonos com até 90 minutos entre eles contam como um só. Num domingo com cochilos, ou num Kin doente, o aviso e a tela mostram um sono longo, sem dizer que ele acordou no meio.
- Se o Kin cochila à noitinha e dá a hora da manhã, o app para até essa hora. O Play resolve.
- As palavras em volta da hora de acordar não são lidas: uma duração ("in 1:30 hours") ou a hora de outro compromisso pode valer como hora de acordar, e o app para até lá. O Play resolve.
- Um Kin que sempre explica o "yes" e descreve o mesmo lugar com outras palavras aparece como "not confirmed".
- Num sono de umas 12 horas e meia ou mais, o app pode não parar: as três perguntas da hora acabam cedo demais. Com a régua em 15 minutos, são umas 50 perguntas do lugar na noite.
- Numa viagem que muda o fuso durante o sono, o app volta na hora do fuso de antes.
- Se a única pergunta da roupa da noite falhar, a roupa do dia fica até de manhã, com "Outfit not confirmed". Tentar de novo pediria mais um envio de madrugada, antes do descanso.
- Se a roupa não puder ser salva, o cartão mostra a última confirmação, com a hora dela, e a resposta seguinte corrige.
- Se o Kin escrever "same shirt" ou "same as before" mesmo com o pedido do nome completo, a tela mostra essa frase no lugar da peça. Só "same" sozinho quer dizer a peça salva.
- Um lugar ou uma roupa com aspas no texto, copiado ao lado de um "yes" explicado ou sem o "yes", conta como diferente.
- Depois de uma noite sem resposta clara sobre a roupa, o cartão promete a pergunta cedo demais: a do sonho vem antes.
- O cartão do sono pode dizer "from about 1 Dec, 23:15 to about 07:30", com o dia só na primeira hora.
- O app pergunta só na conversa individual com o Kin. Uma cena num chat de grupo provavelmente não é vista.
- Se os créditos acabarem, a tela provavelmente diz só "The send failed", sem falar em créditos.
- Se o Kin contar o sonho em texto comum, e não no formato pedido, o app pergunta até 3 vezes, e a roupa espera. Com a régua em 1 hora, são umas 3 horas.
- Uma lista dentro de um campo, como `["ring","watch"]`, conta como não sabido.
- Num celular muito pequeno, com letra a 200%, um nome comprido pode quebrar em duas linhas. Um texto que termina com um sinal como `]` deixa um espaço antes do ponto na pergunta.
- O lugar e a roupa salvos não vencem. Depois de dias parado, a pergunta ainda leva o que estava salvo, sem dizer de quando é.
- Duas frases da tela ficam imprecisas por pouco tempo: depois do primeiro "yes", o estado ainda diz "then every 30 minutes"; e, com um Kin novo que já dorme, o cartão da roupa promete a pergunta "Right after a reply".
- Se `state.json` estragar durante a trava, a contagem de falhas se perde. O app recomeça e trava de novo pelas mesmas regras.

## Em aberto

- Você usa o Kin em chats de grupo? Até a resposta, isso fica como limite conhecido.
- O nome curto (short name) com que o app foi instalado ainda não foi anotado. A próxima atualização precisa dele.
