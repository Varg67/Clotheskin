// Generates docs/real-kin-test-script.md, the plan for the first test with a real Kin (in Portuguese, for the person
// running it). `node scripts/build-test-script.mjs` writes it; `--check` compares (a test runs it).
import { isMainModule, writeOrCheck } from './lib/generated.mjs';
import { SCENARIOS, CARDS, STEPS, SHORTEST_INTERVAL } from './real-kin-scenarios.mjs';
import { CHAT_DAYS } from './build-manifest.mjs';

/** F1 only makes sense before the permission is given, so it is part of the setup. */
const BEFORE_ALLOW = STEPS.filter((s) => s.id === 'F1');
const LATER = STEPS.filter((s) => s.id !== 'F1');

const intro = () => `# Roteiro do primeiro teste com um Kin de verdade

Este arquivo é gerado por \`node scripts/build-test-script.mjs\`. As frases "O cartão deve mostrar" são calculadas pelo código do app a partir da resposta que um Kin bem-comportado daria, então acompanham o app.

## Antes de começar

1. **Ensaio sem tocar em nada real** (opcional, 1 minuto): \`curl -fsSO https://downloads.kinusercontent.com/workshop/kin.mjs\` e \`npm run try\`. Isso roda a execução de verdade com o \`kin\` oficial em modo simulação (\`KIN_MOCK\`) e lista cada chamada.
2. Instale o app pelo \`COMO-INSTALAR.md\` (as mensagens para o agente do Workshop, com o commit desta versão: \`npm run install-prompt\`). **Antes de dar a permissão, faça o passo F1**, logo abaixo desta lista. Depois, no Kindroid, em **Apps → Waiting for you**, clique em **Allow**. Se o app não estiver lá (a permissão já foi dada), pule o F1.
3. Nas configurações do app, em **Kins**, marque o Kin do teste (de preferência um que você conheça bem).
4. Abra o app e escolha o Kin. Em cada passo: escreva a fala no chat, deixe o Kin responder, aperte **Update status** e compare.
5. Anote tudo na tabela do final: cole a resposta do Kin (se aparecer) e as frases do cartão. Siga a ordem: as frases esperadas contam com os passos anteriores.
${BEFORE_ALLOW.map(stepSection).join('\n')}

## Três coisas que valem para todos os passos

- **O Kin vê o chat dos últimos ${CHAT_DAYS} dias** (\`chat:read:${CHAT_DAYS}\`). O cartão descreve o estado *no fim do chat recente*, então **não zera** entre um passo e outro: cada passo parte do que os anteriores deixaram. O cartão também guarda o que o Kin não repete: roupas, óculos e mochila ficam até ele dizer que tirou, mesmo num chat novo (passo S13).
- **Erro em vermelho** no cartão: aperte **Try again** uma vez e anote o texto. Anote a categoria exibida pelo Clotheskin.
- **A automação roda na nuvem do Kindroid**, não no seu PC: o Kindroid inicia o app a cada 15 minutos. Fechar o painel ou desligar o PC não para as leituras; só impede você de vê-las até reabrir.

## Passos de leitura`;

/** One reading step: what to write, what the Kin should do, and the card's sentences computed by the app's code. */
function scenarioSection(s) {
  const e = CARDS[s.id];
  const rows = [['Location', e.location], ['Pose and action', e.doing], ['Outfit', e.outfit], ...(e.hair ? [['Hair', e.hair]] : []), ...(e.makeup ? [['Makeup', e.makeup]] : [])];
  return `
### ${s.id}. ${s.title}

**Você escreve:** ${s.say}

**O Kin deve:** ${s.kinSays}

**O cartão deve mostrar** (se o Kin responder como esperado):

| Linha | Texto |
|---|---|
${rows.map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

**Confira:**
${s.checks.map((c) => `- ${c}`).join('\n')}

**Se falhar:** ${s.ifWrong}`;
}

const stepsIntro = () => `
## A noite, a automação e as falhas

Estes passos verificam o que roda sozinho e o que acontece **quando algo dá errado**. Vale em todas as falhas: **as últimas frases boas continuam no cartão** e nenhum botão fica travado.

Para a automação, use a régua em **${SHORTEST_INTERVAL}** durante o teste e volte para um intervalo maior depois: cada leitura é uma pergunta ao Kin.`;

/** One step of the night, the automation or a provoked failure. */
const stepSection = (f) => `
### ${f.id}. ${f.title}

**Como provocar:** ${f.provoke}

**O que esperar:** ${f.expectText}

**Confira:**
${f.checks.map((c) => `- ${c}`).join('\n')}

**Anote:** ${f.record}`;

const dayAndNight = () => `
## Um dia e uma noite

Faça por último, em **outro dia** que não o do passo N1, para uma noite não atrapalhar a outra.

1. De manhã, aperte **Start** e deixe a régua em **Every 30 min**. Deixe desmarcadas as opções **Tell my Kin its current look** e **Tell my Kin its dream…**.
2. Converse como num dia comum. Olhe o cartão umas três vezes, sem apertar nada: ele deve acompanhar a conversa.
3. À noite, combine a hora de acordar, dê boa noite e feche o app. **Não aperte Wake now.**
4. De manhã, depois da hora combinada e antes de escrever no chat, abra o app. Deve haver a linha **Last dream** (se o Kin sonhou), o cartão não deve mais dizer "sleeping", e "Last read" deve ter um horário da madrugada ou da manhã.
5. Dê bom dia no chat. Na leitura seguinte, o cartão deve mostrar o Kin acordado. Se ainda parecer dormindo, espere mais uma leitura.
6. Se algo estiver estranho, copie o texto do cartão e, no log do Workshop, a linha que começa com "Your Kin said" daquele horário. Ela mostra o que o Kin respondeu.
7. Se deu tudo certo, repita outra noite com as duas opções marcadas.`;

const closing = () => `
## Medidas a anotar (uma vez)

- **Tempo** entre apertar **Update status** e as frases aparecerem. Anote 3 leituras.
- **Custo** em créditos de uma leitura e de um início "sem nada a fazer", se o Kindroid mostrar.
- **Cliques repetidos:** aperte **Update status** duas vezes seguidas. Deve haver **uma** leitura só.
- **Vazamento:** depois de 5 ou 6 leituras, olhe o chat e a memória do Kin. Não deve haver JSON nem as perguntas do app. Pergunte ao Kin: "Você lembra de ter me descrito em formato de dados?". A resposta deve ser que não.
- **Celular:** abra o app também no celular, se o Kindroid mostrar o painel lá.

## Como classificar uma falha

| Tipo | Sinal | Onde corrigir |
|---|---|---|
| **A. Formato** | erro vermelho ("not valid JSON", "must be a text") | a pergunta (\`src/core/prompt.js\`) |
| **B. Interpretação** | o Kin respondeu certo no formato, mas com o fato errado (plano virou fato, lugar antigo ficou, roupa de outra pessoa) | a pergunta (\`src/core/prompt.js\`) |
| **C. App** | o Kin respondeu certo e o cartão mostrou outra coisa | a leitura da resposta (\`src/core/outfit.js\`, \`src/core/phrases.js\`) |
| **D. Plataforma** | nada acontece, erro de permissão, \`kin\` falha, a tela não carrega | \`run/kin.js\`, \`kin.json\`, \`src/screen/\` |

## Tabela de resultados

| Passo | Resultado (OK / parcial / falhou) | Tipo | Resposta de teste ou categoria do erro | Cartão (cole as frases ou o aviso) |
|---|---|---|---|---|
${[...SCENARIOS, ...STEPS].map((s) => `| ${s.id} |  |  |  |  |`).join('\n')}
`;

export function renderScript() {
  return `${[intro(), ...SCENARIOS.map(scenarioSection), stepsIntro(), ...LATER.map(stepSection), dayAndNight(), closing()].join('\n')}\n`;
}

if (isMainModule(import.meta.url)) writeOrCheck('docs/real-kin-test-script.md', renderScript());
