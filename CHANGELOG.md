# Changelog

## 0.6.6 · candidata de 22 de dezembro de 2026

Correções de duas revisões independentes, feitas sem conhecer as anteriores.

- **Noite:** só um sinal claro de que o Kin acordou encerra a noite. "Fell asleep" e "finally asleep" iniciam uma. "8 o'clock" e "tomorrow at 7:30" são entendidos. Uma noite esquecida termina 12 horas depois da hora de acordar.
- **Sonho:** "I had no dreams", "I can't remember what I dreamt" e o formato copiado da pergunta não viram sonho.
- **Roupa:** "completely nude" é nudez. "No change" mantém o que se sabia. Uma peça citada sem slot continua quando a resposta seguinte só fala dos pés. Maiô substitui calça, e legging não remove vestido. Bolsa na mão e roupa "from his closet" contam como usadas. Textos longos são cortados entre palavras.
- **Notas:** a nota de uma única peça não cresce mais quando o Kin a repete. Um slot vazio substitui a nota que ainda citava a peça.
- **Pose, ação e lugar:** "holding hands", "getting dressed", "telling a story", "being hugged" e "at home, living room" aparecem inteiros. Uma pose e uma ação de momentos diferentes não se juntam quando são impossíveis, como cozinhar deitado.
- **Quem é quem:** um Kin com sobrenome ou emoji no nome é reconhecido pelo primeiro nome. Uma resposta que diz ser de outra pessoa é perguntada de novo.
- **Relógio:** uma execução com o relógio adiantado não trava mais o Kin.

Da segunda revisão:

- **Roupa:** "none" em um slot também retira a peça citada antes sem slot. Pijama, camisola, sári e terno substituem a calça. Shorts sobre maiô e robe sobre pijama mantêm as duas peças. Nomes de peças como chave ("dress", "shoes") são lidos. "Bare legs" e "shoes off" deixam de aparecer como roupa.
- **Acessórios:** bolsa, luvas, fones e o que está na mão saem do cartão no banho, na piscina, na cama ou na nudez. Joias e óculos ficam. Uma lista de acessórios não apaga mais os que já tinham slot próprio.
- **Hora da roupa:** um acessório antigo não atrasa mais a hora das roupas recém-descritas. Uma roupa antiga que continua no cartão ainda atrasa.
- **Noite:** "quietly sleeping" inicia a noite. "Drifting off to sleep" só inicia quando se repete. Poses de descanso, como "wrapped in your arms", não encerram mais a noite. "Around 8" e "tomorrow at 7" são entendidos.
- **Sonho:** "I slept soundly, no dreams" e outras formas de dizer que não sonhou deixam de virar sonho. "Dream" com maiúscula é lido.
- **Pose, ação e lugar:** "in your arms" e "in a chair" são poses. Mais pares impossíveis deixam de se juntar, como deitado e fazendo a mala. O que outra pessoa faz não aparece como ação do Kin. "My place" e "your place" são lugares diferentes, e o cômodo entre parênteses é mantido.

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
