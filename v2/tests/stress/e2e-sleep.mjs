// The sleep in e2e.mjs: a Kin that goes to bed twice and dreams, and what the official `kin` was asked and told, what sleep.json holds
// and what the panel says, by the rules in sleep-model.mjs and dream-model.mjs. Nothing is replaced here: the app tells its own notes.
import { DREAM_FROM, DREAM_LINE } from './browser.mjs';
import { countdownTo } from './day.mjs';
import { DREAMT, DREAM_QUESTIONS_MAX, dreamOnCard, dreamSentence } from './dream-model.mjs';
import { dreamAnswer } from './dreams.mjs';
import { NOTE_COUNTS, NOTES, NotesOfDay } from './e2e-notes.mjs';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR } from './notes-model.mjs';
import { chance } from './part.mjs';
import { FAULTS } from './platform.mjs';
import { HABITS, wrappedAndStopped } from './reading.mjs';
import { SLIP_NAMES, SOME_SLIPS, inSlip } from './slips.mjs';
import {
  DREAMING, NO, NOTHING, OUTFIT, PLACE, SLEEP_FILE, UNCLEAR, WAKING, YES, afterAnswer, afterWaking, clockAt, countedFor, dreamQuestion,
  followsAfter, isCounted, notesAt, restAfter, sleepSentence, sleepsIn, topicOf, wakingQuestion, wrongRecord,
} from './sleep-model.mjs';

const SECOND = 1000;
const DAY = 24 * HOUR;
const FIRST = Date.parse('2026-09-01T00:02:00Z');
const ZONES = ['America/Sao_Paulo', 'Europe/Lisbon', 'Asia/Kolkata'];
const BEDTIME = 21; // of the first night, on the wall
const NO_TROUBLE = 1000; // quarter hours, more than the nights have
const MOST_STARTS = 60; // until what a night waits for has happened

/** What the Kin writes in the field `asleep`. */
const WRITTEN = { [YES]: 'yes', [NO]: 'no', [UNCLEAR]: undefined };
const DASH = '\u2014';

const [RESTS, IN_REST, STATUSES, EVENING_STATUSES] = ['rests', 'starts in a rest', 'statuses of a rest', 'of them before midnight'];
const HOUR_OVER = 'cards of a sleep with its hour over';
const FOLLOWED = { [WAKING]: 'questions about the hour', [OUTFIT]: 'questions about the outfit', [DREAMING]: 'questions about the dream' };
const [DREAMS_TOLD, DREAM_CARDS, EARLIER_CARDS] = ['dreams told to the Kin', 'cards that tell of the dream', 'cards with an earlier dream'];
const [ENDED, STILL] = ['rests that Play ended', 'times still asleep at the hour'];
const KEPT = { slide: 'rests that the slider kept', pause: 'rests that a Pause kept' };
/** What must have happened in the nights. */
export const NIGHT_COUNTS = Object.fromEntries(
  ['nights', RESTS, IN_REST, STATUSES, EVENING_STATUSES, HOUR_OVER, ...Object.values(FOLLOWED), ENDED, ...Object.values(KEPT), STILL, DREAMS_TOLD, DREAM_CARDS, EARLIER_CARDS, NOTES.TOLD, NOTES.TAKEN_BACK].map((name) => [name, 0]),
);

/** The zone of a life with nights, and the evening in which it begins. */
export function eveningOf(seed) {
  const random = chance(~seed);
  const tz = random.pick(ZONES);
  let t = FIRST;
  while (Number.parseInt(clockAt(t, tz), 10) !== BEDTIME) t += QUARTER;
  return { tz, t: t + random.below(6) * QUARTER };
}

/** Every other Kin that sleeps always writes its JSON wrong, each in another way. */
export function habitOf(seed) {
  const slips = [...SLIP_NAMES, SOME_SLIPS];
  return seed % 2 ? HABITS[slips[((seed - 1) / 2) % slips.length]] : HABITS.usual;
}

/** Only the question for a dream does not come through. */
const NO_DREAM_COMES = {
  asks: 1, fault: ({ call, by, body }) => (call === 'ask' && by === 'run' && topicOf(body.question) === DREAMING ? FAULTS.reset : null),
};

export class SleepOfDay {
  /** `says`: what the Kin says now: in the field `asleep`, as the hour, and of its `dream` by dreams.mjs. `record`: what must be saved. */
  constructor(day) {
    Object.assign(this, { day, says: { asleep: NO, hour: 'unknown' }, record: null, before: null, follow: NOTHING });
    this.noted = { ...NOTE_COUNTS }; // of this life alone
    const module = { wishes: () => this.wishes() };
    this.notes = new NotesOfDay(day.random, { totals: this.noted, wrong: (what) => day.wrong(what), module });
  }

  get start() { return { slot: quarterOf(this.day.t), tz: this.day.tz }; }

  get name() { return this.day.platform.kins.find(({ id }) => id === this.day.model.kin).name; }

  wishes() { return notesAt(this.before, this.day); }

  // A start

  begin() {
    Object.assign(this, { before: this.record, follow: NOTHING });
    this.notes.before(this.day.platform);
  }

  /** The question about the place names the sleep that was saved. Returns what the Kin says of it, for its answer about the place. */
  asleep(question) {
    const right = sleepSentence(this.before, this.start);
    this.day.same('the sleep in the question', /Your saved sleep[^.]*\./.exec(question)?.[0] ?? '', right);
    return { asleep: WRITTEN[this.says.asleep] };
  }

  /** The question about the hour, or that for a dream. */
  second(question, topic) {
    const { name, says, start, day: { t, tz, platform } } = this;
    const minutes = [t, platform.now()]; // the start may have passed a minute since
    const [write, said] = topic === WAKING
      ? [(minute) => wakingQuestion({ name }, minute, tz), { wake_at: says.hour }]
      : [(minute) => dreamQuestion({ name, record: afterAnswer(this.before, says.asleep, start.slot) }, minute, tz), says.dream.fields];
    if (!minutes.some((minute) => write(minute) === question)) this.day.wrong(`the question about the ${topic} is ${JSON.stringify(question)}`);
    const { place } = this.day.answers;
    return inSlip(place.random, place.habit.slip, { said, last: Object.keys(said).at(-1) }).text;
  }

  /** The send got its reply. */
  replied() {
    const { before, says, start, day: { model, totals, trouble } } = this;
    model.rest = restAfter(before, says.asleep, start);
    totals[RESTS] += model.rest !== null;
    this.record = afterAnswer(before, says.asleep, start.slot);
    this.follow = followsAfter(this.record, says.asleep, start);
    this.record = countedFor(this.record, this.follow);
    if (this.follow === WAKING) this.record = afterWaking(this.record, says.hour, start);
    if (this.follow === DREAMING && trouble !== NO_DREAM_COMES) this.record = { ...this.record, dream: says.dream.means };
  }

  /** The start is over, with these calls. */
  end(calls) {
    const { day, record, follow, noted } = this;
    const topics = calls.filter(({ call }) => call === 'ask').map(({ body }) => topicOf(body.question));
    day.same('what follows the send', topics.filter((topic) => topic !== PLACE).join() || NOTHING, follow);
    if (follow in FOLLOWED) day.totals[FOLLOWED[follow]] += 1;
    if (day.model.isResting(day.t) && !topics.length) day.totals[IN_REST] += 1;
    const what = wrongRecord(sleepsIn(day.platform.files.get(SLEEP_FILE) ?? null)?.[day.model.kin], [record], this.start.slot);
    if (what) day.wrong(what);
    day.totals[DREAMS_TOLD] += calls.filter(({ call, body }) => call === 'tell' && body.key === DREAM && body.ttl_hours > 0).length;
    const { ...counted } = noted;
    this.notes.check(day.platform, day.model, calls);
    for (const name of [NOTES.TOLD, NOTES.TAKEN_BACK]) day.totals[name] += noted[name] - counted[name];
  }

  // The panel

  /** "07:30", and with its day "2 Sept, 07:30". */
  hourOf(at, isWithDay = Math.abs(at - this.day.t) >= DAY) {
    const { tz } = this.day;
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, day: 'numeric', month: 'short' }).format(at);
    return `${isWithDay ? `${day}, ` : ''}${clockAt(at, tz)}`;
  }

  /** Whether this moment is on another day than now. */
  isOtherDay(at) { return this.hourOf(at, true).split(',')[0] !== this.hourOf(this.day.t, true).split(',')[0]; }

  checkPanel(texts) {
    this.checkCard(texts);
    this.checkNext(texts);
    this.checkStatus(texts);
  }

  checkCard(texts) {
    const { record, day } = this;
    const dream = dreamOnCard(isCounted(record, day.t) ? record : null, day.t, (at) => this.hourOf(at));
    day.same('the line of the dream', [texts[DREAM_LINE] ?? '', texts[DREAM_FROM]], [dream.line, dream.from]);
    day.totals[EARLIER_CARDS] += dream.from !== '';
    if (!isCounted(record, day.t) || record.since === null) {
      if (texts['sleep-title'] === 'Asleep') day.wrong('the card says "Asleep", and no sleep is known');
      return;
    }
    const { isAsleep } = record;
    const known = isAsleep ? this.asleepText(record) : this.awakeText(record);
    const promise = day.model.run === 'running' ? ' The app asks again at the next send.' : '';
    const unsaid = ` The last reply did not say whether ${this.name} is asleep.${promise}`;
    const right = `${known}${record.status === 'confirmed' ? '' : unsaid}`;
    day.same('the card of the sleep', [texts['sleep-title'], texts['sleep-sentence']], [isAsleep ? 'Asleep' : 'Awake', right]);
  }

  asleepText({ since, wakeAt }) {
    const { t, totals } = this.day;
    const isOver = wakeAt !== null && wakeAt <= t;
    const waking = wakeAt === null ? 'The time to wake up is not known.' : `${isOver ? 'Was to wake up' : 'Wakes up'} at ${this.hourOf(wakeAt)}.`;
    totals[HOUR_OVER] += isOver;
    return `Since about ${this.hourOf(since)}. ${waking}`;
  }

  awakeText(record) {
    const { t, totals } = this.day;
    const dreamt = dreamSentence(record, { t, name: this.name });
    totals[DREAM_CARDS] += dreamt !== '' || record.dream !== null;
    return [`Slept from about ${this.hourOf(record.since)} to about ${this.hourOf(record.until)}.`, dreamt].filter(Boolean).join(' ');
  }

  checkNext(texts) {
    const { day, day: { model, t } } = this;
    const next = model.next();
    day.same('next send with its day', texts.next, next === null ? DASH : this.hourOf(next, this.isOtherDay(next)));
    if (next !== null && next > t) day.same('countdown', texts.countdown, countdownTo(next - t));
  }

  /** The status of a rest. */
  checkStatus(texts) {
    const { day, day: { model, t, totals } } = this;
    if (model.run !== 'running' || !model.isResting(t)) {
      if (texts.title === 'Asleep') day.wrong(`the status says "${texts.sentence}", and the app does not rest`);
      return;
    }
    const next = model.next();
    totals[STATUSES] += 1;
    totals[EVENING_STATUSES] += this.isOtherDay(next);
    const sentence = `${this.name} is asleep. The app asks again at ${this.hourOf(next)}. To ask sooner, press Play.`;
    day.same('the status of a rest', [texts.title, texts.sentence], ['Asleep', sentence]);
  }
}

// What happens in the nights

/** Starts until `hasHappened()`. */
async function startUntil(life, hasHappened) {
  for (let n = 0; !hasHappened(); n += 1) {
    if (n === MOST_STARTS) throw new Error(`it did not come in ${MOST_STARTS} starts`);
    await life.start();
  }
}

async function send(life) {
  const { model, model: { last } } = life;
  await startUntil(life, () => model.last !== last);
}

/** What the Kin says from now on, with an hour that is so many hours away, or none. It dreams something else each time. */
function say(life, asleep, hours = null) {
  const { sleep, random, t, tz } = life;
  const clock = clockAt(t + (hours ?? 0) * HOUR + random.below(60) * MINUTE, tz);
  const { habit } = life.answers.place;
  sleep.says = {
    asleep, dream: dreamAnswer(random, habit),
    hour: hours === null ? 'unknown' : random.pick([clock, `about ${clock}`, `${clock} (alarm)`, wrappedAndStopped(clock)]),
  };
}

/** Starts in the rest, until its last quarter hour or for `quarters`. The app must still be at rest one second before the hour. */
async function restOn(life, quarters = MOST_STARTS) {
  const { model } = life;
  if (!model.isResting(life.t)) throw new Error('it should rest now');
  for (let n = 0; n < quarters && model.rest - life.t > QUARTER; n += 1) await life.start();
  if (quarters < MOST_STARTS) return;
  await life.pass(model.rest - SECOND);
  await life.check();
}

/** A press in the middle of a rest, which must keep it or end it. */
async function pressInRest(life, what, name) {
  await life.press(what);
  life.totals[name] += 1;
}

/** Whether nothing more is asked about its dream: it told one, or the app gave up. */
const isDreamDone = ({ dream, dreamQuestions }) => dream !== null || dreamQuestions === DREAM_QUESTIONS_MAX;

/** It wakes up, and is asked for its dream until it answers. */
async function wakeUp(life) {
  await startUntil(life, () => life.sleep.record?.isAsleep === false);
  await life.begin('none', NO_TROUBLE);
  await startUntil(life, () => isDreamDone(life.sleep.record));
  await life.start(); // the Kin is told
  life.totals.nights += 1;
}

/**
 * It says no hour, then nothing clear. Play in the middle of its rest, and the first send at the hour fails. So does the first question
 * for its dream.
 */
async function firstNight(life) {
  say(life, YES);
  await send(life);
  say(life, UNCLEAR);
  await send(life);
  say(life, YES, 6);
  await send(life);
  await send(life);
  await restOn(life, 4 + life.random.below(8));
  await pressInRest(life, 'play', ENDED);
  await send(life);
  await restOn(life);
  await life.begin('connection', 2);
  await life.start();
  await life.begin('none', NO_TROUBLE);
  do say(life, NO); while (life.sleep.says.dream.means?.said !== DREAMT);
  life.trouble = NO_DREAM_COMES;
  await wakeUp(life);
}

/** A nap: too short for a dream of its own, so the card tells that of the night. */
async function nap(life) {
  say(life, YES);
  await send(life);
  say(life, NO);
  await send(life);
  await life.start();
}

/** The slider and a Pause in its rest, and it still sleeps at the hour. */
async function secondNight(life) {
  say(life, YES, 7);
  await send(life);
  await send(life);
  await restOn(life, 2);
  await pressInRest(life, 'slide', KEPT.slide);
  await restOn(life, 2);
  await pressInRest(life, 'pause', KEPT.pause);
  await life.start();
  await life.press('play');
  await restOn(life);
  say(life, YES, 2);
  await send(life);
  life.totals[STILL] += 1;
  await send(life);
  await restOn(life);
  say(life, NO);
  await wakeUp(life);
}

const AWAKE = 10 * HOUR; // between the nights: the Kin still knows its note

export async function liveNights(life) {
  const from = life.t;
  await life.begin('none', NO_TROUBLE);
  await life.press('play');
  await life.start();
  await firstNight(life);
  const wokeAt = life.t;
  await startUntil(life, () => life.t > wokeAt + AWAKE / 2);
  await nap(life);
  const until = wokeAt + AWAKE;
  await startUntil(life, () => life.t > until);
  await secondNight(life);
  life.totals.hours += Math.round((life.t - from) / HOUR);
}
