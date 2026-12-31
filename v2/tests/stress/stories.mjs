// The stories of the guides that are about the app, each lived with starts at the quarter hour and with starts that come late.
//   node v2/tests/stress/stories.mjs [--guide connection|clock|communication|sleep|dream|clothes] [--story <number>]
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { Drawers, wayOf } from './drawers.mjs';
import { MINUTE, Model, QUARTER, isHeldAt, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { CLOCK_STORIES } from './stories-clock.mjs';
import { CLOTHES_STORIES } from './stories-clothes.mjs';
import { CONNECTION_STORIES } from './stories-connection.mjs';
import { DREAM_STORIES } from './stories-dream.mjs';
import { NOTES_STORIES } from './stories-notes.mjs';
import { SLEEP_STORIES } from './stories-sleep.mjs';
import { createWorld, loadApp, settingsIn } from './world.mjs';

const GUIDES = {
  connection: CONNECTION_STORIES, clock: CLOCK_STORIES, communication: NOTES_STORIES, sleep: SLEEP_STORIES, dream: DREAM_STORIES,
  clothes: CLOTHES_STORIES,
};
const part = openPart({ app: APP, seed: 1, guide: ['all', ...Object.keys(GUIDES)], story: 'all' }, { shown: 48 });
const app = await loadApp(part.app);
const ALL_WAYS = 8; // in which Kindroid may treat a note
const LATE_LIVES = 20; // each story once on time, and so often with late starts

const clock = (value) => (value ? iso(Date.parse(value)).slice(11, 16) : null);
/** How a send is written: one that failed with a `-`, one that was cut off with a `/`. */
const MARKS = { ok: '', discarded: '', interrupted: '/' };

/** A life in the hands of a story. `wrong(what)` tells what is not as the guide says. */
function openStory(random, wrong) {
  let [slot, midnight, model] = [];
  const story = {
    world: null,
    /** The guides begin at 10:02, when Play is pressed with the slider at 30 minutes. `begin` starts again, in another way. */
    begin({ day = '2026-12-22', play = '10:02', every = 30, tz = 'UTC', isWhole = false } = {}) {
      midnight = Date.parse(`${day}T00:00:00Z`);
      const drawers = new Drawers(wayOf(random.below(ALL_WAYS)));
      story.world = Object.assign(createWorld(app, { t: story.at(play), tz, isWhole }), { drawers });
      model = new Model({ every });
      slot = quarterOf(story.at(play)) + QUARTER;
      story.press(play, 'play');
    },
    /** The moment of "10:15" or "10:15:30" on the day of the story. "24:15" is after the next midnight. */
    at(time) {
      const [hours, minutes, seconds = 0] = time.split(':').map(Number);
      return midnight + (hours * 60 + minutes + seconds / 60) * MINUTE;
    },
    now(time) { story.world.t = story.at(time); },
    /** What the person does with the buttons, as saved. Whether the lock or a rest holds is in the record, that the panel shows. */
    press(time, what, ...values) {
      const at = story.at(time);
      if (what === 'play') model.play(at, isHeldAt(at, story.record(), settingsIn(app, story.world.files)));
      else model[what](...values, at);
      story.world.save(model.files());
    },
    /** One start at this very moment. */
    async startAt(time) {
      story.now(time);
      slot = quarterOf(story.world.t) + QUARTER;
      await story.world.start();
    },
    /** Lets the starts come until this quarter hour, it included. How the way to the Kin is stays until it is changed. */
    async until(time, way = {}) {
      Object.assign(story.world, way);
      for (; slot <= story.at(time); slot += QUARTER) {
        story.world.t = slot + random.below(START_DELAY_MS + 1);
        await story.world.start();
      }
    },
    /** Kindroid does not start the app until after this quarter hour. */
    missesUntil(time) { slot = story.at(time) + QUARTER; },

    record: () => app.readState(story.world.files.get(FILES.STATE) ?? null),
    asks: () => story.world.asks,
    same(name, said, right) {
      if (String(said) !== String(right)) wrong(`${clock(iso(story.world.t))} ${name}: ${said}, the guide says ${right}`);
    },
    /** All sends since Play, as times. See MARKS. */
    sends(right) {
      const sent = story.record().log.filter(({ result }) => result !== 'missed');
      story.same('sends', sent.map(({ slot: time, result }) => clock(time) + (MARKS[result] ?? '-')).reverse().join(' '), right);
    },
    next(right) {
      story.same('next try', clock(app.nextSlot(settingsIn(app, story.world.files), story.record(), new Date(story.world.t))), right);
    },
    /** What the record says of the count that runs now. */
    is({ locked, next, failures }) {
      const state = story.record();
      if (app.isLocked) story.same('locked', app.isLocked(state), locked);
      else wrong('the app has no isLocked() in src/core/clock/');
      story.next(next);
      if (failures !== undefined) story.same('failures', state.failures, failures);
    },
  };
  story.begin();
  return story;
}

/** What is wrong with a story, lived once on time and then with late starts, until something is. */
async function wrongsOf(live) {
  for (let life = 0; life <= LATE_LIVES; life += 1) {
    const random = life === 0 ? { below: () => 0 } : chance(part.seed + life);
    const said = new Set();
    await live(openStory(random, (what) => said.add(what))).catch((error) => said.add(`it threw ${error.stack}`));
    if (said.size) return `${life ? 'with late starts, ' : ''}${[...said].join('; ')}`;
  }
  return null;
}

const totals = { stories: 0 };
let failed = 0;
for (const [guide, stories] of Object.entries(GUIDES)) {
  if (part.guide !== 'all' && part.guide !== guide) continue;
  for (const [number, live] of Object.entries(stories)) {
    if (part.story !== 'all' && part.story !== number) continue;
    const wrongs = await wrongsOf(live);
    totals.stories += 1;
    failed += wrongs !== null;
    if (wrongs) part.note(part.seed, `--guide ${guide} --story ${number}: ${wrongs}`);
  }
}
part.finish(totals, { 'of them failed': failed });
