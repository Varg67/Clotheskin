# O que aprendemos com o Clotheskin 2

Para começar outro app do Kindroid sem repetir os mesmos erros. Serve para o dono e para quem programa. Cada ponto veio de um erro ou de um teste deste projeto.

## Como trabalhar

1. **Um módulo por vez.** Cada um é combinado, construído, testado e fechado antes do próximo. Consertar tudo ao mesmo tempo, na 0.6, trazia erros novos a cada versão.
2. **A regra é escrita antes do código,** num documento por módulo, com cenários numerados. Os testes são escritos por esse documento, por alguém que não olha o código.
3. **Plano primeiro, e o dono aprova.** Defeito achado vai para o dono antes de ser corrigido. Textos que o Kin recebe são aprovados palavra por palavra.
4. **Quem escreve não aprova.** Outro agente compara com a versão anterior e pode barrar. Duas barradas pela mesma causa: desfaz e volta ao dono.
5. **Na dúvida, a regra mais simples.** Se uma regra precisa de uma exceção atrás da outra, a ideia está errada.
6. **Dizer o que não foi testado.** "Beta" é aprovado em simulação, e só isso.
7. **Todo limite aceito vai para a lista no mesmo dia.**

## Como falar com o Kin

1. **Pergunte, não adivinhe.** A 0.6 tentava entender a cena por listas de palavras e errava: "suit" pegava "bodysuit". A regra do "same", em 31/12/2026, repetiu o erro e foi desfeita. Quando o app precisa de algo, a pergunta pede.
2. **Pergunta em JSON fechado,** em inglês, com as opções escritas, e sempre com `unknown`.
3. **Uma diretiva no começo** diz que é uma checagem privada e que a cena não muda. Depois: quem ele é, que horas são e o que está salvo.
4. **Pergunte se o que está salvo continua igual.** Mantém a continuidade, e o "não" traz o novo.
5. **Peça para ele decidir quando não há cena,** pela rotina e pela hora.
6. **Separe o que pode mudar separado,** como parte de cima e de baixo.
7. **Resposta pouco clara não apaga o que estava salvo.** Fica "não confirmado".
8. **Não use `<` e `>` numa pergunta:** o Kindroid apaga o que está entre eles.
9. **O Kin erra o formato.** O leitor de respostas já aceita aspas erradas, texto em volta e chaves que faltam: `v2/src/core/communication/`.

## Avisos ao Kin (keys)

- Uma key é uma gaveta com um fato. Mesma key, texto novo: troca. `--ttl 0`: retira.
- Poucos avisos, curtos, e só o que é novo. Eles dividem espaço com os de outros apps, e o Kindroid pode deixar um de fora.
- O Kin os ouve também em grupos e ligações.

## O Kindroid

- Leia o [guia oficial](https://downloads.kinusercontent.com/workshop/GUIDE.md) no começo de cada etapa. Ele mudou várias vezes durante este projeto, uma delas no dia da instalação.
- Cada início pode atrasar até 2 minutos e tem um tempo máximo. Uma pergunta lenta pode tomar o lugar da seguinte.
- Tudo pode falhar no meio: a conexão, um salvamento, o próprio início. Cada escolha da tela fica num arquivo separado, e um arquivo ilegível não é o mesmo que um que não existe.
- Uma trava para os envios depois de falhas seguidas e volta sozinha.
- Menos perguntas, menos créditos: à noite o app descansa.

## O código

- Uma pasta por módulo, um lugar só para cada valor, um arquivo de teste para cada arquivo com regras: [organizacao.md](organizacao.md).
- O módulo decide, `run/` executa, a tela só mostra. Um módulo não chama o outro.
- A tela é um arquivo montado de vários. Dois nomes iguais quebram tudo, e a montagem recusa isso.

## Os testes

- **Um Kin simulado de muitos tipos:** o que mente "sim", o que esquece campos, o que demora, o que escreve o formato errado.
- **Tempo acelerado, falhas em cada chamada, três navegadores** e comparação com a versão anterior.
- **Cópias quebradas de propósito:** se ninguém percebe uma regra quebrada, o teste não vale.
- **Milhares de testes não provam frases que ninguém testou.** Uma resposta de um Kin real vale mais que outra rodada simulada.
- **Um teste às cegas** antes de instalar, por alguém que não sabe o que mudou.

## Instalar no Workshop

Foi assim em 01/01/2027:

1. Sempre um chat **novo**. A mensagem 1 só lê, e barrou a cópia por cima do app antigo.
2. O agente copia os arquivos do GitHub, de um commit fixo, e confere cada um pelo código (SHA-256).
3. O Workshop pede a permissão sozinho, logo depois da cópia. Fechar essa janela conta como "não", e o app fica como rascunho.
4. O agente não envia o app, não vê o nome curto nem a lista dos apps. O dono confere isso em Apps.
5. Um app novo tem nome próprio, também no `package.json`, para nunca trocar o antigo.

## O que dá para aproveitar em outro app

| O que | Onde |
|---|---|
| Relógio, Play, Pause, Stop e trava | `v2/src/core/clock/` |
| Perguntas, leitura das respostas e avisos | `v2/src/core/communication/` |
| Semáforo e testes de conexão | `v2/src/core/connection/` |
| Execução, tempos e salvamento | `v2/run/` |
| Mensagens de instalação | `v2/scripts/` |
| Kindroid e Kin simulados, e a bateria | `v2/tests/stress/` |
| Equipe de agentes e a ordem de trabalho | `.claude/agents/`, `.claude/skills/team/` |
| Lições e placar | `docs/team/PLACAR.md` |
