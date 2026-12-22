# Changelog

## 0.6.8 · candidata de 22 de dezembro de 2026

Correções do sono. Inclui tudo da 0.6.7. Tudo foi testado com um Kin simulado.

- **Fim da noite:** uma única resposta duvidosa, como "smiling softly" ou um "não estou dormindo" por engano, não encerra mais a noite nem pede o sonho antes da hora. O app lê o Kin de novo na execução seguinte, em 15 minutos, e só a segunda resposta seguida encerra a noite. Sinais claros, como "good morning" ou levantar, encerram na leitura seguinte, que à noite acontece de hora em hora. Limite: um despertar com sinais fracos é notado cerca de 15 minutos mais tarde.
- **Acordado na cama:** sem a resposta nova sobre o sono, "unable to sleep" encerra a noite na hora, e "breakfast in bed", na segunda leitura. Limite: algumas frases, como "on a call" e "with her laptop", ainda a mantêm.
- **Manhã:** uma única resposta duvidosa depois da noite não faz mais o cartão voltar a "sleeping". Um boa-noite antigo, lido depois da hora de acordar, não aparece mais como "sleeping" de manhã. Limite: sem conversa nova, uma noite começa sozinha no fim da tarde, como antes. Limite: se o Start, a atualização ou a volta de outro Kin acontecer durante um cochilo, o cartão pode dizer "awake" até o fim do cochilo, ou por 3 a 6 horas se a conversa parar.
- **Hora de acordar:** "7", "7h", "730", "in 8 hours", "half past seven" e "7 da manhã" são entendidos na pergunta do sono. Ao apertar Start de manhã com um boa-noite antigo no chat, "7" é a manhã que já passou. Limites: nesse caso, "4" ou "in 2 hours" ainda abrem uma noite de dia, e "7" também, depois de uma resposta estranha. Quem dorme às 7h e responde "7" aparece acordado. Sem hora nenhuma ainda não há noite nem sonho, e "quarter to seven" não é lido.
- **Sem sonho:** "I forgot it", "I dreamt nothing" e "Eu não sonhei" não viram sonho. Limite: outras formas, como "No dream came to me" e "No dreams, just peaceful rest in your arms", ainda viram.
- **Cartão:** "drifting off to sleep" não volta ao cartão depois do sonho. "Fast asleep" depois de "falling asleep" não vira mais "awake" quando o Kin diz que dorme sem dar a hora, um erro da 0.6.7.

## 0.6.7 · candidata de 22 de dezembro de 2026

Inclui as correções da 0.6.6, que foi bloqueada, com a orientação de não instalar. Tudo foi testado com um Kin simulado.

**Perguntas novas ao Kin**

- **Sono:** a pergunta de leitura pede ao Kin que diga se está dormindo. Uma conversa que termina em "saying goodnight" passa a iniciar a noite, se o Kin responder que sim. Se ele não responder, o app usa as palavras, como antes.
- **Lista completa:** o Kin pode dizer que listou tudo o que veste e carrega. Os acessórios que ficaram de fora saem do cartão, desde que a resposta não esqueça a calça ou outra roupa principal já conhecida. Uma roupa só sai quando a resposta cobre o corpo. Limite: um Kin que diz "completa" e esquece peças faz essas peças sumirem até citá-las de novo.

**Privacidade e tela**

- **Notas:** desligar o envio da aparência ou do sonho retira do Kin as notas ainda ativas, na execução seguinte do app. O Stop retira as que foram enviadas antes dele. Um sonho enviado por uma versão anterior não é retirado e termina em até 24 horas. O mesmo vale para a aparência, por até 12 horas, se o Stop foi apertado antes de atualizar.
- **Resposta atrasada:** a tela não atribui mais ao segundo Kin a resposta atrasada do primeiro, quando o Kindroid devolve o identificador do pedido. A espera máxima de cada pedido passou de 2 minutos e meio para 5 minutos, com um aviso depois de 30 segundos. Com dois Kins, o segundo pedido espera o primeiro terminar.

**Leitura das respostas**

- **Roupa:** pijama, camisola, vestido e terno ("suit") substituem a calça. Limite: "tuxedo" não. Body e calça ficam juntos. "None" em um slot também retira camisa, calça ou calçado citados antes sem slot. Limite: chapéu e bolsa citados assim continuam. "Naked, wrapped in a towel" mostra a toalha.
- **Acessórios:** bolsa, luvas e fones saem quando o Kin toma banho, nada, dorme ou está nu. Joias e óculos ficam. Limite: algumas frases, como "enjoying a hot shower", não são reconhecidas e a bolsa continua. O chapéu também continua.
- **Noite:** "quietly sleeping" inicia a noite, e "drifting off to sleep" quando se repete. "Wrapped in your arms" e "on her side" não a encerram. Limite: sem a resposta nova, descrições como "sucking her thumb" ainda a encerram.
- **Sonho:** "I had no dreams" e "I slept soundly, no dreams" não viram sonho. Limite: outras formas, como "I forgot my dream" e "nothing comes to mind", ainda viram.
- **Pose e ação:** pares como deitado e cozinhando, de momentos diferentes, não se juntam. Limite: alguns ainda se juntam, como deitado e "unpacking groceries".
- **Outras pessoas:** "Ari making coffee" não aparece como ação do Kin quando os outros campos vêm em minúscula. Limite: com maiúsculas nos outros campos, ou sem eles, aparece. Também aparece quando a ação é só nome e verbo, como "Ari cooking".
- **Limites de quando o Kin não responde às perguntas novas:** um acessório antigo continua no cartão, e "going to sleep" ou "saying goodnight" não iniciam a noite.
- **Ação antiga:** uma pose nova pode aparecer junto de uma ação antiga até o Kin descrever outra ação, como "lying on her back, folding laundry".
- **Horários:** "8 o'clock", "around 8" e "tomorrow at 7" são entendidos. Limite: "half past seven" não.
- **Dia sem conversa:** se ninguém escreve no dia seguinte, o app pode iniciar outra noite à noite, como na 0.6.5.

## 0.6.5 · candidata de 22 de dezembro de 2026

- Uma nota de aparência só é renovada depois de vencer. Nesse intervalo o Kin responde pelo chat, e um erro não se confirma sozinho.
- O app reconhece as próprias notas quando o Kin as repete. A roupa não se acumula, e uma nota ou um sonho não entra dentro do outro.
- Uma aparência que vai e volta espera uma hora para virar nota. O limite é de duas notas por hora para cada parte.
- Se o chat oscila entre dormindo e acordado, a pausa de uma hora continua valendo. O sonho de um sono interrompido é perguntado no máximo a cada 6 horas.
- Se a pergunta do sonho falha por 3 horas, o app desiste dela e volta a ler o Kin.

## 0.6.4 · candidata de 22 de dezembro de 2026

- Durante a noite, o app lê o Kin uma vez por hora, ou no intervalo escolhido se for maior. Se a história já saltou para a manhã, a noite termina e o cartão acompanha.
- As palavras de sono abrem uma nova noite 12 horas depois da anterior, 3 horas depois de uma soneca ou 1 hora depois de o Kin negar que dorme. Antes, a mesma frase podia ser ignorada para sempre. Nesse prazo, outras palavras para o mesmo sono também não recomeçam a noite.
- O app entende horários como "around 7:30" e "noon". Sem horário, segue com as leituras, sem erro. Também reconhece "taking a nap", "in deep sleep" e "snoring".
- Respostas quase certas do Kin são lidas: vírgula faltando, listas, grupos ou uma linha por campo. Um campo errado não derruba o resto, e uma resposta sobre outra coisa é perguntada de novo.
- "None" em todos os campos não significa mais nudez. Texto copiado da pergunta e falas do Kin não aparecem no cartão.
- Um Kin que acorda antes da hora responde sobre o sonho. "I did not dream" deixa de ser enviado como sonho, e "most of it" mantém a quantidade lembrada.
- A pergunta ensina o Kin a responder "none" para uma peça que tirou. O app também aceita "no glasses" e "no jacket", e só tira do cartão o que já conhecia.
- "Dress shirt" e "dress coat" deixam de contar como vestido. Roupa pendurada ou deixada em um móvel, planos e lembranças deixam de aparecer como roupa atual.
- "Still wearing" não se repete na frase, e maquiagem "washed off" ou "removed" conta como sem maquiagem.
- O mesmo lugar com outras palavras ("at the office", "in the office") mantém a pose e a ação. Planos e sonhos deixam de contar como lugar, e "just arrived at the airport" vira "At the airport".
- Uma ação nova retira a pose que não combina com ela, e o contrário também: "Sitting on the sofa, dancing" deixa de aparecer. "No longer sitting" encerra a pose.
- Ao mudar de lugar, a pose e a ação do lugar anterior saem do cartão até o Kin descrever outras.

## 0.6.3 · candidata de 13 de dezembro de 2026

- Um pedido antecipado de **Wake now** adiado por falta de tempo volta no próximo quarto de hora. A noite permanece no cartão até a conclusão e uma falha do serviço respeita o intervalo de nova tentativa.
- O painel bloqueia alterações quando as preferências salvas estão ilegíveis. Se a leitura expira, orienta fechar e reabrir o painel para recuperar o consentimento salvo.
- O motor preserva os bytes de um status de versão desconhecida e informa o erro antes de consultar o Kin. O formato v1 e os registros legados continuam aceitos.
- A distribuição identifica a revisão pelo SHA Git e confere o SHA-256 completo de cada arquivo. A atualização preserva as preferências e o histórico do app.

## 0.6.2 · candidata

- O cartão mantém a pose e a atividade compatíveis quando só uma delas aparece na leitura seguinte. Localizações conflitantes deixam o último local válido no cartão.
- O guarda-roupa mantém itens anteriores no cartão. Notas e retornos compartilham apenas o que foi confirmado na rodada, conforme a autorização atual. Marcadores de continuidade deixam de virar peças de roupa.
- O motor preserva leituras mais novas diante de respostas atrasadas ou retrocesso do relógio e pode repetir uma gravação explicitamente rejeitada por limite de frequência.
- Persistência, compartilhamento e normalização da leitura têm módulos próprios. O painel deixa de carregar o parser de respostas e o processamento de sono.
- O instalador vincula arquivo, URL e hash à mesma revisão Git. O teste de fumaça usa os Kins que o CLI simulado reporta e verifica o resultado registrado no Workshop.
- Depois de "Wake now" ou do fim da noite, o cartão deixa de dizer que o Kin está dormindo. Se a pergunta do sonho for adiada ou falhar, a noite e o cartão continuam juntos.
- A pose só é omitida quando a atividade a repete em palavras inteiras: "sitting" deixa de sumir diante de "babysitting".

## 0.6.1

- Diagnósticos de serviço passaram a usar categorias seguras. O compartilhamento verifica as preferências salvas nos pontos de saída.
- O PR #3 acrescentou preservação de arquivos inválidos e recuperação após uma alteração de preferência recusada.
