// The one way to install Clotheskin in Kindroid: the Workshop agent opens each file from GitHub's raw address, pinned
// to a commit, step by step in the same Workshop chat (the way that worked, Nov 2026). This script knows which files
// the app needs (it follows the imports, so a new module is never forgotten) and writes:
//   node scripts/build-install.mjs           COMO-INSTALAR.md, with <commit> to fill in (also: npm run build)
//   node scripts/build-install.mjs --check   fails if COMO-INSTALAR.md is not what this gives (npm run build:check)
//   node scripts/build-install.mjs --prompt [<commit>]   the messages ready to paste, for a pushed commit (default:
//                                            HEAD), with the expected answers and each file's size and SHA-256
//                                            (npm run install-prompt)
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule, writeOrCheck } from './lib/generated.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPO = 'Varg67/Clotheskin';
const list = (text) => text.split('\0').filter(Boolean);
const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd });
const workspace = {
  read: (path) => readFileSync(new URL(`../${path}`, import.meta.url)),
  samples: () => list(git(['ls-files', '-z', '--', 'sample']).toString('utf8')),
};

/** The prompt's raw URLs, metadata and checksums must all refer to the same immutable tree. */
function revision(commit, root) {
  return {
    read: (path) => git(['cat-file', 'blob', `${commit}:${path}`], root),
    samples: () => list(git(['ls-tree', '-rz', '--name-only', commit, '--', 'sample'], root).toString('utf8')),
  };
}

/** Follow relative runtime imports. Package and Node built-ins are resolved by the host. */
function runFiles(read, entry) {
  const seen = new Set();
  const walk = (rel) => {
    const f = posix.normalize(rel);
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of read(f).matchAll(/^import [^;]*? from '(\.[^']+)';$/gm)) walk(posix.join(posix.dirname(f), m[1]));
  };
  walk(entry);
  return [...seen];
}

/** The panel and its local assets. Source modules are already compiled into its classic script. */
function screenFiles(read, entry) {
  const refs = [...read(entry).matchAll(/(?:href|src)="([^":]+)"/g)].map((m) => posix.join(posix.dirname(entry), m[1]));
  return [entry, ...refs];
}

/** Every file Kindroid gets, in a fixed order: the manifest, the run, the screen, the App Library card's sample. */
export function installFiles(source = workspace) {
  return installation(source).files;
}

function installation(source) {
  const read = (path) => source.read(path).toString('utf8');
  const manifest = JSON.parse(read('kin.json'));
  const runEntry = /^node\s+(\S+)$/.exec(manifest.run?.entry)?.[1];
  const panel = manifest.screens?.find((screen) => screen.slot === 'panel')?.entry;
  const schedule = manifest.triggers?.find((trigger) => trigger.on === 'schedule')?.cron;
  if (!runEntry || !panel || !schedule) throw new Error('This revision does not declare a Node entry, a panel and a cron trigger.');
  const run = runFiles(read, runEntry).sort((a, b) => a.localeCompare(b));
  const screen = screenFiles(read, panel).sort((a, b) => a.localeCompare(b));
  const files = ['kin.json', 'package.json', 'package-lock.json', ...run, ...screen, ...source.samples()];
  return { files, manifest, runEntry, run, panel, schedule };
}

const raw = (commit, path) => `https://raw.githubusercontent.com/${REPO}/${commit}/${path}`;

/** The messages for the agent, in order, and what each should answer. */
function steps(commit, { files, manifest, runEntry, run, panel, schedule, version, screenEnd }) {
  return [
    { title: 'Conferir que ele lê o manifesto (sem dar a resposta no prompt)',
      message: `Open this raw GitHub file: ${raw(commit, 'kin.json')}. What are the exact values of run.timeout and the schedule trigger's cron? Only inspect the file for now.`,
      answer: `\`${manifest.run.timeout}\` e \`${schedule}\` (e o run entry \`${manifest.run.entry}\`). Outra resposta: ele está lendo outra coisa, talvez uma cópia antiga que já está no Workshop.` },
    { title: 'Seguir o motor pelos imports',
      message: `Starting from the same raw GitHub revision, open ${runEntry} and follow its local imports. Which file and function handle a manual status update? List the files you successfully opened.`,
      answer: `a função \`onAction\` em \`run/program.js\`, e os ${run.length} arquivos: ${run.map((f) => `\`${f}\``).join(', ')}.` },
    { title: 'Seguir a tela',
      message: `Open ${panel} from the same revision and follow its local scripts, stylesheets, and assets. Trace the Update status button. Which file handles the click, and what action and payload does it send to Kindroid?`,
      answer: '`screen/app.js`; a ação `update_status` com `{ kin: <id do Kin>, op: "read" }`.' },
    { title: 'Copiar para o projeto do Workshop',
      message: `Copy the existing Clotheskin app from the verified raw GitHub revision into the current Workshop project. Copy exactly these ${files.length} files, each from ${raw(commit, '<path>')}, saved at the same path, exactly as downloaded: do not rewrite, shorten or "improve" anything. Keep kin.json at the project root. Preserve existing app data, including settings.json and status.json. Keep sample files under sample/.\n\n${files.join('\n')}\n\nApply the files now. If a file fails to copy, report its path and the exact error.`,
      answer: 'que copiou os arquivos, ou o caminho e o erro exato de cada um que falhou.' },
    { title: 'Conferir a cópia, relendo do projeto do Workshop (não do GitHub)',
      message: 'Now reopen these files from the Workshop project, not from GitHub, and report: the run entry, screen entry and schedule in kin.json; the value of APP_VERSION in src/core/constants.js; and the exact last line of screen/app.js. Compare every installed file byte-for-byte with the pinned source or verify its full SHA-256 using the accompanying table. Identify any missing, mismatched or unverifiable file. Open the screen in preview only after verification. Do not start a run or ask a Kin during installation.',
      answer: `\`${manifest.run.entry}\`, \`${panel}\`, \`${schedule}\`; \`APP_VERSION\` = \`${version}\`; última linha \`${screenEnd}\`. Outra última linha: o \`screen/app.js\` foi cortado na cópia (repita o passo 4 só com ele).` },
  ];
}

function installMetadata(source) {
  const version = /^export const APP_VERSION = '([^']+)';$/m.exec(source.read('src/core/constants.js').toString('utf8'))?.[1];
  if (!version) throw new Error('The selected revision does not declare APP_VERSION in src/core/constants.js.');
  const screenEnd = source.read('screen/app.js').toString('utf8').trimEnd().split('\n').at(-1);
  return { ...installation(source), version, screenEnd };
}

function renderGuide() {
  const metadata = installMetadata(workspace);
  const { files, version } = metadata;
  const s = steps('<commit>', metadata);
  return `# Clotheskin: como instalar e atualizar no Kindroid

Este arquivo é gerado por \`npm run build\` (\`scripts/build-install.mjs\`): não edite à mão. Versão do app: **${version}**.

## O jeito que funciona

O agente do Workshop abre cada arquivo pelo endereço *raw* do GitHub, **um por vez**, no mesmo chat do Workshop, em etapas. A pasta local não fica acessível ao agente, e baixar o repositório inteiro dá 403.

O endereço aponta para um **commit**, não para um branch: assim o agente pega o motor, a tela e o manifesto da mesma versão, sem cache velho do GitHub.

- **Mensagens prontas, com o commit preenchido:** depois do push, rode \`npm run install-prompt\` (ou peça ao Claude para rodar). Ele imprime as mensagens abaixo com o commit, as respostas esperadas e o tamanho e o SHA-256 de cada arquivo.
- **À mão:** troque \`<commit>\` pelo hash completo do commit em cada mensagem.

## Os ${files.length} arquivos que o Kindroid usa

\`\`\`
${files.join('\n')}
\`\`\`

O resto do repositório (\`tests/\`, \`dev/\`, \`scripts/\`, \`docs/\`, \`tools/\`, \`prints/\`) é só para desenvolver e testar: o Kindroid não precisa. **Para atualizar, mande sempre os ${files.length} juntos**: eles dependem uns dos outros, e uma mistura de arquivos novos e velhos pode quebrar o app.

## As mensagens para o agente, em ordem

${s.map((step, i) => `### ${i + 1}. ${step.title}

\`\`\`
${step.message}
\`\`\`

**Resposta certa:** ${step.answer}`).join('\n\n')}

### 6. Testar dentro do Kindroid

1. Apps → **Waiting for you** → **Allow** (o app lê o chat, por isso espera a sua permissão).
2. Configurações do app → **Kins** → marque os Kins.
3. Abra a tela, escolha o Kin do roleplay e aperte **Update status**. Em **Settings**, no fim, aparece "Clotheskin ${version}". Se só uma parte foi atualizada, a tela mostra um aviso amarelo no topo: *"Some of Clotheskin's files are from another update… Update all the files together."*
4. A automação merece um teste próprio: aperte **Start** e deixe chegar uma leitura programada, sem apertar o botão.

## O log do Workshop

O log mostra cada pergunta ao Kin e a resposta dele. O que é normal:

| No log | Significa |
| --- | --- |
| \`Asked your Kin: [DIRECTIVE — OUT OF CHARACTER …\` | a pergunta da leitura |
| \`Your Kin said: {"location":…}\` | uma resposta certa |
| \`[DIRECTIVE — OUT OF CHARACTER] Your previous reply … could not be used\` | a primeira resposta veio em roleplay, e o app perguntou de novo |
| \`Nothing to do yet: next update around 3:27 AM.\` | o início a cada 15 minutos, sem nada para fazer (não pergunta nada ao Kin) |
| \`Automatic update is stopped.\` | o Stop está ligado |

Se a pergunta no log começar com \`You are …\` em vez de \`[DIRECTIVE …\`, o Kindroid ainda está com uma versão antiga.
`;
}

/** Render a known commit. The CLI separately checks that a fetched remote branch contains it. */
export function renderPrompt(commit, root = ROOT) {
  const source = revision(commit, root);
  const metadata = installMetadata(source);
  const sizes = metadata.files.map((f) => {
    const bytes = source.read(f);
    const text = bytes.toString('utf8');
    const checksum = createHash('sha256').update(bytes).digest('hex');
    return `| \`${f}\` | ${text.split('\n').length - (text.endsWith('\n') ? 1 : 0)} | ${[...text].length} | \`${checksum}\` |`;
  });
  return `Clotheskin ${metadata.version}, commit ${commit}: send each message in the same Workshop chat, in order, and compare the answer.

${steps(commit, metadata).map((s, i) => `===== ${i + 1}. ${s.title}\n\n${s.message}\n\n--> Resposta certa: ${s.answer}`).join('\n\n')}

===== Envie esta tabela junto com a mensagem 5 para conferir os arquivos instalados

| Arquivo | Linhas | Caracteres | SHA-256 |
| --- | --- | --- | --- |
${sizes.join('\n')}
`;
}

/** Require a fetched remote branch as evidence that the commit is available to the Workshop. */
function pushedCommit(ref) {
  const commit = git(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).toString('utf8').trim();
  const remote = git(['branch', '-r', '--contains', commit]).toString('utf8').trim();
  if (!remote) throw new Error(`${commit} is not on GitHub yet: push it first (the agent reads the files from GitHub)`);
  if (ref === 'HEAD') {
    const files = installFiles(revision(commit, ROOT));
    const dirty = git(['status', '--porcelain', '--', ...files]).toString('utf8').trim();
    if (dirty) throw new Error(`some of the app's files have changes not committed:\n${dirty}`);
  }
  return commit;
}

if (isMainModule(import.meta.url)) {
  const at = process.argv.indexOf('--prompt');
  if (at === -1) writeOrCheck('COMO-INSTALAR.md', renderGuide());
  else process.stdout.write(renderPrompt(pushedCommit(process.argv[at + 1] || 'HEAD')));
}
