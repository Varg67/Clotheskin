// A Kin that sleeps, in a Kindroid in memory, as v2/docs/guides/cenarios-sono.md begins: Play at 22:02, every hour, asleep from
// 23:15 on, awake at 07:30. The hours are those of the person's wall clock.
import { afterSend } from '../../run/after-send.js';
import { wantedNotes } from '../../run/wanted-notes.js';
import { slotOf } from '../../src/core/clock/schedule.js';
import { KEYS } from '../../src/core/communication/config.js';
import { readSleeps } from '../../src/core/sleep/sleep.js';
import { wallClock } from '../../src/core/time.js';
import { createKindroid } from './fake-kindroid.js';

const TZ = 'America/Sao_Paulo'; // three hours behind UTC, all year
/** A moment of the stories: the evening is the 22nd, what comes after midnight the 23rd. */
export const at = (time, day = time >= '12:00' ? 22 : 23) => new Date(`2026-12-${day}T${time}:00-03:00`).toISOString();

const kindOf = (question) => {
  if (question.includes('At what time will you wake up?')) return 'hour';
  if (question.includes('Do you remember a dream from this sleep?')) return 'dream';
  return question.includes('What are you wearing now?') ? 'outfit' : 'place';
};
const NO_DREAM = { dreamed: 'no', dream: 'none' };
const OUTFIT = { upper: 'PRIVATE shirt', lower: 'PRIVATE jeans', shoes: 'none', accessories: 'none' };

/**
 * `says`: [from when on, what it says about being asleep] in order; undefined leaves the field out. `wakes`: what it answers
 * about the hour, a text or a function. `dreams`: what it answers about the dream, by field. A text of its own instead of the
 * JSON is `world.replies[kind]`, which may throw.
 */
export function sleeper({
  says = [[at('23:15'), 'yes'], [at('07:30'), 'no']], wakes = '07:30', dreams = NO_DREAM, intervalMin = 60, from = at('22:02'), tz = TZ,
} = {}) {
  const world = createKindroid(from, { tz });
  const clock = wallClock(tz ?? TZ);
  Object.assign(world, { afterSend, wantedNotes, says, wakes, dreams, replies: {} });
  world.names = { k1: 'PRIVATE Isa', k2: 'PRIVATE Bo' };
  world.play({ intervalMin });
  world.reply = (question) => {
    const kind = kindOf(question);
    if (world.replies[kind]) return world.replies[kind]();
    const slot = slotOf(world.asks.at(-1).at);
    const asleep = world.says.filter(([since]) => since <= slot).at(-1);
    const wakeAt = typeof world.wakes === 'function' ? world.wakes() : world.wakes;
    const place = { place: 'PRIVATE bedroom', action: 'PRIVATE resting', asleep: asleep ? asleep[1] : 'no' };
    return JSON.stringify({ place, hour: { wake_at: wakeAt }, dream: world.dreams, outfit: OUTFIT }[kind]);
  };
  const local = (iso) => clock(iso).time;
  /** The sends since the last look, each as its quarter hour and the kinds of its questions: '23:15 place hour'. */
  let seen = 0;
  world.newSends = () => {
    const sends = new Map();
    for (const { at: time, question } of world.asks.slice(seen)) {
      const slot = slotOf(time);
      sends.set(slot, [...(sends.get(slot) ?? []), kindOf(question)]);
    }
    seen = world.asks.length;
    return [...sends].map(([slot, kinds]) => [local(slot), ...kinds].join(' '));
  };
  world.sleep = (kinId = 'k1') => readSleeps(world.files.get('sleep.json') ?? null).sleeps[kinId] ?? null;
  /** The last sleep, as its beginning and its end. */
  world.slept = (kinId) => {
    const entry = world.sleep(kinId);
    return entry && [entry.since, entry.until].map((time) => time && local(time));
  };
  world.restUntil = () => world.state().restUntil && local(world.state().restUntil);
  /** What the saved sleep adds to the last question about the place, or null. */
  world.known = () => world.asks.filter(({ question }) => kindOf(question) === 'place').at(-1).question.match(/Your saved sleep: [^\n]*/)?.[0] ?? null;
  /** What the Kin is told of its sleep now. */
  world.told = (kinId = 'k1') => world.seen()[`${kinId} ${KEYS.SLEEP}`] ?? null;
  /** What it is told of its dream now. */
  world.toldDream = (kinId = 'k1') => world.seen()[`${kinId} ${KEYS.DREAM}`] ?? null;
  world.missed = () => world.state().log.filter(({ result }) => result === 'missed').map(({ count }) => count);
  return world;
}

/** The same Kin after 00:15: it confirmed that it sleeps, and the app rests until 07:30. */
export async function resting(options) {
  const world = sleeper(options);
  await world.runUntil(at('00:20'));
  world.newSends();
  return world;
}

/** Goes on until a time, and gives the sends of that span. */
export async function until(world, iso, options) {
  await world.runUntil(iso, options);
  return world.newSends();
}
