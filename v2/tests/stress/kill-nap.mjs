// For kill.mjs: a run that is killed at the yes that begins a nap, before sleep.json is saved and right after it, and the starts
// until the Kin is awake again. Whichever of the two sleep.json then holds, the dream of before is not lost: it is not told while
// the Kin sleeps, and told again after the nap, by docs/modules/dream.md.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TIME_ZONE, inOneQuarter } from './app-process.mjs';
import { DREAMT } from './dream-model.mjs';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR } from './notes-model.mjs';
import { iso } from './part.mjs';
import { NO, PLACE, SLEEP_FILE, YES, afterAnswer, afterWaking, notesAt, recordOf, sleepsIn, topicOf, wrongRecord } from './sleep-model.mjs';

const NAP = HOUR;
const WAKES_MS = 5 * HOUR;
const TOLD_FOR = 12; // hours
const BOTH_STARTS_MS = MINUTE; // on a busy machine
const TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g;

const AWAKE = { isAsleep: false, status: 'confirmed', wakeAt: null, wakeQuestions: 1, isOutfitAsked: true };

/** The Kin slept a night that ended six hours ago, and told its dream. */
const afterNight = (text) => {
  const now = quarterOf(Date.now());
  const until = now - 6 * HOUR;
  const dreamt = { dream: { said: DREAMT, text }, dreamQuestions: 1, earlierDream: null };
  return { ...AWAKE, checkedAt: now - QUARTER, since: until - 8 * HOUR, until, ...dreamt };
};
/** The same, and it has had a nap since then: the dream of the night counts still. */
const afterNap = (text) => {
  const { until, ...night } = afterNight(text);
  const end = quarterOf(Date.now()) - 2 * HOUR;
  return { ...night, since: end - HOUR, until: end, dream: null, dreamQuestions: 0, earlierDream: { text, until } };
};

const answer = (asleep) => JSON.stringify({
  place: 'bed', action: 'unknown', asleep, wake_at: iso(Date.now() + WAKES_MS).slice(11, 16), upper: 'robe', lower: 'none', shoes: 'none', accessories: 'none',
});

const isAsk = ([call, ...words]) => call === 'ask' && topicOf(words.at(-1)) === PLACE;
const isSave = ([call, what, path]) => call === 'files' && what === 'put' && path === SLEEP_FILE;
/** The two moments of its own: from the question of the send on, and from the save of its answer on. */
export const NAP_MOMENTS = [isAsk, isSave].map((isIt) => (calls) => calls.some(isIt));

/** What the Kin knows before the runs, as `prepare` writes it down. */
const toldBefore = (record) => {
  const t = record.checkedAt;
  return Object.entries(notesAt(record, { t, tz: TIME_ZONE })).map(([key, { text }]) => ({ key, text, hours: TOLD_FOR, t }));
};

/** The kinds of runs, by name. `dream` is what the Kin had told. */
export const napKinds = (dream) => Object.fromEntries(Object.entries({
  'yes that begins a nap': afterNight, 'yes that begins a second nap': afterNap,
}).map(([name, before]) => [name, {
  calls: 16, isNap: true, sleep: () => before(dream), told: toldBefore, answer: () => answer(YES),
}]));

/** Makes every time in the files an hour older, so that the next start comes an hour later. */
function letPass(folder) {
  for (const path of readdirSync(folder)) {
    const file = join(folder, path);
    writeFileSync(file, readFileSync(file, 'utf8').replace(TIME, (time) => iso(Date.parse(time) - NAP)));
  }
}

const byText = (texts) => [...texts].sort().join(' | ');

/**
 * What the run that was killed left, and the starts after it. `before` is the record that it began with, and `answer` what the Kin
 * said. `start(answer)` makes a normal start in which it says this, `known()` gives the notes that it has by the calls so far, and
 * `file(name)` a file of the `folder`.
 */
export class Nap {
  constructor({ before, answer: said, folder, file, start, known, wrong }) {
    Object.assign(this, { before, yes: said, folder, file, start, known, wrong });
  }

  saved() {
    const kins = sleepsIn(this.file(SLEEP_FILE));
    if (kins === null) throw new Error(`${SLEEP_FILE} holds ${this.file(SLEEP_FILE)}`);
    return Object.values(kins)[0];
  }

  /** The nap is there, with the hour of waking up or before it, or nothing of that yes. */
  checkRecord(when) {
    const slot = quarterOf(Date.now());
    const nap = afterAnswer(this.before, YES, slot);
    const withHour = afterWaking(nap, JSON.parse(this.yes).wake_at, { slot, tz: TIME_ZONE });
    const wrong = wrongRecord(this.saved(), [this.before, nap, withHour], slot);
    if (wrong) this.wrong(`${when}: ${wrong}`);
    return this.saved().isAsleep;
  }

  /** Of the run that was killed, and of the start after it, in the same quarter hour. */
  async judge() {
    const isSaved = this.checkRecord('after the run that was cut off');
    let said = await this.next('at the next start', this.yes);
    this.checkRecord('after the next start');
    said += await this.wakeUp();
    this.checkDream();
    return { isSaved, said };
  }

  /** A normal start. The Kin then knows what `sleep.json` held before it. */
  async next(when, reply) {
    const right = notesAt(recordOf(this.saved()), { t: Date.now(), tz: TIME_ZONE });
    const { code, said } = await this.start(reply);
    if (code !== 0) this.wrong(`${when} it ended with ${code}: ${said}`);
    const [is, should] = [this.known().map(({ text }) => text), Object.values(right).map(({ text }) => text)].map(byText);
    if (is !== should) this.wrong(`${when} the Kin knows "${is}", right is "${should}"`);
    return said;
  }

  /** The nap goes on for an hour, the Kin is awake again, and the start after that tells it so. */
  async wakeUp() {
    letPass(this.folder);
    await inOneQuarter(BOTH_STARTS_MS);
    const slept = recordOf(this.saved());
    const said = await this.next('at the no', answer(NO));
    const slot = quarterOf(Date.now());
    const wrong = wrongRecord(this.saved(), [afterAnswer(slept, NO, slot)], slot);
    if (wrong) this.wrong(`after the no: ${wrong}`);
    return said + await this.next('after the nap', answer(NO));
  }

  /** The dream of before is told again, word for word. */
  checkDream() {
    const { text } = notesAt(this.before, { t: this.before.checkedAt, tz: TIME_ZONE })[DREAM];
    const now = this.known().find(({ key }) => key === DREAM)?.text;
    if (now !== text) this.wrong(`after the nap the Kin knows of its dream "${now}", right is "${text}"`);
  }
}
