# Um dia de teste no seu Kindroid

**Rascunho: ainda não é hora de instalar.** Por enquanto só cobre o relógio, com uma olhada em lugar, ação e roupa. Cada módulo novo acrescenta os seus passos, e as mensagens de instalação são geradas no fim. É um app separado: instalar não muda o Clotheskin antigo nem os dados dele.

## Antes

1. No Clotheskin antigo, aperte **Stop**, para os dois não perguntarem ao Kin ao mesmo tempo. O Stop faz o antigo esquecer a noite e o sonho em andamento.
2. Instale com as mensagens prontas, num chat **novo** do Workshop. No chat antigo, elas poderiam atingir o app antigo.
3. Anote quantos créditos você tem depois de instalar.
4. Em Apps, se aparecer **Waiting for you**, aperte **Allow**. O app pede para falar com o Kin e ler os últimos 2 dias do chat.
5. Nas configurações do app, em **Kins**, marque o seu Kin.

## O teste

O Kindroid pode atrasar cada início em até 2 minutos. Um envio marcado para 10:15 que sai às 10:17 está certo.

| | Faça | Tem que acontecer |
|---|---|---|
| 1 | Abra a tela | Hora certa e o fuso do seu celular ou do Kindroid. Estado "Stopped" |
| 2 | Régua em 15, Play | A tela diz a hora do próximo envio, no próximo quarto de hora |
| 3 | Espere esse envio | Aparecem o lugar e a ação do Kin e, até uns 2 minutos depois, a roupa. Pode demorar uns 4 minutos depois do horário. Se a tela disser "Nothing in the last reply could be used", tire uma foto: ela mostra o que o Kin escreveu |
| 4 | Espere mais dois envios | Saem de 15 em 15 minutos |
| 5 | Role a tela com o dedo começando em cima da régua | O intervalo não muda |
| 6 | Régua em 1 hora | O próximo envio passa para 1 hora depois do último |
| 7 | Pause e, uns minutos depois, Play | A hora do próximo envio continua a mesma |
| 8 | Régua em 15. Depois Stop, espere 2 segundos e feche a tela. Volte 5 minutos depois do próximo quarto de hora | Está "Stopped" e não houve envio novo |
| 9 | Régua em 1 hora, Play, e deixe o resto do dia com a tela fechada | A lista mostra os 6 últimos envios, um por hora |

## O que me mandar

- Uma foto da lista de envios a cada 5 horas, mais ou menos, porque ela só mostra os 6 últimos.
- Uma foto de qualquer aviso vermelho, na hora em que aparecer.
- Os créditos do começo e do fim do dia. A diferença é só uma estimativa: pode haver uma parte grátis no mês, e o app antigo também continua sendo iniciado.
- Se der, o log do Workshop de um envio.

## Já sabemos

- O app só foi testado com um Kin simulado. Este é o primeiro teste de verdade.
- Depois de uma queda longa, pode levar até 1 hora para ele tentar de novo.
- Se você apertar Stop no segundo em que uma pergunta está falhando, ela ainda pode ser repetida uma vez. A resposta é descartada.
- Logo depois de um envio começar, a frase do Pause pode mostrar a hora errada por até 1 minuto.
- Stop logo depois de mexer na régua ou trocar o Kin: espere 2 segundos antes de fechar a tela.
- O Stop para as perguntas, mas o Kindroid continua iniciando o app a cada 15 minutos, o que gasta um pouco de créditos.

## Antes de instalar: a bateria de estresse

Roda no computador, com um Kin simulado, e nada é enviado. Vale rodar quando o relógio mudar. Não faz parte do `npm test`, precisa de Linux, do Chromium do Playwright e leva alguns minutos:

```
node v2/tests/stress/run.mjs --against <versão do git>
```

Cada parte termina em "0 wrong" quando está tudo certo. Um erro aparece com o comando que o repete, e a bateria termina com código 1. `--seed 2` sorteia outros dias. Sem `--against`, a comparação com a versão anterior fica de fora.

| Parte | O que faz |
|---|---|
| `rules` | Dias inteiros com botões apertados e falhas, comparados com as regras de `clock.md`, escritas de novo em `model.mjs`. Com `--quiet`, meses sem falha |
| `grid` | Todas as combinações de horários em volta de um quarto de hora |
| `chaos` | Tudo falha ao mesmo tempo. Depois, os envios têm que voltar em até 75 minutos |
| `fuzz` | Arquivos salvos com dados errados |
| `kill` | O app de verdade, interrompido no meio e iniciado de novo |
| `zones` | Todos os fusos horários, comparados com o comando `date` |
| `panel-day`, `panel-storm` | A tela de verdade: a virada do ano, as mudanças de horário, e botões apertados enquanto salvar falha |
| `regress` | Os mesmos dias na versão anterior. Só pode haver diferença se o relógio mudou de propósito |
| `mutants` | Quebra uma regra de cada vez e confere se a bateria percebe |

Se uma regra de `clock.md` mudar, mude também `model.mjs`, a partir do documento e não do código.
