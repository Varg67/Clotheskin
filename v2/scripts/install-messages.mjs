// Prints the messages that install the clock in Kindroid, for a commit that is already on GitHub:
//   node v2/scripts/install-messages.mjs [commit]
// The Workshop agent opens each file from GitHub's raw address. It is a new app of its own, so v2/ is left out of the
// paths in the Workshop project.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';

const git = (...args) => execFileSync('git', args, { cwd: import.meta.dirname });

const commit = git('rev-parse', '--verify', `${process.argv[2] ?? 'HEAD'}^{commit}`).toString().trim();
if (!git('branch', '-r', '--contains', commit).toString().trim()) throw new Error(`${commit} is not on GitHub yet: push it first.`);

const source = (path) => git('cat-file', 'blob', `${commit}:v2/${path}`);
/** A file of the run and every file it imports. */
function withImports(path, found = new Set()) {
  if (found.has(path)) return found;
  found.add(path);
  for (const [, from] of source(path).toString().matchAll(/ from '(\.[^']+)';/g)) withImports(posix.join(posix.dirname(path), from), found);
  return found;
}
const FILES = ['kin.json', 'package.json', ...withImports('main.js'), 'screen/index.html', 'screen/app.js', 'screen/clock.css'];
const address = (path) => `https://raw.githubusercontent.com/Varg67/Clotheskin/${commit}/v2/${path}`;
const lastLine = source('screen/app.js').toString().trimEnd().split('\n').at(-1);
const { version } = JSON.parse(source('package.json'));
const rows = FILES.map((path) => {
  const bytes = source(path);
  return `| ${path} | ${bytes.length} | ${createHash('sha256').update(bytes).digest('hex')} |`;
});

console.log(`Clotheskin Clock ${version}, commit ${commit}
Abra um chat NOVO no Workshop: este é um app separado, não uma atualização do Clotheskin. Envie uma mensagem por vez.

===== Mensagem 1: conferir que ele lê o arquivo certo

Open this raw GitHub file: ${address('kin.json')}. What are the exact values of name, run.timeout and the schedule trigger's cron? Then look at this Workshop project, without changing it: does it already have a kin.json, and what is the name in it? Only read for now.

--> Resposta certa: Clotheskin Clock, 2m e */15 * * * *, e o projeto ainda não tem kin.json. Se ele achar o Clotheskin antigo, pare: você está no chat errado. Se achar um kin.json com outro nome, pare e me mostre a resposta.

===== Mensagem 2: copiar

Create a new, separate app in this Workshop project from the raw GitHub files below. Do not change any other app of mine: if this project already has a kin.json whose name is not Clotheskin Clock, stop, change nothing and tell me. Copy exactly these ${FILES.length} files, each to the path in the list, exactly as downloaded: do not rewrite, shorten or improve anything. kin.json goes in the project root. The addresses contain a v2 folder, the project must not.

${FILES.map((path) => `${path} <- ${address(path)}`).join('\n')}

Do not start a run and do not ask my Kin anything. If a file fails to copy, report its path and the exact error.

--> Resposta certa: copiou os ${FILES.length} arquivos.

===== Mensagem 3: conferir a cópia

Read the ${FILES.length} files again from the Workshop project, not from GitHub. Compare the size in bytes and the full SHA-256 of each with this table, and name every file that is missing or different. Also tell me the exact last line of screen/app.js. Do not repair anything by rewriting it: copy that file again from its address.

| File | Bytes | SHA-256 |
| --- | --- | --- |
${rows.join('\n')}

--> Resposta certa: os ${FILES.length} arquivos iguais, e a última linha ${lastLine}

===== Mensagem 4: enviar para a sua aprovação (só se os ${FILES.length} arquivos estiverem iguais)

If all ${FILES.length} files match, submit this project for my approval as a new, separate app named Clotheskin Clock, with exactly the permissions in kin.json. Do not update any other app, change any file, start a run or ask my Kin. Tell me whether it is waiting for my approval or already live.

--> Depois: em Apps, abra "Waiting for you", confira que o nome é Clotheskin Clock e aperte Allow. Nas configurações do app, em Kins, marque o seu Kin.`);
