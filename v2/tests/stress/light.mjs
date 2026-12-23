// The traffic light as plain rules: every combination of what it is told, against the document written a second time in
// light-model.mjs. Where the document does not say which of two it is, the combination is counted as open and not checked.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SLOW_READ, SLOW_REPLY, rightLight } from './light-model.mjs';
import { PERSON } from './model.mjs';
import { APP, openPart } from './part.mjs';

const part = openPart({ app: APP });
const load = (path) => import(pathToFileURL(join(part.app, 'src/core', path)).href);
const { lightOf, lightOfRead, lightOfTest } = await load('connection/light.js');
const { PROBLEM } = await load('clock/failures.js');

const aroundLimit = (limit) => [0, limit - 1, limit, limit + 1, limit * 10];

/** Whether the answer depends on the lock: it holds, or a problem that locks at once did not lock. */
const isAboutLock = ({ isLocked, lastSend }) => Boolean(isLocked) || PERSON.includes(lastSend?.problem);

const checked = { combinations: 0, readings: 0, tests: 0 };
const more = { 'left open': 0, 'wrong about the lock': 0 };
const wrong = (what, facts) => {
  more['wrong about the lock'] += isAboutLock(facts);
  part.note(null, `${what} for ${JSON.stringify(facts)}`);
};

/** The reasons that say that all is well, or that nothing is known: never those of a lock. */
const CALM = ['good', 'off', 'unknown', 'no_send'];

function check(facts) {
  const right = rightLight(facts);
  if (!right) { more['left open'] += 1; return; }
  checked.combinations += 1;
  const { light, reason } = lightOf(facts);
  const [wanted, reasons] = right;
  if (light !== wanted) wrong(`the light is ${light}, right is ${wanted}`, facts);
  else if (reasons[0] === 'locked') { // the document does not name its reason
    if (CALM.includes(reason)) wrong(`the reason of a lock is ${reason}`, facts);
  } else if (!reasons.includes(reason)) wrong(`the reason is ${reason}, right is ${reasons}`, facts);
}

/** Calls `use` with every combination: one value of each list. */
function everyOne(lists, use, chosen = {}) {
  const [[name, values], ...others] = Object.entries(lists);
  for (const value of values) {
    const facts = { ...chosen, [name]: value };
    if (others.length) everyOne(Object.fromEntries(others), use, facts);
    else use(facts);
  }
}

const BOTH = [false, true];
everyOne({
  panel: [null, { ok: false, ms: null }, ...aroundLimit(SLOW_READ).map((ms) => ({ ok: true, ms }))],
  isRunning: BOTH,
  isAttached: [true, false, null],
  saveFailed: BOTH,
  isDamaged: BOTH,
  isStartMissing: BOTH,
  isLocked: BOTH,
  lastSend: [null, ...aroundLimit(SLOW_REPLY).map((ms) => ({ ok: true, ms, problem: null })),
    ...Object.values(PROBLEM).map((problem) => ({ ok: false, ms: 100, problem }))],
}, check);

const same = (said, light, reason) => said.light === light && said.reason === reason;

for (const ms of aroundLimit(SLOW_READ)) {
  checked.readings += 1;
  const right = ms > SLOW_READ ? ['yellow', 'slow_read'] : ['green', 'good'];
  const said = lightOfRead({ ok: true, ms });
  if (!same(said, ...right)) wrong(`a reading gives ${JSON.stringify(said)}, right is ${right}`, { ok: true, ms });
}
for (const ms of [null, 0, 8000]) {
  checked.readings += 1;
  const said = lightOfRead({ ok: false, ms });
  if (!same(said, 'red', 'panel_lost')) wrong(`a reading gives ${JSON.stringify(said)}`, { ok: false, ms });
}

for (const ms of aroundLimit(SLOW_REPLY)) {
  for (const ready of BOTH) {
    checked.tests += 1;
    const facts = { result: 'ok', ms, ready };
    const said = lightOfTest(facts);
    const right = [ms > SLOW_REPLY && 'slow_reply', !ready && 'not_ready'].filter(Boolean);
    const isRight = right.length ? said.light === 'yellow' && right.includes(said.reason) : same(said, 'green', 'good');
    if (!isRight) wrong(`a test gives ${JSON.stringify(said)}, right is ${right.length ? `yellow, ${right}` : 'green'}`, facts);
  }
}
// The document names no light for a test that failed, but for the Kin that is not attached. None of them is good.
for (const result of Object.values(PROBLEM)) {
  checked.tests += 1;
  const facts = { result, ms: 100, ready: false };
  const said = lightOfTest(facts);
  const lights = result === PROBLEM.NO_KIN ? ['red'] : ['yellow', 'red'];
  if (!lights.includes(said.light) || said.reason !== result) wrong(`a test gives ${JSON.stringify(said)}`, facts);
}

part.finish(checked, more);
