// Every combination of what is wanted, or not known, and what was told, for one Kin: by the plan of the app, and by the rules in
// notes-model.mjs.
// And every note at the limits, good or not.
import { MINUTE } from './model.mjs';
import { DREAM, KEYS, LONGEST_HOURS, LONGEST_TEXT, LONGEST_WAIT, SLEEP, TAKE_BACK, TELL, isGoodNote, stepsFor } from './notes-model.mjs';
import { APP, iso, openPart } from './part.mjs';
import { loadApp } from './world.mjs';

const part = openPart({ app: APP });
const app = await loadApp(part.app);
const NOW = Date.parse('2026-08-01T22:01:30Z');
const TEXTS = ['one', 'two'];
const near = (...minutes) => minutes.flatMap((at) => [-1, 0, 1].map((ms) => NOW + at * MINUTE + ms));

const ENDS = near(0, 0.25 * 60 + 60, 9 * 60); // over, and an hour later than each of the wanted hours allows
const TRIES = near(0, 15, LONGEST_WAIT);
const FAILED = [undefined, ...[TELL, TAKE_BACK].flatMap((what) => TRIES.map((at) => ({ do: what, times: 2, at: iso(at) })))];
const TOLD = [undefined, ...TEXTS.flatMap((text) => ENDS.flatMap((until) => [true, false].flatMap((sure) => (
  (sure ? [undefined] : FAILED).map((failed) => ({ text, until: iso(until), sure, ...(failed && { failed }) }))))))];
const UNKNOWN = null; // a module that made a mistake or broke
const WANTED = [undefined, ...TEXTS.flatMap((text) => [0.25, 8].map((hours) => ({ text, hours })))];

/** An object of both keys, without those that are undefined. */
const byKey = (sleep, dream) => Object.fromEntries([[SLEEP, sleep], [DREAM, dream]].filter(([, note]) => note));
const inOrder = (steps) => steps.map(({ do: what, key, text = '', hours = '' }) => [what, key, text, hours].join(' '));
/** Takebacks and notes that are over first, in any order, and then the tells. */
const asPlan = (steps) => [false, true].map((isTell) => inOrder(steps.filter((step) => (step.do === TELL) === isTell)).sort().join(', ')).join(' then ');

const totals = { combinations: 0, 'with something to do': 0 };
const WISHES = [...WANTED, UNKNOWN];
for (const [wantsSleep, wantsDream] of WISHES.flatMap((one) => WISHES.map((other) => [one, other]))) {
  for (const [sleep, dream] of TOLD.flatMap((one) => TOLD.map((other) => [one, other]))) {
    const [wanted, told] = [byKey(wantsSleep, wantsDream), byKey(sleep, dream)];
    const unknown = [[SLEEP, wantsSleep], [DREAM, wantsDream]].filter(([, wish]) => wish === UNKNOWN).map(([key]) => key);
    const steps = app.planNotes(wanted, told, new Date(NOW), unknown);
    const [is, right] = [steps, stepsFor(wanted, told, NOW, unknown)].map(asPlan);
    totals.combinations += 1;
    totals['with something to do'] += steps.length > 0;
    if (is !== right) part.note(null, `the app wants ${is}, the rules ${right}: ${JSON.stringify({ wanted, unknown, told })}`);
    const lastOther = steps.findLastIndex((step) => step.do !== TELL);
    if (steps.slice(0, Math.max(0, lastOther)).some((step) => step.do === TELL)) part.note(null, `a tell comes first: ${JSON.stringify(steps)}`);
  }
}

const HOURS = [-1, 0, 0.25, 1, LONGEST_HOURS, LONGEST_HOURS + 0.01, NaN, Infinity, '8', null, undefined];
const NOTE_TEXTS = ['', ' ', 'x', 'x'.repeat(LONGEST_TEXT), 'x'.repeat(LONGEST_TEXT + 1), 'one\ntwo', 'one\rtwo', 'one\r\n', 7, null, undefined];
totals['notes at the limits'] = 0;
for (const key of [...KEYS, 'clotheskin.mood', '', 'toString']) for (const hours of HOURS) for (const text of NOTE_TEXTS) {
  const note = { text, hours };
  totals['notes at the limits'] += 1;
  const [is, right] = [app.isGoodNote([key, note]), isGoodNote(key, note)];
  if (is !== right) part.note(null, `${JSON.stringify([key, note]).slice(0, 80)}, hours ${hours}: good is ${is}, the rules say ${right}`);
}
part.finish(totals);
