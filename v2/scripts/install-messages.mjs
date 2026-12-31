// Prints the messages that install Clotheskin 2 in Kindroid, or update it, for a commit that is already on GitHub (HEAD when
// none is given):
//   node v2/scripts/install-messages.mjs [commit]                              the first installation
//   node v2/scripts/install-messages.mjs --update <installed commit> [commit]  an update of the version that is installed
// The Workshop agent reads English; what stands behind --> and around the messages is for the person, in Portuguese.
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { addressOf, filesOf, onGitHub } from './install-files.mjs';

const { values: { update }, positionals: [name = 'HEAD'] } = parseArgs({ options: { update: { type: 'string' } }, allowPositionals: true });
const commit = onGitHub(name);
const files = filesOf(commit);
const paths = [...files.keys()];
const installed = update && onGitHub(update);
const gone = installed ? [...filesOf(installed).keys()].filter((path) => !files.has(path)) : [];
const json = (path) => JSON.parse(files.get(path).toString());
const { name: app, run, triggers: [{ cron }] } = json('kin.json');
// Kindroid changes the app whose short name it is given, so the new one must never have that of the old Clotheskin.
const SHORT_NAME = 'clotheskin-2';
const OLD_SHORT_NAME = 'clotheskin';

const EXAMPLE = 'run/kin.js'; // for the address of a path

// The checksums of these are asked and not given, so "all equal" cannot be made up. The person compares their beginnings.
const ASKED = ['main.js', 'screen/app.js'];
const BEGINNING = 8;
const sumOf = (path) => createHash('sha256').update(files.get(path)).digest('hex');
const given = paths.filter((path) => !ASKED.includes(path));

const FIRST = {
  before: `Primeira instalação. O ${app} é um app separado: o Clotheskin antigo continua instalado.
Se o ${app} já está nos seus Apps, pare aqui e peça as mensagens de atualização.

Antes da mensagem 1:
1. Abra o Clotheskin antigo e aperte Stop, para os dois não perguntarem ao Kin ao mesmo tempo. Com o Stop, ele esquece a noite e o sonho em andamento.
2. Abra um chat NOVO no Workshop.`,
  found: `e o projeto ainda não tem kin.json.
- Se o projeto já tem um kin.json com o nome ${app}, uma cópia parou no meio. Siga para a mensagem 2: ela copia tudo de novo.
- Se tem um kin.json com outro nome, é o chat errado. Não mande mais nada nele: abra um chat novo e recomece. Se acontecer de novo no chat novo, pare e me mostre.`,
  copy: `Copy ${app}, a new and separate app, into this Workshop project. If the project has a kin.json with any other name than ${app}, stop, change nothing and tell me.`,
  submit: `Then submit that commit for my approval as a new, separate app named ${app}, under a new short name such as ${SHORT_NAME}. It must not be the short name of any app I already have. If that short name already belongs to one of my apps, stop, submit nothing and tell me. If I already have another app named ${app}, stop and tell me.`,
  shortName: `Tem que ser um nome novo, como ${SHORT_NAME}.`,
  after: `2. Em Apps, abra "Waiting for you", confira que o nome é ${app} e aperte Allow.
3. Nas configurações do app, em Kins, marque o seu Kin.`,
};
const UPDATE = {
  before: `Atualização do ${app} que já está instalado. O que ele salvou continua lá.
Ela parte da versão instalada agora, a deste número:
${installed}
É o número que você guardou no fim da última instalação. Se o seu for outro, pare e me mostre.

Antes da mensagem 1: abra o MESMO chat do Workshop em que você instalou o ${app}.`,
  found: `e o projeto tem um kin.json com o nome ${app}.
- Se tem outro nome, ou se não tem kin.json, pare: este não é o chat do ${app}. Não mande a mensagem 2.`,
  copy: `Update ${app} in this Workshop project. If the project has no kin.json, or one with any other name than ${app}, stop, change nothing and tell me.`,
  submit: `Then submit that commit as a change to my existing app ${app}, under the short name it already has and based on the version in use. Before you submit, check that the app now in use under that short name is named ${app}. If it is not, stop, submit nothing and tell me. Never submit it as a new app or under a new short name. If you cannot find that app, stop and tell me. Its saved data must stay.`,
  shortName: 'Tem que ser o mesmo que você guardou na instalação.',
  after: `2. Se ele disser que espera a sua aprovação: em Apps, abra "Waiting for you", confira que o nome é ${app} e aperte Allow. Se ele disser que já está no ar (already live), não há Allow para apertar: siga para o passo 3.
3. Nas configurações do app, em Kins, confira que o seu Kin continua marcado.`,
};
const text = update ? UPDATE : FIRST;

const removal = gone.length ? `Then delete the files in this second list, if they are there. The new version no longer has them:\n\n${gone.join('\n')}\n\n` : '';
const keeping = update ? "Leave every other file as it is. The app's saved data is not in this project. Do not touch it.\n\n" : '';

console.log(`${app}, versão ${json('package.json').version}, commit ${commit}
${text.before}

Envie uma mensagem por vez e compare a resposta. Se ela for diferente e não houver instrução aqui, pare e me mostre.
Se algo parar no meio, volte ao mesmo chat e recomece da mensagem 1.

===== Mensagem 1: conferir o lugar

Only read for now, and change nothing.
1. Open this raw GitHub file: ${addressOf(commit, 'kin.json')}. What are the exact values of name, run.timeout and the schedule trigger's cron?
2. Look at this Workshop project. Does it have a kin.json, and what is the name in it?

--> Resposta certa: ${app}, ${run.timeout} e ${cron}, ${text.found}

===== Mensagem 2: copiar

${text.copy} Do not change any other app of mine.

Copy the ${paths.length} files in this list. The address of each is ${addressOf(commit, '')} followed by its path. For example, ${EXAMPLE} is at ${addressOf(commit, EXAMPLE)}. Save each in the project at that same path, without the v2 folder: kin.json goes in the project root. Copy every file exactly as downloaded, also one that is already there: do not rewrite, shorten or improve anything.

${paths.join('\n')}

${removal}${keeping}Do not start a run and do not ask my Kin anything. When you are done, tell me how many files you copied${gone.length ? ' and which ones you deleted' : ''}. If a file fails, tell me its path and the exact error.

--> Resposta certa: copiou os ${paths.length} arquivos${gone.length ? `. Dos ${gone.length} antigos da lista, ele diz quais apagou` : ''}.

===== Mensagem 3: conferir a cópia

Check the files in this Workshop project, not the ones on GitHub. Change nothing now. Run sha256sum on each file or, if it is missing, calculate the SHA-256 with Node. Never guess one.

Compare these ${given.length} files with the checksums below. Each file is equal, different, missing or not calculated. Tell me how many there are of each kind, and name every file that is not equal. If you can do neither, say so: then they are all not calculated.

Also tell me the full checksum that you calculated for ${ASKED.join(' and for ')}. I left them out of the list on purpose.

${given.map((path) => `${sumOf(path)}  ${path}`).join('\n')}

--> Resposta certa: ${given.length} arquivos iguais (equal) e nenhum dos outros tipos. E os dois códigos começam assim:
${ASKED.map((path) => `- ${path}: ${sumOf(path).slice(0, BEGINNING)}`).join('\n')}
- Se um arquivo falta (missing) ou é diferente (different), ou se um dos dois códigos começa de outro jeito, mande de novo a mensagem 2 e depois a 3. Se acontecer outra vez, pare e me mostre.
- Se ele não conseguiu calcular (not calculated), pare e me mostre. Não mande a mensagem 4.

===== Mensagem 4: enviar para a sua aprovação (só se a resposta da mensagem 3 estiver certa)

Commit all the files of this project first: only what is committed is sent. Check that nothing is left uncommitted. ${text.submit} Ask for exactly the permissions in kin.json. You may make the report that submitting needs, but do not change any of the copied files or any other app. Do not start a run and do not ask my Kin anything. Tell me the short name, and whether it is waiting for my approval or already live.

--> Depois:
1. Veja o nome curto (short name) que ele respondeu. ${text.shortName} Se for só ${OLD_SHORT_NAME}, é o do app antigo, que seria trocado por este: não aperte Allow e me mostre.
${text.after}
4. Guarde o nome curto e este número, que diz qual versão ficou instalada. A próxima atualização precisa dos dois:
${commit}`);
