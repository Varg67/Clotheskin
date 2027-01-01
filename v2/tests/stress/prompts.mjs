// Replies to closed questions: whole, in other words and signs, said twice, cut and mangled. What each field says is known
// before the reply is written. From a whole one the app must read exactly that; from a broken one that or nothing, never
// anything that the Kin did not write. And no reply, however odd or long, may take long to read. A Kin that writes its JSON
// wrong (slips.mjs) is read by the rules of second-reading.mjs: each slip alone, some at once, and then broken in every way too.
import { LEFT_OUT } from '../../src/core/field.js';
import { APP, chance, openPart } from './part.mjs';
import {
  NOT_CLEAR, NOT_KNOWN as UNKNOWN, TEXT_MAX, kept, renamed, unwrapped, waysOf, withoutRest, wrapped, wrappedAndStopped,
} from './reading.mjs';
import { secondReading, timesNamed } from './second-reading.mjs';
import { SLIPS, fits, mixed, withSlips } from './slips.mjs';
import { loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, replies: 300000 });
const { closedPrompt, readAnswer, readCheck } = await loadApp(part.app);
const random = chance(part.seed);
const SLOW_MS = 2000; // of the processor, so other work on the computer does not count: a usual reply takes less than one
const HUGE = 1000000;
const READ_MAX = 10000; // characters: no reply that is judged is longer

/** Options of which no single wrong letter makes another one. */
const OPTIONS = [['yes', 'no', 'unknown'], ['low', 'medium', 'high'], ['Red', 'BLUE', 'unknown'], ['asleep', 'awake', 'dreaming', 'unknown']];
const NAMES = ['same_place', 'place', 'action', 'mood', 'upper', 'state', 'x1', 'dreamed', 'dream']; // two begin or end like another
const TEXTS = [
  'the kitchen', 'no', 'yes', 'at "home"', 'a\\b', 'line\none', 'tab\there', '{braces}', 'comma, here,', 'it: is', 'café, 台所', '👗', "it's", '“quoted”', '}', '{', '"',
  '[a] and [b]', '[a] and [b].', 'in bed [now].', 'same as before', 'home_office', 'the [red] room', 'in bed.', 'I dreamed of a dream', 'null and void', 'unknown place', 'the "place": "x"',
];
/** Texts of all the signs that are kept, and longer ones. They take the longest to read, so few replies have one or two. */
const LONG_SHARE = 0.2;
/** Room for the fields of a reply, in signs: said twice they still are what Kindroid sends, about 1,900. More is not in the documents. */
const FIELDS_MAX = 900;
const LONG_TEXTS = [
  'x'.repeat(TEXT_MAX), 'y'.repeat(TEXT_MAX + 40), 'left and right '.repeat(24), 'left\nand right\n'.repeat(24), `${'x'.repeat(TEXT_MAX - 1)} y`, `${'x'.repeat(TEXT_MAX)} y`, '👗 '.repeat(TEXT_MAX), '👗'.repeat(TEXT_MAX + 40),
];
const NOT_KNOWN = [...UNKNOWN, 'null', null];
const BEFORE = ['', '', '', 'Sure! ', '```json\n', '*smiles* ', 'Here it is:\n\n', '(smiles) ', 'I {smile} at you. ', '👗 ', '\n\n  ', 'My answer: '];
const AFTER = ['', '', '', '\n```', ' Anything else?', '\n\n*waits*', ' {winks}', '  ', '.'];

const same = (value) => value;

function newFields() {
  const names = NAMES.filter(() => random.is(0.5));
  return Object.fromEntries((names.length ? names : ['place']).map((name) => [name, random.is(0.5) ? 'text' : random.pick(OPTIONS)]));
}

/** One field as the Kin fills it in: what is `written`, and what it `says`, null when it is not known. `isLong`: with a long text. */
function fill(field, isLong) {
  if (field === 'text') {
    if (random.is(0.15)) return { written: random.pick(NOT_KNOWN), says: null };
    const text = random.pick(isLong ? LONG_TEXTS : TEXTS);
    const written = random.pick([same, same, same, same, same, same, same, same, wrapped, wrappedAndStopped, (one) => `  ${one} `])(text);
    return { written, says: kept(unwrapped(written)) };
  }
  const option = random.pick(field);
  return { written: random.pick(waysOf(option)), says: option === 'unknown' ? null : option };
}

/** How often a reply that is broken, or said twice, has its names in another spelling. */
const ELSEWHERE = 0.3;
const named = (json) => (random.is(ELSEWHERE) ? renamed(random, json) : json);
const spaced = (value) => JSON.stringify(value, null, random.pick([0, 0, 0, 2]));
/** The slips that leave no doubt, by docs/modules/communication.md and its tests: a comma too many, or a real line break in a text. */
const HARMLESS = [same, same, same, same, (json) => json.replace(/\}$/, ',}'), (json) => json.replace(/\\n/g, '\n')];

/** Who says it, and how: { text, says } with what each field must be read as. */
const WHOLE = {
  'as asked': ({ all, says }) => ({ text: spaced(all), says }),
  'with words around it': ({ all, says }) => ({ text: random.pick(BEFORE) + random.pick(HARMLESS)(spaced(all)) + random.pick(AFTER), says }),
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
  'with its names in another spelling': ({ all, says }) => ({ text: renamed(random, spaced(all)), says }),
  'with two options, one in the explanation': ({ all, says, fields }) => {
    const name = Object.keys(fields).find((one) => fields[one] !== 'text');
    if (!name) return { text: spaced(all), says };
    const option = random.pick(fields[name]);
    const other = random.pick(fields[name].filter((one) => one !== option));
    const written = `${option}${random.pick([', ', ' (', ' - ', '—'])}${random.pick(['', 'a little ', `${option} or `])}${other} at first`;
    return { text: spaced({ ...all, [name]: written }), says: { ...says, [name]: null } };
  },
  'the same twice': ({ all, says }) => ({ text: `${spaced(all)}\n${spaced(all)}`, says }),
  'with an option that is none': ({ all, says, fields }) => {
    const name = Object.keys(fields).find((one) => fields[one] !== 'text');
    if (!name) return { text: spaced(all), says };
    return { text: spaced({ ...all, [name]: random.pick([...NOT_CLEAR, 7, [], {}]) }), says: { ...says, [name]: null } };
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
const CUT_DOUBLE = 'twice, and the other answer cut off';
/** Of a badly written reply. */
const [MIXED, BESIDE, SLIP_TWICE] = ['some slips at once', 'right and wrong form together', 'a slip, twice with another answer'];
const [LIKE_TWO, NOT_ALONE] = ['a slip, and a text that looks like two', 'inside another object, and not alone, deeper or on a line of its own'];
const EVERY_KIND = 'names and texts in quotes of every kind';
const OPEN_REPLY = 'answers to a reply that the document does not settle';
const BACKSLASH = 'replies with a field above the row that names it too';
const [EVERY_CUT, EVERY_SIGN] = ['a slip, cut off at every point', 'a slip, with one sign wrong at every point'];
const BROKEN_SLIPS = Object.fromEntries(Object.entries(BROKEN).map(([name, damage]) => [`a slip, ${name}`, damage]));
const totals = Object.fromEntries([
  ...Object.keys(WHOLE), ...Object.keys(BROKEN), DOUBLED, CUT_DOUBLE, ...Object.keys(SLIPS), MIXED,
  ...Object.keys(BROKEN_SLIPS), EVERY_CUT, EVERY_SIGN, BESIDE, SLIP_TWICE, LIKE_TWO, NOT_ALONE,
].map((name) => [name, 0]));
/** Only counted: a text that ends at a quote in it, as one wrong sign made that the end of the row or of the object, and a cut there. */
const [ONE_SIGN, ENDED_EARLY] = ['replies with one sign wrong', 'of them with a text cut short, because the row ended in it'];
/** Counted, so that a rise can be seen: a text that looks like two fields, and that second-reading.mjs reads so too. */
const EXCUSED = 'odd texts in badly written replies that are read as second-reading.mjs does';
const CUT_AS_WHOLE = 'cuts that look like a whole reply';
/** Known limits, counted too: one sign exchanged for another or two of them gone, and two texts with nothing between them. */
const [TWO_SIGNS, TWO_READ_WRONG] = ['replies with two signs wrong', 'of them with a value that was not said so'];
const [SIDE_BY_SIDE, READ_AS_ONE] = ['replies with two texts side by side', 'of them read as one'];
/** A known limit, counted too: names and texts that begin with one kind of quote and end with another. */
const [TWO_MIXED, MIXED_READ] = ['replies with a word or more between two kinds of quotes', 'of them read'];
const [ESCAPED_WITHIN, ESCAPED_LOST] = ['replies with an escaped quotation in curly quotes inside another object', 'of them not read'];
const more = {
  [ESCAPED_WITHIN]: 0, [ESCAPED_LOST]: 0,
  [TWO_MIXED]: 0, [MIXED_READ]: 0,
  [SIDE_BY_SIDE]: 0, [READ_AS_ONE]: 0,
  [ONE_SIGN]: 0, [ENDED_EARLY]: 0, [TWO_SIGNS]: 0, [TWO_READ_WRONG]: 0,
  [CUT_AS_WHOLE]: 0, [EXCUSED]: 0, 'badly written replies that the document does not settle': 0,
};
let read = 0;
let slowest = 0;
const wrong = (name, what, text) => part.note(part.seed, `${name}: ${what}, in ${JSON.stringify(text).slice(0, 500)}`);

/** A reply with every name in it as the question has them. */
const namesOf = (text) => text.replace(/\\{1,2}_/g, '_').toLowerCase();

const processorMs = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };

/** Reads a reply and measures it. */
function readIn(name, text, fields) {
  const from = processorMs();
  const answer = readAnswer(text, fields);
  const check = readCheck(text, fields);
  const ms = processorMs() - from;
  // a field that the reply names is never taken for one that was left out
  const isNamed = (field) => namesOf(text).includes(`"${field}"`) || timesNamed(text.slice(0, READ_MAX), field) > 0;
  const isOdd = (field) => check[field] !== answer[field] && (check[field] !== LEFT_OUT || isNamed(field));
  const odd = Object.keys(fields).find(isOdd);
  if (odd) wrong(name, `${odd} is read as ${JSON.stringify(answer[odd])}, and as ${JSON.stringify(check[odd])} beside a saved one`, text);
  slowest = Math.max(slowest, ms);
  if (ms > SLOW_MS) wrong(name, `it took ${Math.round(ms)} ms`, text);
  return answer;
}

/** JSON without its signs, a real line break or tab as its letter: so that a text which was read can be looked for in a reply. */
const plain = (json) => json.replace(/\n/g, 'n').replace(/\t/g, 't').replace(/\\u0000/g, '').replace(/[ "“”\\\p{Cc}]/gu, '');

/** Whether a text that was read stands in a reply, as it is or as JSON writes it. */
const isIn = (text, said) => [said, JSON.stringify(said)].some((one) => plain(text).includes(plain(one)));

/** Before a name no letter, digit or `_` may stand: `place"` is also the end of `same_place"`. */
const ALONE = '(?<![\\p{L}\\p{N}_])';
/**
 * Whether a reply says this option for a field, word for word: a piece that is gone may join a name to the answer of another. A reply
 * that is cut off may end right behind `true` or `false` without quotes.
 */
function saysOption(text, field, option) {
  const word = { yes: 'true', no: 'false' }[option];
  if (word && new RegExp(`${ALONE}${field}["”]\\s*:\\s*${word}\\s*$`, 'iu').test(namesOf(text))) return true;
  const words = { yes: 'yes|true', no: 'no|false' }[option] ?? option;
  return new RegExp(`${ALONE}${field}["”]\\s*:\\s*["“]?[\\s[]*(?:${words})(?:[\\s.\\]]*["”,}\\n]|\\s*[,(–—-])`, 'iu').test(namesOf(text));
}

/** Every field filled in once: what is written, and what it says. */
function fillAll(fields) {
  const fillWith = (long) => Object.entries(fields).map(([name, field]) => [name, fill(field, long.includes(name))]);
  const sizeOf = (filled) => [...JSON.stringify(filled.map(([name, { written }]) => [name, written]))].length;
  const long = random.is(LONG_SHARE) ? [0, 1].map(() => random.pick(Object.keys(fields))) : [];
  let filled = fillWith(long);
  if (sizeOf(filled) > FIELDS_MAX) filled = fillWith(long.slice(1));
  const [all, says] = ['written', 'says'].map((what) => Object.fromEntries(filled.map(([name, one]) => [name, one[what]])));
  return { fields, all, says };
}
const newReply = () => fillAll(newFields());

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
  const text = BROKEN[name](random.pick(BEFORE) + named(spaced(reply.all)) + random.pick(AFTER));
  const answer = readIn(name, text, reply.fields);
  read += Object.values(answer).filter((value) => value !== null).length;
  if (checkSettled(name, { text, answer, fields: reply.fields })) return;
  for (const [field, kind] of Object.entries(reply.fields)) {
    const said = answer[field];
    if (said === null) continue;
    const isWritten = kind === 'text' ? isIn(text, withoutRest(said)) : saysOption(text, field, said);
    if (!isWritten) wrong(name, `${field} is read as ${JSON.stringify(said)}, and it said ${JSON.stringify(reply.says[field])}`, text);
  }
}

/** Two answers in one reply, the second whole or cut off: choosing one of them would be a guess. */
function checkDoubled(name, reply) {
  const second = fillAll(reply.fields);
  const whole = named(spaced(second.all));
  const isCut = name === CUT_DOUBLE;
  const last = isCut ? whole.slice(0, at(whole)) : whole;
  const text = `${named(spaced(reply.all))} ${random.pick(['No, wait: ', '', 'or '])}${last}`;
  const answer = readIn(name, text, reply.fields);
  for (const field of Object.keys(reply.fields)) {
    const [one, two] = [reply.says[field], second.says[field]].map((value) => value?.trim() ?? null);
    const isSaidAgain = new RegExp(`"${field}"\\s*:`).test(namesOf(last));
    const right = isSaidAgain && one !== two ? null : one;
    const isRight = answer[field] === right || (isCut && answer[field] === null); // what is broken may cost the rest
    if (!isRight) wrong(name, `${field} is read as ${JSON.stringify(answer[field])}, right is ${JSON.stringify(right)}`, text);
  }
}

// A reply that is not quite JSON

const TEXTS_OF_SLIPS = [
  'the kitchen', 'reading "Dune" on the sofa', 'white "NASA" shirt', "Isa's room", "it's the dogs' bed", 'comma, here,', 'it: is', 'café, 台所', '“quoted”', '{braces}', 'a\\b',
  'line\none', '"home"', '[a] and [b]', 'home_office', 'in bed.', 'the end}', "rock 'n' roll", '', '{"x"} here',
];
const CAPITALS = [(word) => word, (word) => word.toUpperCase(), (word) => word[0].toUpperCase() + word.slice(1)];
/** Spaces, a comma behind the last field and capitals, that all do no harm. An answer inside another object must be right JSON. */
function formOf({ last, isWithin }) {
  const form = { comma: random.pick([',', ', ', ',\n  ']), colon: random.pick([':', ': ', ' : ']) };
  return isWithin ? form : { ...form, after: last && random.is(0.2) ? ',' : '', asWord: random.pick(CAPITALS) };
}
/** Fields filled in so that they can be written with these slips: { fields, all, says, row }, `row` the reply. */
function newSlip(slips) {
  for (;;) {
    const fields = newFields();
    const { all, says } = fillAll(fields);
    for (const name of Object.keys(fields)) {
      if (fields[name] !== 'text' || !random.is(0.7)) continue;
      all[name] = random.pick(TEXTS_OF_SLIPS);
      says[name] = all[name] === '' ? null : unwrapped(all[name]);
    }
    const entries = Object.entries(all);
    const beside = random.is(0.2) ? [['note', "it's \"x\""]] : [];
    const ordered = [...beside, ...(slips.last && random.is(0.2) ? entries.reverse() : entries)];
    const row = withSlips(ordered, slips, formOf(slips));
    if (row !== null) return { fields, all, says, row };
  }
}
const oneSlip = () => (random.is(0.5) ? random.pick(Object.values(SLIPS)) : mixed(random));

function around(row, slips) {
  for (;;) {
    const [before, after] = [random.pick(BEFORE), random.pick(AFTER)];
    if (fits(slips, before, after)) return before + row + after;
  }
}

const templateOf = (fields) => closedPrompt({ title: 'Q', lines: ['Line.'], fields }).split('\n').at(-1);

/** What must be read by second-reading.mjs, as the same answer in right JSON is read; undefined when that does not settle it. */
function bySecondReading(text, fields) {
  const { isFirst, json, isOpen } = secondReading(text, Object.keys(fields));
  if (isFirst || isOpen) return undefined;
  return json === null ? Object.fromEntries(Object.keys(fields).map((name) => [name, null])) : readAnswer(json, fields);
}

const isNothing = (answer) => Object.values(answer).every((value) => value === null);
const sameIn = (fields, one, other) => Object.keys(fields).every((name) => one[name] === other[name]);
/** What may be read in place of nothing by second-reading.mjs, or null. */
function orElseIn(text, fields) {
  const { orElse } = secondReading(text, Object.keys(fields));
  return orElse ? readAnswer(orElse, fields) : null;
}
/** Whether second-reading.mjs settles what a broken reply says. Then the `answer` must be that. */
function checkSettled(name, { text, answer, fields }) {
  const right = bySecondReading(text, fields);
  const isRight = right && [right, orElseIn(text, fields)].some((one) => one && sameIn(fields, answer, one));
  if (right && !isRight) wrong(name, `it is read as ${JSON.stringify(answer)}, right is ${JSON.stringify(right)}`, text);
  return right !== undefined;
}
const trimmed = (says) => Object.fromEntries(Object.entries(says).map(([name, value]) => [name, value?.trim() || null]));

function checkSlip(name) {
  const slips = name === MIXED ? mixed(random) : SLIPS[name];
  const { fields, says, row } = newSlip(slips);
  const text = `${random.is(0.2) ? `${templateOf(fields)}\n` : ''}${around(row, slips)}`;
  const answer = readIn(name, text, fields);
  const right = trimmed(says);
  if (!sameIn(fields, answer, right)) wrong(name, `it is read as ${JSON.stringify(answer)}, right is ${JSON.stringify(right)}`, text);
  const byRules = bySecondReading(text, fields);
  if (byRules && !sameIn(fields, byRules, right)) wrong(name, `second-reading.mjs reads ${JSON.stringify(byRules)}, and it says ${JSON.stringify(right)}`, text);
  read += Object.values(answer).filter((value) => value !== null).length;
}

/** Whether what a field of a broken reply is read as stands there. */
function isThere(text, [field, kind], said) {
  if (kind !== 'text') return new RegExp(`${ALONE}${field}["'”]?\\s*:\\s*["'“]?[\\s[]*(?:${{ yes: 'yes|true', no: 'no|false' }[said] ?? said})(?![\\p{L}\\p{N}])`, 'iu').test(namesOf(text));
  return isIn(text, withoutRest(said));
}

/** Whether a text looks like two fields in one: it names an asked field, or a colon stands behind a quote in it. */
function looksJoined(text, fields, said) {
  const isEscaped = text.includes(JSON.stringify(withoutRest(said)).slice(1, -1)); // then its quotes are no signs
  return Object.keys(fields).some((name) => timesNamed(said, name)) || (!isEscaped && /["”]\s*:/.test(said));
}

/**
 * What a field says when the whole reply is right JSON with its curly quotes made straight, or null. Then a name with a colon in one of
 * its texts is only a part of that text (docs/modules/communication.md, "Known limits").
 */
function inRightJson(text, field) {
  try {
    const value = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1).replace(/[“”]/g, '"'))[field];
    return typeof value === 'string' ? value.trim() : null;
  } catch { return null; }
}

/**
 * The field that is read wrong in a reply that the document does not settle, or undefined: what it is read as does not stand there, or
 * looks like two fields. Only the second is excused, and counted, when second-reading.mjs reads the whole reply so too: it goes through
 * the app's own reading of right JSON, where a text that the app spoils looks the same.
 */
function oddField(text, fields, answer) {
  const said = Object.entries(fields).filter(([field]) => answer[field] !== null);
  const [absent] = said.find((one) => !isThere(text, one, answer[one[0]])) ?? [];
  if (absent) return absent;
  const isJoined = (field) => looksJoined(text, fields, answer[field]) && inRightJson(text, field) !== answer[field];
  const [joined] = said.find(([field, kind]) => kind === 'text' && isJoined(field)) ?? [];
  if (!joined || !isAsRead(text, fields, answer)) return joined;
  more[EXCUSED] += 1;
  return undefined;
}

function checkBrokenSlip(name) {
  const slips = oneSlip();
  const { fields, row } = newSlip(slips);
  const text = BROKEN_SLIPS[name](around(row, slips));
  const answer = readIn(name, text, fields);
  const { isFirst } = secondReading(text, Object.keys(fields));
  if (checkSettled(name, { text, answer, fields })) return;
  more['badly written replies that the document does not settle'] += !isFirst;
  const odd = oddField(text, fields, answer);
  if (odd) wrong(name, `${odd} is read as ${JSON.stringify(answer[odd])}`, text);
}

/** Whether second-reading.mjs reads exactly this answer, also when the document does not settle whether it is read. */
function isAsRead(text, fields, answer) {
  const { json } = secondReading(text, Object.keys(fields));
  return Boolean(json) && sameIn(fields, answer, readAnswer(json, fields));
}

/** Cut at each of its signs: as long as anything of a field is missing nothing is read, and afterwards all that it says. */
function checkCuts(name, { fields, says, row }) {
  const right = trimmed(says);
  const isWhole = (cut) => /^\s*,?\s*\}*$/.test(row.slice(cut.length));
  for (let end = 0; end < row.length; end += 1) {
    const cut = row.slice(0, end);
    const answer = readIn(name, cut, fields);
    if (Object.values(answer).every((value) => value === null) || (isWhole(cut) && sameIn(fields, answer, right))) continue;
    const looksWhole = /(?:["“”]|true|false|null)\s*$/i.test(cut);
    const last = Object.keys(fields).at(-1); // the last field of the question came first: that is what the Kin wrote
    const isRight = Object.keys(fields).every((field) => [null, right[field]].includes(answer[field]));
    const isLastAlone = looksWhole && answer[last] !== null && isRight;
    if (isLastAlone || (looksWhole && isAsRead(cut, fields, answer))) more[CUT_AS_WHOLE] += 1; // a known limit
    else wrong(name, `it is read as ${JSON.stringify(answer)}, and it is cut off from ${JSON.stringify(row).slice(-60)}`, cut);
  }
}

const checkEveryCut = (name) => checkCuts(name, newSlip(oneSlip()));
/** Found with seed 23: cut off behind the first quote in its last text, and a lone brace in another, of which not all is settled. */
const CUT_BESIDE_A_BRACE = {
  fields: { place: 'text', mood: 'text', dreamed: ['yes', 'no', 'unknown'], dream: 'text' },
  says: { place: 'it: is', mood: '{', dreamed: 'yes', dream: '"home"' },
  row: '"place": "it: is",\n  "mood": "{",\n  "dreamed": "yes, true",\n  "dream": ""home""}',
};

const SIGNS = ['"', "'", '{', '}', ':', ',', 'x', ' ', '.', '\n', '\\', '“', '”', '-'];
/** Every text that has one sign less, or this one more. */
const withoutOne = (text) => [...text].map((sign, i) => text.slice(0, i) + text.slice(i + 1));
const withOne = (text, sign) => Array.from({ length: text.length + 1 }, (all, i) => text.slice(0, i) + sign + text.slice(i));

/** Whether two texts are the same but for one place: a sign wrong there, and what is left of an escape. */
function isNearly(one, other) {
  const [short, long] = [one, other].sort((a, b) => a.length - b.length);
  let [before, after] = [0, 0];
  while (before < short.length && short[before] === long[before]) before += 1;
  while (after < short.length - before && short.at(-1 - after) === long.at(-1 - after)) after += 1;
  return long.length - before - after <= 3;
}

/** The same for a text that was `found` in a reply and the one that was `written`, of which only the beginning may be kept. */
function isNearlyRead(written, found) {
  const start = withoutRest(found);
  const beginnings = start === found ? [written] : [-1, 0, 1].map((off) => written.slice(0, start.length + off));
  return beginnings.some((one) => isNearly(one, start));
}

/** One sign gone or too many, at each point: a field may only be read as what it said, with that sign wrong in its own value or not. */
function checkEverySign(name) {
  const { fields, all, row } = newSlip(oneSlip());
  const sign = random.pick(SIGNS);
  const alone = (field, value) => readAnswer(JSON.stringify({ [field]: value }), fields)[field];
  const usual = Object.fromEntries(Object.entries(all).map(([field, value]) => [field, alone(field, value)]));
  const mayBe = (field, said) => {
    const value = String(all[field]);
    if (fields[field] === 'text') return [value, value.trim(), unwrapped(value), usual[field] ?? ''].some((one) => isNearlyRead(one, said));
    return [...withoutOne(value), ...withOne(value, sign)].some((one) => alone(field, one) === said);
  };
  const oddIn = (text) => {
    const answer = readAnswer(text, fields);
    const odd = Object.keys(fields).find((field) => ![null, usual[field]].includes(answer[field]) && !mayBe(field, answer[field]));
    return odd && `${odd} is read as ${JSON.stringify(answer[odd])}, and it said ${JSON.stringify(all[odd])}`;
  };
  /** Whether each field that is not as usual is only the beginning of what it said, but for the wrong sign at its end. */
  const isBeginning = (text) => Object.entries(readAnswer(text, fields)).every(([field, said]) => (
    said === null || said === usual[field] || (fields[field] === 'text' && String(all[field]).trim().startsWith(said.slice(0, -1)))));
  for (const text of [...withoutOne(row), ...withOne(row, sign)]) {
    const odd = oddIn(text);
    more[ONE_SIGN] += 1;
    if (odd && /["'“”]\s*[}\n]/.test(text) && isBeginning(text)) more[ENDED_EARLY] += 1;
    else if (odd) wrong(name, odd, text);
  }
  const exchanged = withoutOne(row).map((one, i) => one.slice(0, i) + sign + one.slice(i));
  const doubled = row.replace(/(["”'])(\s*,\s*["'“]?\w+["'”]?\s*:)/, '$1 "mine"$2');
  if (doubled !== row) {
    more[SIDE_BY_SIDE] += 1;
    more[READ_AS_ONE] += Object.values(readAnswer(doubled, fields)).some((said) => said?.includes('mine'));
  }
  for (const text of [...exchanged, ...withoutOne(random.pick(withoutOne(row)))]) {
    more[TWO_SIGNS] += 1;
    more[TWO_READ_WRONG] += Boolean(oddIn(text));
  }
}

/**
 * Another answer in the same fields, both written badly: nothing may be read. Or one in right JSON: a bad one with names in double
 * quotes makes them all unclear, and one in another form is passed over.
 */
function checkBeside(name) {
  const slips = SLIPS[random.pick(Object.keys(SLIPS).filter((one) => one !== 'inside another object'))];
  let one;
  const isRight = ({ row: written, fields: all }) => secondReading(written, Object.keys(all)).isFirst; // it may have no quote in a text
  const hasLoneBrace = ({ all }) => Object.values(all).some((value) => /^[^{}]*[{}][^{}]*$/.test(value)); // what stands behind is in it
  do one = newSlip(slips); while (isRight(one) || hasLoneBrace(one));
  const { fields, row } = one;
  const other = fillAll(fields);
  const isTwice = name === SLIP_TWICE;
  const second = isTwice ? withSlips(Object.entries(other.all), slips) : JSON.stringify(other.all);
  if (second === null) return;
  const text = (random.is(0.5) ? [row, second] : [second, row]).join(random.pick(['\n', '\nNo, wait:\n']));
  const answer = readIn(name, text, fields);
  const right = isTwice || slips.names === '"' ? Object.fromEntries(Object.keys(fields).map((field) => [field, null])) : trimmed(other.says);
  if (!sameIn(fields, answer, right)) wrong(name, `it is read as ${JSON.stringify(answer)}, right is ${JSON.stringify(right)}`, text);
}

/** Texts of which nobody can tell whether they are one, by the document: with ` in place of the quotes of the row. */
const LIKE_TWO_TEXTS = ['reading `Dune`, on the sofa', 'a sign that says: `open`', 'the `NASA`: a shirt', '`Dune` chapter: two', 'a 5" heel'];
/** Nothing may be read: of a text that looks like two, of an answer in an object with more in it, and of a line below an open brace. */
function checkNothing(name) {
  const { fields, all } = newSlip(SLIPS['quotes in the texts']);
  let text = random.pick([
    () => JSON.stringify({ answer: all, more: 'x' }), () => JSON.stringify({ more: { answer: all } }), () => `{ well,\n${JSON.stringify(all).slice(1, -1)}`,
  ])();
  if (name === LIKE_TWO) {
    const slips = SLIPS[random.pick(['quotes in the texts', 'single quotes'])];
    const odd = random.pick(LIKE_TWO_TEXTS).replaceAll('`', slips.texts);
    text = withSlips(Object.entries({ ...all, [random.pick(Object.keys(fields))]: odd }), slips, { isCareless: true });
  }
  const answer = readIn(name, around(text, SLIPS['single quotes']), fields);
  const isRead = Object.values(answer).some((value) => value !== null);
  if (isRead) wrong(name, `it is read as ${JSON.stringify(answer)}, and nothing may be read`, text);
}

const CHECKS = {
  [EVERY_CUT]: checkEveryCut, [EVERY_SIGN]: checkEverySign,
  [BESIDE]: checkBeside, [SLIP_TWICE]: checkBeside, [LIKE_TWO]: checkNothing, [NOT_ALONE]: checkNothing,
};
/** The check of a badly written reply, or undefined for the others. */
function checkOfSlips(name) {
  if (name in BROKEN_SLIPS) return checkBrokenSlip;
  return CHECKS[name] ?? (name in SLIPS || name === MIXED ? checkSlip : undefined);
}

// Quotes of every kind around a name or a text: "the same kind at both ends"

const KINDS_OF_QUOTES = ['"', "'", '“”', '‘’'];
const PAIRS = [...KINDS_OF_QUOTES.join('')].flatMap((one, i, signs) => signs.map((other) => [one, other]));
const isOneKind = ([one, other]) => KINDS_OF_QUOTES.some((kind) => kind.includes(one) && kind.includes(other));
/** The quotes of the names and of the texts. */
const QUOTED_AS = [['"', '"'], ['', '"'], ["'", "'"], ['“', '“'], ['', '”']];
const FORMS = PAIRS.flatMap((pair) => QUOTED_AS.map((quotedAs) => ({ pair, quotedAs })));
const FIELDS_OF_ROW = { place: 'text', action: 'text', asleep: ['yes', 'no', 'unknown'] };
/** What a row says: the second with an escaped quotation, that makes the count of the straight quotes even beside a lone one. */
const SAID_IN_ROWS = [{ place: 'sofa', action: 'rest', asleep: 'no' }, { place: 'sofa', action: 'reading "Dune" now', asleep: 'yes' }];
/** Found with seed 670001: a piece was gone, so that a text opens with a curly quote and closes with a straight one. */
const FOUND = {
  text: '{"answer":{"place": "RED", "action": "white \\"NASA\\" shirt", "mood": " BLUE ", "state": "no- in bed", "x1": ”].", "dream": "high."}}',
  says: { place: 'RED', action: 'white "NASA" shirt', mood: 'BLUE', state: 'no- in bed', dream: 'high.' },
};

/** The words of a row as they are written, the names of the fields each with its text behind it. */
const wordsOf = (says) => Object.entries(says).flat().map((word) => word.replaceAll('"', '\\"'));
/** Every choice of one of the six places or more. */
const SOME_PLACES = Array.from({ length: 6 }, (_, i) => i)
  .reduce((all, i) => [...all, ...all.map((places) => [...places, i])], [[]]).filter((places) => places.length > 0);

/** A row in which only the words at these places have this pair of quotes. `isTurned`: every other one the other way round. */
function rowWith({ pair, quotedAs, places, says, isTurned }) {
  const pairAt = (i) => (isTurned && places.indexOf(i) % 2 ? pair.toReversed() : pair);
  const quoted = wordsOf(says).map((word, i) => (places.includes(i) ? pairAt(i) : [quotedAs[i % 2], quotedAs[i % 2]]).join(word));
  return quoted.reduce((row, word, i) => `${row}${i % 2 ? ': ' : ', '}${word}`);
}

/**
 * Between two signs of one kind it is read, as second-reading.mjs does. An answer inside another object must be right JSON. A known
 * limit, only counted: there an escaped quotation in curly quotes costs the reply.
 */
function checkOneKind(text, says, isWithin) {
  const answer = readIn(EVERY_KIND, text, FIELDS_OF_ROW);
  if (isWithin && /[“”][^"“”]*\\"/.test(text)) {
    more[ESCAPED_WITHIN] += 1;
    more[ESCAPED_LOST] += isNothing(answer);
    if (isNothing(answer)) return;
  }
  checkSettled(EVERY_KIND, { text, answer, fields: FIELDS_OF_ROW });
  if (isWithin || sameIn(FIELDS_OF_ROW, answer, says)) return;
  wrong(EVERY_KIND, `it is read as ${JSON.stringify(answer)}, right is ${JSON.stringify(says)}`, text);
}

const isRightJson = (text) => { try { return typeof JSON.parse(text) === 'object'; } catch { return false; } };
/**
 * Between two kinds: nothing, or what it says when every quote made straight gives right JSON. `isAlone`: it is one word, and
 * second-reading.mjs settles it. Two may look like one text with quotes in it.
 */
function checkTwoKinds(text, { fields, says, isAlone }) {
  const answer = readIn(EVERY_KIND, text, fields);
  const mayBeRead = isRightJson(text.replace(/[“”]/g, '"'));
  const isRight = (one) => (mayBeRead ? sameIn(fields, one, says) : isNothing(one));
  more[TWO_MIXED] += 1;
  more[MIXED_READ] += !isNothing(answer);
  const right = `right is nothing${mayBeRead ? ` or ${JSON.stringify(says)}` : ''}`;
  if (!isNothing(answer) && !isRight(answer)) wrong(EVERY_KIND, `it is read as ${JSON.stringify(answer)}, ${right}`, text);
  const [byRules, orElse] = [bySecondReading(text, fields), orElseIn(text, fields)];
  const isAsRuled = (byRules ? isNothing(byRules) : !mayBeRead && !isAlone) && (orElse ? isRight(orElse) : !mayBeRead);
  if (!isAsRuled) wrong(EVERY_KIND, `second-reading.mjs reads ${JSON.stringify(byRules)} or ${JSON.stringify(orElse)}, ${right}`, text);
}

/** Every pair of quotes around the names and texts of a row, in every form of it. How many replies that were. */
function checkKindsOfQuotes(says) {
  let count = 0;
  for (const { pair, quotedAs } of FORMS) for (const places of SOME_PLACES) {
    const isStraightOrCurly = /^["“”]+$/.test(pair.join('')); // of the others two words are enough
    const isOne = isOneKind(pair);
    if (places.length > (isOne ? 1 : isStraightOrCurly ? places.length : 2)) continue;
    for (const isTurned of places.length > 1 ? [false, true] : [false]) {
      const row = rowWith({ pair, quotedAs, places, says, isTurned });
      const [alone, within] = [`{${row}}`, `{"answer":{${row}}}`];
      const how = { fields: FIELDS_OF_ROW, says, isAlone: places.length === 1 };
      if (isOne) [alone, within].forEach((text) => checkOneKind(text, says, text === within));
      else [alone, within, row].forEach((text) => checkTwoKinds(text, how));
      count += isOne ? 2 : 3;
    }
  }
  return count;
}
function checkQuotes() {
  checkTwoKinds(FOUND.text, { says: FOUND.says, fields: Object.fromEntries(Object.keys(FOUND.says).map((name) => [name, 'text'])), isAlone: true });
  for (const place of ['the “sofa', 'the sofa”']) { // a sign of another kind inside a text ends nothing
    const says = { ...SAID_IN_ROWS[0], place };
    [says, { answer: says }].forEach((reply) => checkOneKind(JSON.stringify(reply), says, false));
  }
  const says = { ...SAID_IN_ROWS[0], place: '“}sofa”' }; // found with seed 20261230: with straight quotes the object would end in this text
  checkOneKind(JSON.stringify(says).slice(0, -1), says, false);
  return SAID_IN_ROWS.reduce((count, one) => count + checkKindsOfQuotes(one), 6);
}

/** A field that the row below names too. With a backslash right before its name it does not count, a known limit. Else nothing is read. */
const BACKSLASHED = [['\\place', true], ['"\\place"', true], ['place', false], ['"place"', false], ['\\"place"', false]];

/** With quotes round the names of the row and without, with its last brace and without. How many replies that were. */
function checkBackslashes() {
  const says = SAID_IN_ROWS[0];
  let count = 0;
  for (const [name, isRead] of BACKSLASHED) for (const quote of ['"', '']) for (const end of ['}', '']) {
    const text = `${name}: "home",\n${rowWith({ pair: ['"', '"'], quotedAs: [quote, '"'], places: [], says })}${end}`;
    const right = isRead ? says : Object.fromEntries(Object.keys(says).map((field) => [field, null]));
    const [answer, byRules] = [readIn(BACKSLASH, text, FIELDS_OF_ROW), bySecondReading(text, FIELDS_OF_ROW)];
    const isRight = [answer, byRules].every((one) => one && sameIn(FIELDS_OF_ROW, one, right));
    if (!isRight) wrong(BACKSLASH, `right is ${JSON.stringify(right)}, not ${JSON.stringify(answer)}, or ${JSON.stringify(byRules)} by second-reading.mjs`, text);
    count += 1;
  }
  return count;
}

checkCuts(EVERY_CUT, CUT_BESIDE_A_BRACE);
/** Not settled for the words before them, and right as they stand there. */
const NOT_SETTLED = [
  { // found with seed 900001: a colon too many behind a straight quote in a curly text
    text: 'I {smile} at you. {“place” : “YES, as always.”,\n  “action” : “reading "Dune" :on the sofa”,\n  “dreamed” : “[awake]”,\n  “dream” : “dreaming, just resting”',
    says: { place: 'YES, as always.', action: 'reading "Dune" :on the sofa', dreamed: 'awake', dream: 'dreaming, just resting' },
  },
  { // a text that names a field that was not asked
    text: `I {smile} at you. {'note': “it's "x"”, 'mood': “unknown place:”, 'x1': “it's the dogs' bed”}`,
    says: { mood: 'unknown place:', x1: "it's the dogs' bed" },
  },
];

/** Found with seed 64: cut off right behind the last value, that has no quotes. With each other end nothing is read. */
const CUT_BEHIND_TRUE = {
  fields: { same_place: 'text', place: 'text', state: 'text', x1: OPTIONS[1], dream: OPTIONS[0] },
  text: 'I {smile} at you. {\n  "same\\_place": "[“quoted”].",\n  "place": "[unknown].",\n  "state": "  👗 ",\n  "x1": "low - in bed",\n  "dream": ',
  says: { same_place: '“quoted”', place: null, state: '👗', x1: 'low', dream: 'yes' },
};
function checkCutBehindTrue() {
  const { fields, text, says } = CUT_BEHIND_TRUE;
  const isRight = sameIn(fields, readIn(OPEN_REPLY, `${text}true`, fields), says) && saysOption(`${text}true`, 'dream', 'yes');
  if (!isRight) wrong(OPEN_REPLY, 'its last value is not taken for a whole one', `${text}true`);
  const others = ['tru', '"yes', 'true,', 'true x'].map((end) => text + end);
  for (const other of others) {
    const answer = readIn(OPEN_REPLY, other, fields);
    if (Object.values(answer).some((value) => value !== null)) wrong(OPEN_REPLY, `it is read as ${JSON.stringify(answer)}`, other);
  }
  return 1 + others.length;
}

/** The answer that such a reply gives is no error, and a text that does not stand there is one in each of its fields. */
function checkNotSettled() {
  let count = 0;
  for (const { text, says } of NOT_SETTLED) {
    const fields = Object.fromEntries(Object.keys(says).map((field) => [field, 'text']));
    const answer = readIn(OPEN_REPLY, text, fields);
    if (bySecondReading(text, fields)) wrong(OPEN_REPLY, 'second-reading.mjs settles it', text);
    if (!sameIn(fields, answer, says) || oddField(text, fields, answer)) wrong(OPEN_REPLY, `it is read as ${JSON.stringify(answer)}`, text);
    const spoiled = Object.keys(says).filter((field) => oddField(text, fields, { ...says, [field]: 'the garden' }) !== field);
    if (spoiled.length) wrong(OPEN_REPLY, `nobody notices another text in ${spoiled}`, text);
    count += 1 + Object.keys(says).length;
  }
  return count;
}

const KINDS = Object.keys(totals);
for (let n = 0; n < part.replies; n += 1) {
  const name = KINDS[n % KINDS.length];
  const check = checkOfSlips(name);
  totals[name] += 1;
  if (check) { check(name); continue; }
  const reply = newReply();
  if ([DOUBLED, CUT_DOUBLE].includes(name)) checkDoubled(name, reply);
  else if (name in WHOLE) checkWhole(name, reply);
  else checkBroken(name, reply);
}

/** Replies made to be slow to read. */
const PIECES = [
  '{', '}', '{}', '"', '\\', ',', ', ', '{"', '{"place":', '{"place":"', '“', '{“place”:', '[', '{"a":{', '{a:', 'same ', 'same_', 'same -', '\n', '{"place":"x"}', '"place":', '{ {', '",', ',}', '\\"', '{"\\',
  "{'place':'", "',", "'", '{place:', "{'place':'x',", 'place:', "',place:", '" ', '"x":"', "',a:'", '{"answer":', '\n"place":"', '```',
];
const FIELDS = { same_place: OPTIONS[0], place: 'text' };
let slowOnes = 0;
for (const piece of PIECES) for (const end of ['', '}', '"}', '}'.repeat(2000), '{"place":"x"}']) for (const length of [2000, 4000, HUGE]) {
  readIn('made to be slow', piece.repeat(Math.ceil(length / piece.length)) + end, FIELDS);
  readIn('made to be slow', piece.repeat(Math.ceil(length / 2 / piece.length)) + '}'.repeat(length / 2) + end, FIELDS);
  slowOnes += 2;
}
part.finish({ replies: part.replies, 'fields that were read': read, ...totals, [EVERY_KIND]: checkQuotes(), [BACKSLASH]: checkBackslashes(), [OPEN_REPLY]: checkNotSettled() + checkCutBehindTrue(), 'replies made to be slow': slowOnes }, { ...more, 'ms for the slowest': Math.round(slowest) });
