# Clotheskin: como instalar e atualizar no Kindroid

Este arquivo é gerado por `npm run build` (`scripts/build-install.mjs`): não edite à mão. Versão do app: **0.7.0**.

## O jeito que funciona

O agente do Workshop abre cada arquivo pelo endereço *raw* do GitHub, **um por vez**, no mesmo chat do Workshop, em etapas. A pasta local não fica acessível ao agente, e baixar o repositório inteiro dá 403.

O endereço aponta para um **commit**, não para um branch: assim o agente pega o motor, a tela e o manifesto da mesma versão, sem cache velho do GitHub.

- **Mensagens prontas, com o commit preenchido:** depois do push, rode `npm run install-prompt` (ou peça ao Claude para rodar). Ele imprime as mensagens abaixo com o commit, as respostas esperadas e o tamanho e o SHA-256 de cada arquivo.
- **À mão:** troque `<commit>` pelo hash completo do commit em cada mensagem.

## Conversar com o agente durante a instalação

O chat do Workshop mudou (novembro de 2026), e isso deixa a instalação mais tranquila:

- **Dá para escrever a qualquer momento**, inclusive enquanto ele testa o app: ele para, lê o que você disse e continua. Não precisa apertar **Stop** e mandar de novo. Se ele começar a "melhorar" algum arquivo, escreva na hora: `Stop changing the files: copy them exactly as downloaded.`
- **Perguntas recebem resposta, sem reconstruir nem testar o app de novo.** As mensagens 1, 2, 3 e 5 abaixo são perguntas: ele responde sem mexer no app. Você também pode perguntar "is it done?" a qualquer momento.
- **Parar guarda o trabalho.** O que ele já tinha conferido fica. Diga de onde continuar, por exemplo: `Continue from step 4: copy only the files that are not in the project yet, then go on to step 5.`

## Os 28 arquivos que o Kindroid usa

```
kin.json
package.json
main.js
run/kin.js
run/program.js
src/core/constants.js
src/core/dream.js
src/core/format.js
src/core/json.js
src/core/outfit.js
src/core/phrases.js
src/core/picture-scene.js
src/core/picture.js
src/core/prompt.js
src/core/scene.js
src/core/schedule.js
src/core/sleep.js
src/core/state.js
src/core/text.js
src/core/time.js
src/core/vocabulary.js
screen/app.js
screen/assets/icon.svg
screen/index.html
screen/styles.css
screen/theme.css
sample/settings.json
sample/status.json
```

O resto do repositório (`tests/`, `dev/`, `scripts/`, `docs/`, `tools/`, `prints/`) é só para desenvolver e testar: o Kindroid não precisa. **Para atualizar, mande sempre os 28 juntos**: eles dependem uns dos outros, e uma mistura de arquivos novos e velhos pode quebrar o app.

## As mensagens para o agente, em ordem

### 1. Conferir que ele lê o manifesto (sem dar a resposta no prompt)

```
Open this raw GitHub file: https://raw.githubusercontent.com/Varg67/Clotheskin/<commit>/kin.json. What are the exact values of run.timeout and triggers[0].cron? Only inspect the file for now.
```

**Resposta certa:** `2m` e `*/15 * * * *` (e o run entry `node main.js`). Outra resposta: ele está lendo outra coisa, talvez uma cópia antiga que já está no Workshop.

### 2. Seguir o motor pelos imports

```
Starting from the same raw GitHub revision, open main.js and follow its local imports. Which file and function handle a manual status update? List the files you successfully opened.
```

**Resposta certa:** a função `onAction` em `run/program.js`, e os 19 arquivos: `main.js`, `run/kin.js`, `run/program.js`, `src/core/constants.js`, `src/core/dream.js`, `src/core/format.js`, `src/core/json.js`, `src/core/outfit.js`, `src/core/phrases.js`, `src/core/picture-scene.js`, `src/core/picture.js`, `src/core/prompt.js`, `src/core/scene.js`, `src/core/schedule.js`, `src/core/sleep.js`, `src/core/state.js`, `src/core/text.js`, `src/core/time.js`, `src/core/vocabulary.js`.

### 3. Seguir a tela

```
Open screen/index.html from the same revision and follow its local scripts, stylesheets, and assets. Trace the Update status button. Which file handles the click, and what action and payload does it send to Kindroid?
```

**Resposta certa:** `screen/app.js`; a ação `update_status` com `{ kin: <id do Kin>, op: "read" }`.

### 4. Copiar para o projeto do Workshop

```
Copy the existing Clotheskin app from the verified raw GitHub revision into the current Workshop project. Copy exactly these 28 files, each from https://raw.githubusercontent.com/Varg67/Clotheskin/<commit>/<path>, saved at the same path, exactly as downloaded: do not rewrite, shorten or "improve" anything. Keep kin.json at the project root.

kin.json
package.json
main.js
run/kin.js
run/program.js
src/core/constants.js
src/core/dream.js
src/core/format.js
src/core/json.js
src/core/outfit.js
src/core/phrases.js
src/core/picture-scene.js
src/core/picture.js
src/core/prompt.js
src/core/scene.js
src/core/schedule.js
src/core/sleep.js
src/core/state.js
src/core/text.js
src/core/time.js
src/core/vocabulary.js
screen/app.js
screen/assets/icon.svg
screen/index.html
screen/styles.css
screen/theme.css
sample/settings.json
sample/status.json

Apply the files now. If a file fails to copy, report its path and the exact error.
```

**Resposta certa:** que copiou os arquivos, ou o caminho e o erro exato de cada um que falhou.

### 5. Conferir a cópia, relendo do projeto do Workshop (não do GitHub)

```
Now reopen these files from the Workshop project, not from GitHub, and report: the run entry, screen entry and schedule in kin.json; the value of APP_VERSION in src/core/constants.js; and the exact last line of screen/app.js. Then open the screen in Workshop preview.
```

**Resposta certa:** `node main.js`, `screen/index.html`, `*/15 * * * *`; `APP_VERSION` = `0.7.0`; última linha `// end of Clotheskin screen 0.7.0`. Outra última linha: o `screen/app.js` foi cortado na cópia (repita o passo 4 só com ele).

### 6. Testar dentro do Kindroid

1. Apps → **Waiting for you** → **Allow** (o app lê o chat e faz fotos do Kin, por isso espera a sua permissão). Na lista de Apps, um ícone pequeno no Clotheskin avisa quando há uma atualização esperando; um ponto avisa que o Kin fez algo no app.
2. Configurações do app → **Kins** → marque os Kins.
3. Abra a tela, escolha o Kin do roleplay e aperte **Update status**. Em **Settings**, no fim, aparece "Clotheskin 0.7.0". Se só uma parte foi atualizada, a tela mostra um aviso amarelo no topo: *"Some of Clotheskin's files are from another update… Update all the files together."*
4. A automação merece um teste próprio: aperte **Start** e deixe chegar uma leitura programada, sem apertar o botão.
5. Em **Picture of this look**, aperte **Make a picture**: a foto aparece em menos de um minuto. Ela usa os seus *selfie credits*, só quando você aperta.

## Conferir, guardar e desfazer pela aba App

Nas configurações do app, a aba **App** tem o nome, o código (dá para ler cada arquivo, e os de texto até editar à mão), **Download** e **Undo**:

- **Antes de atualizar**, aperte **Download**: fica uma cópia da versão que funciona.
- **Para conferir a cópia sem perguntar ao agente**, abra `src/core/constants.js` (`APP_VERSION` = `0.7.0`) e o fim de `screen/app.js` (última linha `// end of Clotheskin screen 0.7.0`).
- **Se a atualização deu errado**, **Undo** volta à versão anterior. Não conserte os arquivos à mão por lá: eles dependem uns dos outros. Corrija no repositório e mande os 28 juntos de novo.

## Tamanho (App Library)

Os 28 arquivos somam **269.896 caracteres**. São eles que vão para o projeto do Workshop e que a App Library revisaria (não o repositório inteiro do GitHub, com testes e documentos). A revisão lê todo o texto do app; acima de uns 600.000 caracteres, ela é feita em partes e cobrada de quem publica (o Kindroid mostra o custo antes). Por isso nada de texto grande dentro do app: um livro ou uma lista de palavras seria buscado enquanto o app roda.

## O log do Workshop

O log mostra cada pergunta ao Kin e a resposta dele. O que é normal:

| No log | Significa |
| --- | --- |
| `Asked your Kin: [DIRECTIVE — OUT OF CHARACTER …` | a pergunta da leitura |
| `Your Kin said: {"location":…}` | uma resposta certa |
| `[DIRECTIVE — OUT OF CHARACTER] Your previous reply … could not be used` | a primeira resposta veio em roleplay, e o app perguntou de novo |
| `Nothing to do yet: next update around 3:27 AM.` | o início a cada 15 minutos, sem nada para fazer (não pergunta nada ao Kin) |
| `Automatic update is stopped.` | o Stop está ligado |
| `Picture made.` | a foto do look ficou pronta (usa *selfie credits*) |
| `The picture is still being made: …` | a foto não ficou pronta a tempo; o próximo início do app vai buscá-la |

Se a pergunta no log começar com `You are …` em vez de `[DIRECTIVE …`, o Kindroid ainda está com uma versão antiga.
