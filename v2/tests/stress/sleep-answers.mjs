// The replies to the questions about the sleep, its hour and its dream, in every form that a model may give them: with words around the
// JSON, slips in it, fields in another order, said twice, cut off or with letters lost. A reply in good form must be read as it was
// meant. One that is damaged may also count as no clear answer, but never as another one.
import { MINUTE, QUARTER } from './model.mjs';
import { HOUR } from './notes-model.mjs';
import { APP, chance, openPart } from './part.mjs';
import { DREAMT, UNKNOWN, dreamOf, dreamText, isLeftOut, isReply } from './dream-model.mjs';
import { dreamAnswer, meansIn } from './dreams.mjs';
import { HABITS, renamed } from './reading.mjs';
import { NOTHING_WRONG, SleepLife, scripted } from './sleep-life.mjs';
import { SLIP_NAMES, SOME_SLIPS, fits, inSlip } from './slips.mjs';
import { DREAMING, NO, PLACE, SLEEP_FILE, UNCLEAR, WAKING, YES, sleepFile } from './sleep-model.mjs';
import { NO_HOURS, WRITTEN } from './sleeper.mjs';
import { KINS, PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 400, days: 1 });
const app = await loadApp(part.app);
const [{ id: KIN }] = KINS;
const DAY = Date.parse('2026-06-01T00:00:00Z');
const REFUSED = 12000; // characters: more than the app reads of a reply

const SLIPPED = 'of these in badly written JSON';
const totals = { sends: 0, 'hours of the list, each once': 0, 'replies in good form': 0, 'hours in good form': 0, 'dreams in good form': 0, [SLIPPED]: 0, 'damaged replies': 0, 'damaged names': 0, 'dreams told twice': 0, 'of them understood': 0, 'of them not': 0 };

const inCurly = (value) => JSON.stringify(value).replaceAll('"', (quote, at) => (at % 2 ? '“' : '”'));
/** The JSON as text, in one of the ways that all mean the same. */
const FORMS = [
  JSON.stringify, JSON.stringify, (value) => JSON.stringify(value, null, 2), (value) => JSON.stringify(value).replace(/}$/, ',}'),
  inCurly, (value) => JSON.stringify(value).replaceAll(',"', ' ,\n\t"').replaceAll('":', '" : '),
];
/** Signs that curly quotes around a text leave in doubt. */
const hasOwnSigns = (value) => typeof value === 'string' && /["“”{}]/.test(value);
const formsOf = (fields) => (Object.values(fields).some(hasOwnSigns) ? FORMS.filter((write) => write !== inCurly) : FORMS);
const AROUND = [
  (text) => text, (text) => text, (text) => `Sure! ${text}`, (text) => `\`\`\`json\n${text}\n\`\`\``, (text) => `*yawns, {half asleep}* ${text} Good night!`,
  (text) => `${text}\n${text}`, // the same again
  (text) => `${text}\n${'z'.repeat(REFUSED)}`, (text) => `Is it yes or no? ${PRIVATE} yes. ${text}`,
];
const SIGNS = ['"', '{', '}', ',', ':', '\\', '\n', '[', ']', ' ', '\u0000'];
/**
 * What must not hold a piece of the text itself: a letter is lost, a sign or a letter too many, or it is cut. `end`: where a value
 * ends. A letter there makes another word of its last one, so that "true, no" would be a yes.
 */
const DAMAGES = [
  (random, text, { spots }) => { const at = random.pick(spots); return text.slice(0, at) + text.slice(at + 1); },
  (random, text, { spots, ends }) => { const at = random.pick(spots); return text.slice(0, at) + random.pick(ends.includes(at) ? SIGNS : [...SIGNS, 'e']) + text.slice(at); },
  (random, text) => text.slice(0, random.below(text.length)),
  (random, text) => text.slice(random.below(text.length)),
];

/** Two answers in one reply are none. `text` holds the first. */
const withAnother = (text, fields, other) => ({ text: `${text} ${JSON.stringify({ ...fields, ...other })}`, isTwice: true });

const BESIDE_SLIPS = [['', ''], ['Sure! ', ''], ['Here it is:\n', '\nGood night!'], ['```json\n', '\n```'], ['*yawns, {half asleep}* ', ' Good night!']];
/** The reply of a Kin that writes its JSON wrong, as { text, isGood }, or null when these fields cannot be written so. */
function slipped(random, fields, { kept, isFragile }) {
  const { text, slips } = inSlip(random, random.pick([...SLIP_NAMES, SOME_SLIPS]), { said: fields, last: Object.keys(fields).at(-1) });
  if (!slips) return null;
  const [before, after] = random.pick(BESIDE_SLIPS.filter((words) => fits(slips, ...words)));
  if (isFragile || random.is(0.5)) {
    totals[SLIPPED] += 1;
    return { text: before + text + after, isGood: true };
  }
  totals['damaged replies'] += 1;
  return { text: random.pick(DAMAGES)(random, text, spotsIn(text, kept)) ?? text, isGood: false };
}

/**
 * A reply as { text, isGood, isTwice }. `kept`: what no damage may change, as spotsIn() takes it. `other` holds
 * another value, that a second JSON may say: only beside a clear one. `isFragile`: damage could make another value of it, so there is none.
 */
function written(random, fields, { kept, other, isFragile = false }) {
  const badly = random.is(0.3) && slipped(random, fields, { kept, isFragile });
  if (badly) return badly;
  const entries = Object.entries(fields);
  const ordered = Object.fromEntries(random.is(0.3) ? entries.reverse() : entries);
  const form = random.pick(formsOf(fields))(ordered);
  const text = random.is(0.2) ? renamed(random, form) : form;
  if (isFragile || random.is(0.5)) return { text: random.pick(AROUND)(text), isGood: true };
  totals['damaged replies'] += 1;
  if (other && random.is(0.2)) return withAnother(text, fields, other);
  let damaged = text;
  for (let n = 1 + random.below(3); n > 0; n -= 1) damaged = random.pick(DAMAGES)(random, damaged, spotsIn(damaged, kept)) ?? damaged;
  return { text: damaged, isGood: false };
}

/** Where a value stands in a text, as [{ from, end }]: also inside another one. */
function placesOf(text, value) {
  const inJson = typeof value === 'string' ? JSON.stringify(value).slice(1, -1) : '';
  if (!inJson) return [];
  const places = [];
  for (let from = text.indexOf(inJson); from >= 0; from = text.indexOf(inJson, from + 1)) places.push({ from, end: from + inJson.length });
  return places;
}
/**
 * Where a letter may change without making another value of these: not in one itself. A sign may stand behind one of the `words`, at
 * one of the `ends`. Behind one of the `texts` it would be a part of it.
 */
function spotsIn(text, { words = [], texts = [] }) {
  const [wordsAt, textsAt] = [words, texts].map((values) => values.flatMap((value) => placesOf(text, value)));
  const isFree = (i) => wordsAt.every(({ from, end }) => i < from || i >= end) && textsAt.every(({ from, end }) => i < from || i > end);
  return { ends: wordsAt.map(({ end }) => end), spots: Array.from({ length: text.length + 1 }, (_, i) => i).filter(isFree) };
}

const twoDigits = (n) => String(n).padStart(2, '0');
/** Around midnight and noon, where AM and PM go wrong. */
const AROUND_TWELVE = ['12:00 AM', '12:30 AM', '12:00 PM', '12:30 PM', '00:30 AM', '00:00', '12:00', '11:59 PM', '13:00 PM', '12 AM', '12 p.m.', '13 PM', '0 AM'];
const HALVES = [' AM', ' PM', 'am', 'PM', ' a.m.', 'p.m.', ' a. m.', ' p. m.'];

function hourOf(random) {
  if (random.is(0.3)) return random.pick(NO_HOURS);
  if (random.is(0.2)) return random.pick(AROUND_TWELVE);
  const [hour, minute] = [random.below(24), random.below(60)].map(twoDigits);
  if (random.is(0.1)) return `${random.pick([hour, String(Number(hour))])}${random.pick(HALVES)}`; // without minutes
  const time = random.pick([`${hour}:${minute}`, `${hour}:${minute}`, `${hour}h${minute}`, `${hour}H${minute}`, `${hour}:${minute}h`, `${hour}:${minute}:59`]);
  const clock = `${time}${random.is(0.4) ? random.pick(HALVES) : ''}`;
  return random.pick([clock, clock, ` ${clock} `, clock.endsWith('.') ? clock : `${clock}.`, `[${clock}]`, `[${clock}].`, `about ${clock}`, `${clock} (alarm)`, `${clock} (${hour}:${minute})`]);
}

/** A reply about the sleep, with what it `means`: a list when it is damaged. */
function aboutSleep(random) {
  const means = random.pick([YES, YES, NO, UNCLEAR]);
  const value = random.pick(WRITTEN[means]);
  const other = means !== UNCLEAR && { asleep: means === YES ? 'no' : 'yes' };
  const { text, isGood, isTwice } = written(random, { place: 'unknown', action: 'unknown', asleep: value }, { kept: { words: [value] }, other });
  if (isGood) totals['replies in good form'] += 1;
  if (isTwice) return { text, means: UNCLEAR };
  return { text, means: isGood ? means : [means, UNCLEAR] };
}

/** A reply about the hour, with the `hours` that it may mean. */
function aboutHour(random) {
  const hour = hourOf(random);
  const other = !NO_HOURS.includes(hour) && { wake_at: hour === '12:34' ? '12:35' : '12:34' };
  const { text, isGood, isTwice } = written(random, { wake_at: hour }, { kept: { words: [hour] }, other });
  if (isGood) totals['hours in good form'] += 1;
  if (isTwice) return { text, hours: [undefined] };
  return { text, hours: isGood ? [hour] : [hour, undefined] };
}

/** A dream that has a quote of its own, at which damage could end it, or an empty one, that any sign would fill. */
const isEasilyChanged = (dream) => typeof dream === 'string' && /^$|["'“”]/.test(dream);
const [NOT_TOLD, NO_REPLY] = [dreamOf(UNKNOWN, null), null];
/** The name of the field `dreamed` with a sign too many: right JSON, in which that field is named and says nothing. */
const ODD_NAMES = ['dream-ed', 'dr eamed', ',dreamed', 'dreamed?', 'Dream - Ed', 'd.r.e.a.m.e.d', '(dreamed)', 'dream_ed'];
/** The same without one of its quotes: no JSON, so nothing is read. */
const TORN_NAMES = [',dreamed"', 'dreamed"', '"dreamed'];
/** A dream beside such a name, or behind what is left of an answer with it: whatever stands in that field, the dream is not told. */
function besideOddName(random, { dreamed = 'no', dream }) {
  totals['damaged names'] += 1;
  const [said, told] = [JSON.stringify(dreamed), JSON.stringify({ dream })];
  const row = (name) => `{${name}:${said}${told === '{}' ? '}' : `,${told.slice(1)}`}`;
  const beside = isReply({ dream }) ? NOT_TOLD : NO_REPLY;
  return random.pick([
    () => ({ text: row(JSON.stringify(random.pick(ODD_NAMES))), dreams: [beside] }),
    () => ({ text: `${random.pick([',dreamed"', 'dreamed"'])}:${said}}\n${told}`, dreams: [beside] }),
    () => ({ text: `${random.pick(['"dreamed"', '“dreamed”', '“Dream-ed”'])} ${dreamed}\n${told}`, dreams: [beside] }), // without a colon
    () => ({ text: row(random.pick(TORN_NAMES)), dreams: [NO_REPLY] }),
  ])();
}

/** A dream that is told twice. Two texts are the same only letter for letter, and `dreamed` knows its value in two spellings. */
function toldTwice(random) {
  totals['dreams told twice'] += 1;
  const dream = `${PRIVATE} fell`;
  const other = random.pick([dream, `${dream}.`, `${PRIVATE} Fell`, 'none']);
  const [first, second] = random.pick([[undefined, undefined], ['yes', 'yes'], ['yes', 'Yes.'], ['yes', undefined], ['yes', 'no']]);
  const text = [{ dreamed: first, dream }, { dreamed: second, dream: other }].map((fields) => JSON.stringify(fields)).join(random.pick(['\n', ' or ']));
  const isOneDream = other === dream;
  if (second === 'no') return { text, dreams: [isOneDream ? NOT_TOLD : NO_REPLY] };
  return { text, dreams: [isOneDream ? dreamOf(DREAMT, dream) : first ? NOT_TOLD : NO_REPLY] };
}

/** A reply about the dream, with the `dreams` that it may mean. */
function aboutDream(random) {
  const { fields, means } = dreamAnswer(random, HABITS.mixed);
  const { dreamed, dream } = fields;
  if (random.is(0.1)) return besideOddName(random, fields);
  if (random.is(0.05)) return toldTwice(random);
  const kept = { words: [dreamed], texts: [dream] };
  const other = ![undefined, UNKNOWN].includes(means?.said) && dreamed !== undefined && { dreamed: means.said === DREAMT ? 'no' : 'yes' };
  const { text, isGood, isTwice } = written(random, fields, { kept, other, isFragile: isEasilyChanged(dream) });
  if (isGood) totals['dreams in good form'] += 1;
  if (isTwice) return { text, dreams: [isReply({ dream }) ? NOT_TOLD : NO_REPLY] };
  // without the name of the field what the Kin wrote counts
  if (isGood) return { text, dreams: [meansIn(text, { fields, means })] };
  return { text, dreams: [means, NOT_TOLD, NO_REPLY, ...(isLeftOut(text) ? [dreamOf(DREAMT, dreamText(dream))] : [])] };
}

/** The file with a sleep that is over since a while, of which no dream is asked yet. */
function sleptBefore(random, slot) {
  const until = slot - random.below(12) * QUARTER;
  const about = { isAsleep: false, status: 'confirmed', checkedAt: until, wakeAt: null, wakeQuestions: 1, isOutfitAsked: true, dream: null, dreamQuestions: 0, earlierDream: null };
  return sleepFile({ [KIN]: { ...about, since: until - 3 * HOUR - random.below(20) * QUARTER, until } });
}

function lifeOf(seed, random) {
  const wrong = (what) => part.note(seed, `${what}; replies: ${JSON.stringify(life.world.asks.map(({ text }) => text?.slice(0, 200)))}`);
  const life = new SleepLife(app, { t: DAY, tz: 'Europe/Berlin', every: 15, random, sleepers: { [KIN]: scripted({}) }, seed, wrong, hasPlace: false });
  return life;
}

/** The next quarter hour begins, with a Play before it when it needs one, so that every start sends. */
function goTo(life, slot) {
  life.world.t = Math.max(life.world.t, slot - MINUTE);
  if (life.clock.isResting(slot) || !life.clock.isOn()) life.press('play');
  life.world.t = slot;
}

/** Every hour that is none, and every one around twelve, once in a plain reply: by chance alone a few worlds may miss one. */
async function readEveryHour() {
  const life = lifeOf(part.seed, chance(part.seed));
  for (const [i, hour] of [...NO_HOURS, ...AROUND_TWELVE].entries()) {
    goTo(life, DAY + i * 24 * HOUR + QUARTER); // always in the night, so that the hour is not too far
    life.world.files.delete(SLEEP_FILE);
    const replies = { [PLACE]: { text: '{"asleep":"yes"}', means: YES }, [WAKING]: { text: JSON.stringify({ wake_at: hour }), hours: [hour] } };
    await life.start({ ...NOTHING_WRONG, onAsk: (topic) => replies[topic] });
    totals['hours of the list, each once'] += 1;
  }
}

async function live(seed) {
  const random = chance(seed);
  const life = lifeOf(seed, random);
  for (let slot = DAY + QUARTER; slot < DAY + part.days * 24 * HOUR; slot += QUARTER) {
    goTo(life, slot);
    if (random.is(0.6)) life.world.files.delete(SLEEP_FILE); // so that the hour is asked often
    const isOver = random.is(0.3);
    if (isOver) life.world.files.set(SLEEP_FILE, sleptBefore(random, slot));
    const about = isOver ? { text: '{"asleep":"no"}', means: NO } : aboutSleep(random);
    const { means: meant } = about;
    const replies = { [PLACE]: () => about, [WAKING]: () => aboutHour(random), [DREAMING]: () => aboutDream(random) };
    const { how } = await life.start({ ...NOTHING_WRONG, onAsk: (topic) => replies[topic]?.() });
    if (Array.isArray(meant) && meant[0] !== UNCLEAR) totals[life.said.said === meant[0] ? 'of them understood' : 'of them not'] += 1;
    totals.sends += how === 'reply';
  }
}

await readEveryHour().catch((error) => part.note(part.seed, `it threw ${error.stack}`));
for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
part.finish(totals);
