// Months in which nothing fails and nobody presses: notes are rare. A pretend module tells of the night at 22:00 and of the dream
// at 06:00, with the same text at every start until then. Each is told once and taken back once, in days of 23 and 25 hours too,
// and a start without a change touches neither the Kin nor scene.json.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { Model, QUARTER } from './model.mjs';
import { DREAM, HOUR, SLEEP } from './notes-model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { PRIVATE, createWorld, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 4, days: 120 });
const app = await loadApp(part.app);
const DAY = 24 * HOUR;
const FIRST = Date.parse('2026-01-10T12:02:00Z');
const NIGHT = { zone: 'America/New_York', from: 22, until: 6, dreamUntil: 9 };
const SAVES = { tell: 2, takeBack: 2 }; // of scene.json: before a call and after it
const AFTERNOON = 20 * HOUR; // of UTC: there a night gets its number
const LONGER = 2; // hours that a note lasts after it is not wanted any more, so that it is taken back in the longest night too

const clock = new Intl.DateTimeFormat('en', { timeZone: NIGHT.zone, hour: 'numeric', hourCycle: 'h23' });

/** What the module wants at `t`: { name, notes }. The name is another one each night. */
function wishAt(t) {
  const hour = Number(clock.format(t));
  const night = Math.floor((t - AFTERNOON) / DAY);
  const asOne = (key, hours) => ({ name: `${key} ${night}`, notes: { [key]: { text: `${PRIVATE} ${key} ${night}`, hours: hours + LONGER } } });
  if (hour >= NIGHT.from || hour < NIGHT.until) return asOne(SLEEP, NIGHT.until + 24 - NIGHT.from);
  if (hour < NIGHT.dreamUntil) return asOne(DREAM, NIGHT.dreamUntil - NIGHT.until);
  return { name: 'nothing', notes: {} };
}

const totals = { days: 0, starts: 0, tells: 0, takebacks: 0, 'starts that saved nothing': 0 };

async function live(seed) {
  const random = chance(seed);
  const t = FIRST + random.below(30) * DAY;
  const world = createWorld(app, { t, tz: NIGHT.zone });
  world.save(new Model({ run: 'running', every: 60, since: t }).files());
  let before = 'nothing';
  for (let slot = t - (t % QUARTER) + QUARTER; slot < t + part.days * DAY; slot += QUARTER) {
    world.t = slot + random.below(START_DELAY_MS + 1);
    const wish = wishAt(slot);
    Object.assign(world, { notes: [], writes: [], wantedNotes: () => wish.notes });
    await world.start();
    const [tells, takebacks] = [true, false].map((isTell) => world.notes.filter(({ hours }) => hours > 0 === isTell).length);
    const saves = world.writes.filter(({ path }) => path === FILES.SCENE).length;
    const isNew = wish.name !== before;
    const right = [Number(isNew && wish.name !== 'nothing'), Number(isNew && before !== 'nothing')];
    if ([tells, takebacks].join() !== right.join()) part.note(seed, `${iso(world.t)} told and took back ${[tells, takebacks]}, right is ${right}`);
    if (saves !== right[0] * SAVES.tell + right[1] * SAVES.takeBack) part.note(seed, `${iso(world.t)} saved scene.json ${saves} times`);
    totals.starts += 1;
    totals.tells += tells;
    totals.takebacks += takebacks;
    totals['starts that saved nothing'] += saves === 0;
    before = wish.name;
  }
  totals.days += part.days;
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
part.finish({ worlds: part.worlds, ...totals });
