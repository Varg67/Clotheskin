// Every combination of saved times near a quarter hour: the app and the model must say the same next send, and whether it
// rests. And every order of results: they must agree on whether the safety lock holds.
import { EVERY, MINUTE, Model, QUARTER, REST_BLOCKED_MAX, quarterOf } from './model.mjs';
import { APP, iso, openPart } from './part.mjs';
import { loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP });
const app = await loadApp(part.app);
const REST_MAX = 12 * 60; // minutes
const AHEAD = 15;
const NOON = Date.parse('2026-08-01T12:00:00Z');
const quarter = (n) => NOON + n * QUARTER;
const near = (n) => [quarter(n), quarter(n) + 1, quarter(n) + 7 * MINUTE, quarter(n + 1) - 1];

const LAST = [null, ...[-5, -4, -3, -2, -1, 0, 1, 3].map(quarter)]; // the later ones are from a clock that was ahead
const RESTS = [15, 60, 435, REST_MAX, REST_BLOCKED_MAX, REST_MAX + 30, REST_MAX + 90];
/** What the last send left, in minutes from it: a wait, or a rest. There never are both. */
const LEFT_BEHIND = [null, ...[15, 30, 60].map((wait) => ({ wait })), ...RESTS.map((rest) => ({ rest }))];
const SINCE = [-5, -3, -2, -1, 0].flatMap(near);
const CHANGED = [null, ...[-4, -2, -1, 0].flatMap(near)];
const NOW = [quarter(0), quarter(0) + 1, quarter(0) + 2 * MINUTE, quarter(1) - 1, quarter(1), quarter(2) + 5];

/** Every combination of one value of each list. */
const mix = (...lists) => lists.reduce((all, list) => all.flatMap((some) => list.map((value) => [...some, value])), [[]]);

const tooFarAhead = (now) => now + QUARTER + 1;
/** How the two files hold a time that counts: in one of them, or with an older one, or one from a wrong clock, in the other. */
const HELD = [(time) => [time, null], (time) => [null, time], (time) => [time, time - 1], (time) => [time - QUARTER, time],
  (time, now) => [time, tooFarAhead(now)], (time, now) => [now + 365 * 96 * QUARTER, time]];

/** A saved time as it is believed at `now`: null when it is more than so many minutes ahead. Then a wrong clock has written it. */
const believed = (time, now, most) => (time !== null && (time - now) / MINUTE > most ? null : time);

let compared = 0;
let rests = 0;
for (const [every, last, left, since, changed, now] of mix(EVERY, LAST, LEFT_BEHIND, SINCE, CHANGED, NOW)) {
  if (since > now || changed > now || (last === null && left !== null)) continue;
  const [retry, saved] = [left?.wait, left?.rest].map((minutes) => (minutes ? last + minutes * MINUTE : null));
  const rest = believed(saved, now, REST_BLOCKED_MAX);
  rests += saved !== null;
  const isUnknown = last !== null && believed(last, now, AHEAD) === null; // then its wait and its rest are ignored with it
  const model = new Model({ run: 'running', every, since, changed, ...(!isUnknown && { last, retry, rest }) });
  const next = isUnknown ? Math.max(model.next(), quarterOf(now)) : model.next(); // nothing is overdue when the last send is not known
  const [lastSlot, retrySlot, restUntil] = [last, retry, saved].map((time) => time && iso(time));
  const state = { ...app.readState(null), lastSlot, retrySlot, restUntil, failures: retry ? 1 : 0 };
  const right = [iso(next), next <= quarterOf(now) && last !== quarterOf(now), model.isResting(now)].join();
  for (const held of HELD) {
    const files = new Model({ run: 'running', every, since: held(since, now), changed: changed === null ? [null, tooFarAhead(now)] : held(changed, now) }).files();
    const settings = settingsIn(app, new Map(Object.entries(files)));
    const said = [app.nextSlot, app.isDue, app.isResting].map((ask) => ask(settings, state, new Date(now))).join();
    compared += 1;
    if (said !== right) part.note(null, `at ${iso(now)} the app says ${said}, the rules ${right}: ${JSON.stringify([settings, state])}`);
  }
}

const NEW_COUNT = 'a new count'; // Stop and Play, or another Kin: nothing in the log tells of it
/** What each result in the log is to the rules. `missed` is no attempt, so it is nothing. */
const LEFT = {
  ok: null, discarded: null, connection: 'other', updating: 'updating', busy: 'other', slow: 'other', denied: 'person', no_kin: 'person', empty: 'other',
  failed: 'other', interrupted: 'other', missed: undefined, [NEW_COUNT]: null,
};
const LONGEST_ORDER = 4;

/** The record after these results, oldest first, one each quarter hour. */
function recordOf(results, failures) {
  const entries = results.map((result, i) => ({ slot: iso(quarter(i)), at: iso(quarter(i)), ms: 0, result, kinId: result === 'missed' ? null : 'k1' }));
  const log = entries.filter(({ result }) => result !== NEW_COUNT).reverse();
  return { ...app.readState(null), lastSlot: iso(quarter(results.length - 1)), failures, log };
}

let orders = 0;
for (let length = 1; length <= LONGEST_ORDER && app.isLocked; length += 1) {
  for (const results of mix(...Array(length).fill(Object.keys(LEFT)))) {
    const model = new Model();
    results.forEach((result, i) => {
      if (LEFT[result] === null) model.replied();
      else if (LEFT[result]) model.failed(quarter(i), LEFT[result]);
    });
    const said = app.isLocked(recordOf(results, model.failures));
    orders += 1;
    if (said !== model.isLocked) part.note(null, `after ${results} locked is ${said}, the rules say ${model.isLocked}`);
  }
}
if (!app.isLocked) part.note(null, 'the app has no isLocked() in src/core/clock/');
part.finish({ combinations: compared, 'with a rest': rests, 'orders of results': orders });
