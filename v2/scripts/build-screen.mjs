// Builds v2/screen/app.js: one classic script, because the Workshop frame needs one. The sources are joined in this
// order inside one function, so their top-level names must differ and their imports are only for the editor and tests.
//   node v2/scripts/build-screen.mjs          writes the file
//   node v2/scripts/build-screen.mjs --check  fails if it is out of date
// Both fail when two sources declare the same name: of two functions the script would silently keep the last one.
import { readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';

const SOURCES = [
  'core/version.js', 'core/time.js', 'core/kindroid.js', 'core/saved.js',
  'core/clock/config.js', 'core/clock/failures.js', 'core/clock/schedule.js', 'core/clock/settings.js',
  'core/clock/records.js',
  'core/connection/config.js', 'core/connection/light.js',
  'core/field.js', 'core/same.js', 'core/communication/config.js', 'core/communication/json.js', 'core/communication/ask.js',
  'core/place/place.js', 'core/place/question.js', 'core/outfit/config.js', 'core/outfit/outfit.js',
  'core/sleep/config.js', 'core/sleep/sleep.js', 'core/dream/config.js', 'core/dream/dream.js',
  'screen/config.js', 'screen/bridge.js', 'screen/view.js', 'screen/last-reply.js', 'screen/choice.js', 'screen/store.js', 'screen/times.js',
  'screen/texts.js',
  'screen/connection-texts.js', 'screen/draw.js', 'screen/light.js', 'screen/kin-file.js', 'screen/cards.js',
  'screen/dream-text.js', 'screen/sleep-card.js', 'screen/tester.js', 'screen/main.js',
];
const OUT = new URL('../screen/app.js', import.meta.url);

const homes = new Map(); // of the top-level names
const parts = SOURCES.map((path) => {
  const code = readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
    .replace(/^import\s[^;]*;\n|^\/\* global .*\n/gm, '')
    .replace(/^export (?=(async |function|const|class))/gm, '');
  if (/^\s*(import|export)\b/m.test(code)) throw new Error(`${path}: only "import { a } from" and "export function/const/class" are joined`);
  for (const [, name] of code.matchAll(/^(?:async )?(?:function\*?|const|let|var|class) ([\w$]+)/gm)) {
    if (homes.has(name)) throw new Error(`${path}: '${name}' has already been declared, in ${homes.get(name)}`);
    homes.set(name, path);
  }
  return `// --- ${path}\n${code.trim()}`;
});
const built = `// GENERATED from v2/src by v2/scripts/build-screen.mjs: do not edit.\n/* eslint-disable */\n(() => {\n'use strict';\n\n${parts.join('\n\n')}\n\nstart();\n})();\n`;

new Script(built, { filename: 'app.js' }); // only reads it, and throws a SyntaxError

if (!process.argv.includes('--check')) writeFileSync(OUT, built);
else if (readFileSync(OUT, 'utf8') !== built) {
  console.error('v2/screen/app.js is out of date: run node v2/scripts/build-screen.mjs');
  process.exit(1);
}
