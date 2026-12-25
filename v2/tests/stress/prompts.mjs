// Replies to closed questions: whole, in other words and signs, said twice, cut and mangled. What each field says is known
// before the reply is written. From a whole one the app must read exactly that; from a broken one that or nothing, never
// anything that the Kin did not write. And no reply, however odd or long, may take long to read.
import { APP, chance, openPart } from './part.mjs';
import { loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, replies: 300000 });
const { closedPrompt, readAnswer, readCheck } = await loadApp(part.app);
const random = chance(part.seed);
const TEXT_MAX = 300; // characters of an answer that are kept
const SLOW_MS = 2000; // on a busy computer: a usual reply takes less than one
const HUGE = 1000000;

/** Options of which no single wrong letter makes another one. */
const OPTIONS = [['yes', 'no', 'unknown'], ['low', 'medium', 'high'], ['Red', 'BLUE', 'unknown'], ['asleep', 'awake', 'dreaming', 'unknown']];
const NAMES = ['same_place', 'place', 'action', 'mood', 'upper', 'state', 'x1'];
const TEXTS = [
  'the kitchen', 'no', 'yes', 'at "home"', 'a\\b', 'line\none', 'tab\there', '{braces}', '[x]', 'comma, here,', 'it: is', 'café, 台所', '👗', "it's", '“quoted”', '}', '{', '"',
  'x'.repeat(TEXT_MAX), 'y'.repeat(TEXT_MAX + 40), 'null and void', 'unknown place', 'the "place": "x"',
];
const NOT_KNOWN = ['unknown', 'Unknown', 'unknown.', 'null', null];
const BEFORE = ['', '', '', 'Sure! ', '```json\n', '*smiles* ', 'Here it is:\n\n', '(smiles) ', 'I {smile} at you. ', '👗 ', '\n\n  ', 'My answer: '];
const AFTER = ['', '', '', '\n```', ' Anything else?', '\n\n*waits*', ' {winks}', '  ', '.'];

const same = (value) => value;
const upper = (value) => value.toUpperCase();
/** How a Kin may write an option that stands in the question. */
const WAYS = [same, same, upper, (value) => value.toLowerCase(), (value) => ` ${value} `, (value) => ({ yes: true, no: false }[value] ?? value)];

function newFields() {
  const names = NAMES.filter(() => random.is(0.5));
  return Object.fromEntries((names.length ? names : ['place']).map((name) => [name, random.is(0.5) ? 'text' : random.pick(OPTIONS)]));
}

/** One field as the Kin fills it in: what is `written`, and what it `says`, null when it is not known. */
function fill(field) {
  if (field === 'text') {
    if (random.is(0.15)) return { written: random.pick(NOT_KNOWN), says: null };
    const written = random.pick(TEXTS);
    return { written: random.is(0.1) ? `  ${written} ` : written, says: [...written].slice(0, TEXT_MAX).join('') };
  }
  const option = random.pick(field);
  return { written: random.pick(WAYS)(option), says: option === 'unknown' ? null : option };
}

const spaced = (value) => JSON.stringify(value, null, random.pick([0, 0, 0, 2]));
/** The slips that leave no doubt, by docs/modules/communication.md and its tests: a comma too many, or a real line break in a text. */
const SLIPS = [same, same, same, same, (json) => json.replace(/\}$/, ',}'), (json) => json.replace(/\\n/g, '\n')];

/** Who says it, and how: { text, says } with what each field must be read as. */
const WHOLE = {
  'as asked': ({ all, says }) => ({ text: spaced(all), says }),
  'with words around it': ({ all, says }) => ({ text: random.pick(BEFORE) + random.pick(SLIPS)(spaced(all)) + random.pick(AFTER), says }),
  'after the template': ({ all, says, fields }) => ({ text: `${closedPrompt({ title: 'Q', lines: ['Line.'], fields }).split('\n').at(-1)}\n${spaced(all)}`, says }),
  'in another order': ({ all, says }) => ({ text: spaced(Object.fromEntries(Object.entries(all).reverse())), says }),
  'with more fields': ({ all, says }) => ({ text: spaced({ note: 'x', ...all, more: { deep: 'y' }, list: [1, 2] }), says }),
  'without a field': ({ all, says }) => {
    const gone = random.pick(Object.keys(all));
    return { text: spaced(Object.fromEntries(Object.entries(all).filter(([name]) => name !== gone))), says: { ...says, [gone]: null } };
  },
  'with a field that is not filled in': ({ all, says, fields }) => {
    const name = random.pick(Object.keys(all));
    const slot = fields[name] === 'text' ? '[...]' : `[${fields[name].join('|')}]`;
    return { text: spaced({ ...all, [name]: slot }), says: { ...says, [name]: null } };
  },
  'the same twice': ({ all, says }) => ({ text: `${spaced(all)}\n${spaced(all)}`, says }),
  'with an option that is none': ({ all, says, fields }) => {
    const name = Object.keys(fields).find((one) => fields[one] !== 'text');
    return name ? { text: spaced({ ...all, [name]: random.pick(['mostly', 'yes and no', '', 7, [], {}, 'y']) }), says: { ...says, [name]: null } } : { text: spaced(all), says };
  },
  'in curly quotes': ({ all, says }) => {
    // the documents say nothing of these quotes: with a brace, a quote or a line break in a text it is left out here
    const isSimple = !/["“”{}\\\n\t]/.test(Object.values(all).join(''));
    return { text: isSimple ? JSON.stringify(all).replace(/"([^"]*)"/g, '“$1”') : spaced(all), says };
  },
};

/** A place in a text, never in the middle of a character. */
function at(text) {
  const place = random.below(text.length + 1);
  return /[\udc00-\udfff]/.test(text[place] ?? '') ? place - 1 : place;
}
/** Every way to break a reply. Then a field may only be read as what it said, or as nothing. */
const BROKEN = {
  'cut off': (text) => text.slice(0, at(text)),
  'without its beginning': (text) => text.slice(at(text)),
  'without a piece': (text) => { const from = at(text); return text.slice(0, from) + [...text.slice(from)].slice(1 + random.below(12)).join(''); },
  'with a sign too many': (text) => { const from = at(text); return text.slice(0, from) + random.pick(['"', '{', '}', ',', '\\', '[', ':', '\n', '\u0000', '“']) + text.slice(from); },
  'whole, and then cut off': (text) => `${text} ${text.slice(0, at(text))}`,
  'cut off, and then whole': (text) => `${text.slice(0, at(text))} ${text}`,
};

const DOUBLED = 'twice, with another answer';
const totals = Object.fromEntries([...Object.keys(WHOLE), ...Object.keys(BROKEN), DOUBLED].map((name) => [name, 0]));
let read = 0;
let slowest = 0;
const wrong = (name, what, text) => part.note(part.seed, `${name}: ${what}, in ${JSON.stringify(text).slice(0, 500)}`);

/** Reads a reply and measures it. */
function readIn(name, text, fields) {
  const from = performance.now();
  const answer = readAnswer(text, fields);
  readCheck(text, fields);
  const ms = performance.now() - from;
  slowest = Math.max(slowest, ms);
  if (ms > SLOW_MS) wrong(name, `it took ${Math.round(ms)} ms`, text);
  return answer;
}

/** JSON without its signs, a real line break or tab as its letter: so that a text which was read can be looked for in a reply. */
const plain = (json) => json.replace(/\n/g, 'n').replace(/\t/g, 't').replace(/[ "“”\\]/g, '');

/** Whether a reply says this option for a field, word for word: a piece that is gone may join a name to the answer of another. */
function saysOption(text, field, option) {
  const words = { yes: 'yes|true', no: 'no|false' }[option] ?? option;
  return new RegExp(`${field}["”]\\s*:\\s*["“]?\\s*(?:${words})\\s*["”,}\\n]`, 'i').test(text);
}

function newReply() {
  const fields = newFields();
  const filled = Object.entries(fields).map(([name, field]) => [name, fill(field)]);
  const [all, says] = ['written', 'says'].map((what) => Object.fromEntries(filled.map(([name, one]) => [name, one[what]])));
  return { fields, all, says };
}

function checkWhole(name, reply) {
  const { text, says } = WHOLE[name](reply);
  const answer = readIn(name, text, reply.fields);
  for (const field of Object.keys(reply.fields)) {
    const right = says[field]?.trim() ?? null;
    if (answer[field] !== right) wrong(name, `${field} is read as ${JSON.stringify(answer[field])}, right is ${JSON.stringify(right)}`, text);
    read += answer[field] !== null;
  }
}

function checkBroken(name, reply) {
  const text = BROKEN[name](random.pick(BEFORE) + spaced(reply.all) + random.pick(AFTER));
  const answer = readIn(name, text, reply.fields);
  for (const [field, kind] of Object.entries(reply.fields)) {
    const said = answer[field];
    if (said === null) continue;
    read += 1;
    const isWritten = kind === 'text' ? plain(text).includes(plain(JSON.stringify(said))) : saysOption(text, field, said);
    if (!isWritten) wrong(name, `${field} is read as ${JSON.stringify(said)}, and it said ${JSON.stringify(reply.says[field])}`, text);
  }
}

/** Two answers in one reply: choosing one of them would be a guess. */
function checkDoubled(reply) {
  const other = newReply();
  const second = Object.fromEntries(Object.entries(reply.fields).map(([name, field]) => [name, fill(field)]));
  const text = `${spaced(reply.all)} ${random.pick(['No, wait: ', '', other.all.x ?? 'or '])}${spaced(Object.fromEntries(Object.entries(second).map(([name, { written }]) => [name, written])))}`;
  const answer = readIn(DOUBLED, text, reply.fields);
  for (const field of Object.keys(reply.fields)) {
    const [one, two] = [reply.says[field], second[field].says].map((value) => value?.trim() ?? null);
    const right = one === two ? one : null;
    if (answer[field] !== right) wrong(DOUBLED, `${field} is read as ${JSON.stringify(answer[field])}, right is ${JSON.stringify(right)}`, text);
  }
}

const KINDS = Object.keys(totals);
for (let n = 0; n < part.replies; n += 1) {
  const name = KINDS[n % KINDS.length];
  const reply = newReply();
  if (name === DOUBLED) checkDoubled(reply);
  else if (name in WHOLE) checkWhole(name, reply);
  else checkBroken(name, reply);
  totals[name] += 1;
}

/** Replies made to be slow to read. */
const PIECES = [
  '{', '}', '{}', '"', '\\', ',', ', ', '{"', '{"place":', '{"place":"', '“', '{“place”:', '[', '{"a":{', '{a:', 'same ', 'same_', 'same -', '\n', '{"place":"x"}', '"place":', '{ {', '",', ',}', '\\"', '{"\\',
];
const FIELDS = { same_place: OPTIONS[0], place: 'text' };
let odd = 0;
for (const piece of PIECES) for (const end of ['', '}', '"}', '}'.repeat(2000), '{"place":"x"}']) for (const length of [2000, 4000, HUGE]) {
  readIn('made to be slow', piece.repeat(Math.ceil(length / piece.length)) + end, FIELDS);
  readIn('made to be slow', piece.repeat(Math.ceil(length / 2 / piece.length)) + '}'.repeat(length / 2) + end, FIELDS);
  odd += 2;
}
part.finish({ replies: part.replies, 'fields that were read': read, ...totals, 'replies made to be slow': odd }, { 'ms for the slowest': Math.round(slowest) });
