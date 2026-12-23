// Every combination of saved times near a quarter hour: the app and the model must say the same next send.
import { EVERY, MINUTE, Model, QUARTER } from './model.mjs';
import { APP, iso, openPart } from './part.mjs';
import { loadApp } from './world.mjs';

const part = openPart({ app: APP });
const app = await loadApp(part.app);
const NOON = Date.parse('2026-08-01T12:00:00Z');
const quarter = (n) => NOON + n * QUARTER;
const near = (n) => [quarter(n), quarter(n) + 1, quarter(n) + 7 * MINUTE, quarter(n + 1) - 1];

const LAST = [null, ...[-5, -4, -3, -2, -1, 0].map(quarter)];
const WAITS = [null, 15, 30, 60];
const SINCE = [-5, -3, -2, -1, 0].flatMap(near);
const CHANGED = [null, ...[-4, -2, -1, 0].flatMap(near)];
const NOW = [quarter(0), quarter(0) + 1, quarter(0) + 2 * MINUTE, quarter(1) - 1, quarter(1), quarter(2) + 5];

/** Every combination of one value of each list. */
const mix = (...lists) => lists.reduce((all, list) => all.flatMap((some) => list.map((value) => [...some, value])), [[]]);

let compared = 0;
for (const [every, last, wait, since, changed, now] of mix(EVERY, LAST, WAITS, SINCE, CHANGED, NOW)) {
  if (since > now || changed > now || (last === null && wait !== null)) continue;
  const retry = wait === null ? null : last + wait * MINUTE;
  const model = new Model({ run: 'running', every, since, changed, last, retry });
  const settings = app.readSettings(model.file());
  const state = { ...app.readState(null), lastSlot: last && iso(last), retrySlot: retry && iso(retry), failures: wait ? 1 : 0 };
  const said = [app.nextSlot(settings, state, new Date(now)), app.isDue(settings, state, new Date(now))].join();
  const right = [iso(model.next()), model.isDue(now)].join();
  compared += 1;
  if (said !== right) part.note(null, `at ${iso(now)} the app says ${said}, the rules ${right}: ${JSON.stringify([settings, state])}`);
}
part.finish({ combinations: compared });
