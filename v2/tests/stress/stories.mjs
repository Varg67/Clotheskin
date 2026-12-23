// The stories of docs/guides/cenarios-conexao.md that are about the app, by their numbers and with their times. Stories 15
// to 20, 22 and 23 are about the panel. Each is lived with starts at the quarter hour and with starts that come late.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { Model, QUARTER } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, createWorld, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1 }, { shown: 24 });
const app = await loadApp(part.app);
const LATE_LIVES = 20; // each story once on time, and so often with late starts
const DAY = '2026-12-22';
const at = (time) => Date.parse(`${DAY}T${time}:00Z`);
const clock = (value) => (value ? iso(Date.parse(value)).slice(11, 16) : null);

const LOST = { onAsk: () => ({ ms: 1000, fails: failure({ offline: true }) }) };
const UPDATING = { onAsk: () => ({ ms: 500, fails: failure({ status: 503 }) }) };
const NO_PERMISSION = { onAsk: () => ({ ms: 300, fails: failure({ status: 403 }) }) };
const DETACHED = { kins: [KINS[1]] };
const CUT_OFF = { onAsk: () => ({ kill: 'before' }) };
const WELL = { onAsk: () => ({}), kins: KINS };

/** A life that begins with the slider at 30 minutes and Play at 10:02. `wrong(what)` tells what is not as the guide says. */
function openStory(random, wrong) {
  let slot;
  const world = createWorld(app, { t: at('10:02'), tz: 'UTC' });
  const model = new Model({ every: 30 });
  const record = () => app.readState(world.files.get(FILES.STATE) ?? null);
  const same = (name, said, right) => { if (String(said) !== String(right)) wrong(`${clock(iso(world.t))} ${name}: ${said}, the guide says ${right}`); };
  const story = {
    world, record, same,
    /** What the person does with the buttons, as saved. */
    press: (time, what, ...values) => { model[what](...values, at(time)); world.save(model.file()); },
    /** Lets the starts come until this quarter hour, it included. How the way to the Kin is stays until it is changed. */
    until: async (time, way = {}) => {
      Object.assign(world, way);
      for (; slot <= at(time); slot += QUARTER) {
        world.t = slot + random.below(START_DELAY_MS + 1);
        await world.start();
      }
    },
    /** All sends since Play, as times: one that failed has a `-`, one that was cut off a `/`. */
    sends: (right) => same('sends', record().log.map(({ slot: time, result }) => (
      clock(time) + ({ ok: '', discarded: '', interrupted: '/' }[result] ?? '-'))).reverse().join(' '), right),
    /** What the record says of the count that runs now. */
    is: ({ locked, next, failures }) => {
      const state = record();
      if (app.isLocked) same('locked', app.isLocked(state), locked);
      else wrong('the app has no isLocked() in src/core/clock/');
      same('next try', clock(app.nextSlot(app.readSettings(model.file()), state, new Date(world.t))), next);
      if (failures !== undefined) same('failures', state.failures, failures);
    },
  };
  /** Another beginning than 10:02. */
  story.from = (time) => { model.stop(); slot = at(time) - (at(time) % QUARTER) + QUARTER; world.t = at(time); story.press(time, 'play'); };
  story.from('10:02');
  return story;
}

/** Locked at 11:00, as the guide calls it. */
async function lockedAtEleven(story) {
  await story.until('11:00', LOST);
  story.sends('10:15- 10:30- 11:00-');
  story.is({ locked: true, next: '12:00', failures: 3 });
}

const STORIES = {
  1: async (story) => {
    await story.until('10:15', LOST);
    story.is({ locked: false, next: '10:30', failures: 1 });
    await story.until('10:30');
    story.is({ locked: false, next: '11:00', failures: 2 });
    await lockedAtEleven(story);
  },
  2: async (story) => {
    await story.until('10:30', LOST);
    story.is({ locked: false, next: '11:00' });
    await story.until('11:00', WELL);
    story.is({ locked: false, next: '11:30', failures: 0 });
    story.sends('10:15- 10:30- 11:00');
  },
  3: async (story) => {
    await story.until('10:15', NO_PERMISSION);
    story.is({ locked: true, next: '11:15', failures: 1 });
    story.same('problem', story.record().problem, 'denied');
  },
  4: async (story) => {
    await story.until('10:15', DETACHED);
    story.is({ locked: true, next: '11:15', failures: 1 });
    story.same('questions', story.world.asks.length, 0);
    story.same('problem', story.record().problem, 'no_kin');
  },
  5: async (story) => {
    await story.until('10:30', DETACHED);
    await story.until('11:00', WELL);
    story.is({ locked: true, next: '11:15', failures: 1 });
    await story.until('11:15');
    story.is({ locked: false, next: '11:45', failures: 0 });
    story.sends('10:15- 11:15');
  },
  6: async (story) => {
    await story.until('10:15', UPDATING);
    story.is({ locked: false, next: '10:45' });
    await story.until('10:45');
    story.is({ locked: false, next: '11:45' });
    await story.until('11:45');
    story.is({ locked: true, next: '12:45' });
    story.sends('10:15- 10:45- 11:45-');
  },
  7: async (story) => {
    story.from('00:20');
    await story.until('00:45');
    await story.until('01:45', LOST);
    story.is({ locked: true, next: '02:45' });
    await story.until('05:45');
    await story.until('06:45', WELL);
    story.is({ locked: false, next: '07:15', failures: 0 });
    story.sends('00:30 01:00- 01:15- 01:45- 02:45- 03:45- 04:45- 05:45- 06:45');
  },
  8: async (story) => {
    await lockedAtEleven(story);
    await story.until('12:00', WELL);
    story.is({ locked: false, next: '12:30', failures: 0 });
    story.sends('10:15- 10:30- 11:00- 12:00');
  },
  9: async (story) => {
    await lockedAtEleven(story);
    await story.until('12:00', CUT_OFF);
    await story.until('12:15', WELL);
    story.sends('10:15- 10:30- 11:00- 12:00/');
    story.is({ locked: true, next: '13:00', failures: 4 });
  },
  10: async (story) => {
    for (const [play, next] of [['11:40', '12:00'], ['12:40', '12:45']]) {
      story.from('10:02');
      story.world.files.delete(FILES.STATE);
      await lockedAtEleven(story);
      story.press('11:20', 'pause');
      await story.until(play === '11:40' ? '11:30' : '12:30');
      story.press(play, 'play');
      story.world.t = at(play);
      story.is({ locked: true, next, failures: 3 });
      await story.until(next);
      story.sends(`10:15- 10:30- 11:00- ${next}-`);
    }
  },
  11: async (story) => {
    await lockedAtEleven(story);
    await story.until('11:15');
    story.press('11:20', 'stop');
    story.press('11:22', 'play');
    await story.until('11:30');
    story.sends('10:15- 10:30- 11:00- 11:30-');
    story.is({ locked: false, next: '11:45', failures: 1 });
  },
  12: async (story) => {
    await lockedAtEleven(story);
    await story.until('11:15');
    story.press('11:20', 'slide', 15);
    story.is({ locked: true, next: '12:00' });
    await story.until('11:45');
    await story.until('12:15', WELL);
    story.sends('10:15- 10:30- 11:00- 12:00 12:15');
    story.is({ locked: false, next: '12:30' });
  },
  13: async (story) => {
    await lockedAtEleven(story);
    await story.until('11:15');
    story.press('11:20', 'choose', KINS[1].id);
    await story.until('11:30', WELL);
    story.sends('10:15- 10:30- 11:00- 11:30');
    story.same('the Kin of the last question', story.world.asks.at(-1).kinId, KINS[1].id);
    story.is({ locked: false, next: '12:00', failures: 0 });
  },
  14: async (story) => {
    await lockedAtEleven(story);
    await story.until('11:45');
    await story.until('12:00', { ...WELL, during: () => story.press('12:00', 'stop') });
    story.same('reply', story.record().reply, null);
    await story.until('12:30', { ...LOST, during: () => {} });
    story.is({ locked: false, next: null, failures: 0 });
    story.sends('10:15- 10:30- 11:00- 12:00');
    story.press('12:40', 'play');
    await story.until('12:45');
    story.is({ locked: false, next: '13:00', failures: 1 });
  },
  21: async (story) => {
    await lockedAtEleven(story);
    await story.until('11:15');
    const before = story.world.files.get(FILES.STATE);
    story.world.t = at('11:20');
    story.world.onAsk = () => ({ text: '{"ready":"yes"}' });
    const { message } = await story.world.testKin(KINS[0].id);
    story.same('result of the test', JSON.parse(message).result, 'ok');
    story.same('state.json', story.world.files.get(FILES.STATE), before);
    story.is({ locked: true, next: '12:00' });
  },
  24: async (story) => {
    await lockedAtEleven(story);
    await story.until('11:15');
    story.world.files.set(FILES.STATE, '{"v":1,');
    await story.until('11:30');
    story.same('copy', story.world.files.get(FILES.STATE_DAMAGED), '{"v":1,');
    story.is({ locked: false, next: '11:45', failures: 1 });
    await story.until('12:15');
    story.sends('11:30- 11:45- 12:15-');
    story.is({ locked: true, next: '13:15', failures: 3 });
  },
};

const failed = new Set();
for (const [number, live] of Object.entries(STORIES)) {
  for (let life = 0; life <= LATE_LIVES && !failed.has(number); life += 1) {
    const random = life === 0 ? { below: () => 0 } : chance(part.seed + life);
    const said = [];
    await live(openStory(random, (what) => said.push(what))).catch((error) => said.push(`it threw ${error.stack}`));
    if (said.length) {
      failed.add(number);
      part.note(part.seed, `story ${number}${life ? ', with late starts' : ''}: ${[...new Set(said)].join('; ')}`);
    }
  }
}
part.finish({ stories: Object.keys(STORIES).length }, { 'of them failed': failed.size });
