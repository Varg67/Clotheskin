// The traffic light as plain rules: every combination of what it is told, against docs/modules/connection.md written a
// second time. Only the names of the lights and the reasons come from the app. Where the document does not say which of two
// it is, the combination is counted as open and not checked.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP, openPart } from './part.mjs';

const part = openPart({ app: APP });
const load = (path) => import(pathToFileURL(join(part.app, 'src/core', path)).href);
const { lightOf, lightOfRead, lightOfTest } = await load('connection/light.js');
const { LIGHT, REASON } = await load('connection/config.js');
const { PROBLEM } = await load('clock/failures.js');

const { GREEN, YELLOW, RED, NONE } = LIGHT;
const SLOW_READ = 2000; // up to and with this it is quick, ms
const SLOW_REPLY = 30000;
const aroundLimit = (limit) => [0, limit - 1, limit, limit + 1, limit * 10];

/** Whether the answer depends on the lock: it holds, or a problem that locks at once did not lock. */
const isAboutLock = ({ isLocked, lastSend }) => Boolean(isLocked) || [PROBLEM.DENIED, PROBLEM.NO_KIN].includes(lastSend?.problem);

const checked = { combinations: 0, readings: 0, tests: 0 };
const more = { 'left open': 0, 'wrong about the lock': 0 };
const wrong = (what, facts) => {
  more['wrong about the lock'] += isAboutLock(facts);
  part.note(null, `${what} for ${JSON.stringify(facts)}`);
};

/** Every yellow thing that is so. Which one is named when there are several is not said. */
const yellowOf = ({ panel, saveFailed, isDamaged, isStartMissing, lastSend }) => [
  [saveFailed, REASON.NOT_SAVED],
  [isDamaged, REASON.DAMAGED],
  [isStartMissing, REASON.NO_START],
  [lastSend && !lastSend.ok, lastSend?.problem],
  [lastSend?.ok && lastSend.ms > SLOW_REPLY, REASON.SLOW_REPLY],
  [panel.ms > SLOW_READ, REASON.SLOW_READ],
].filter(([isSo]) => isSo).map(([, reason]) => reason);

/** What the document says: [light, the reasons that are right], or null where it leaves it open. */
function rightOf(facts) {
  const { panel, isRunning, isAttached, saveFailed, isLocked, lastSend } = facts;
  if (!panel) return [NONE, [REASON.UNKNOWN]];
  if (!panel.ok) return [RED, [REASON.PANEL_LOST]];
  if (isAttached === false) return [RED, [REASON.NOT_ATTACHED]];
  // Paused or stopped there is no light, whatever the record says. A save that failed is not in the record.
  if (!isRunning) return saveFailed ? [YELLOW, [REASON.NOT_SAVED]] : [NONE, [REASON.OFF]];
  if (isLocked) return [RED, null];
  const yellow = yellowOf(facts);
  if (yellow.length === 0) return lastSend ? [GREEN, [REASON.GOOD]] : [NONE, [REASON.NO_SEND]];
  const isEither = !lastSend && String(yellow) === REASON.SLOW_READ; // a slow read, or nothing sent yet
  return isEither ? null : [YELLOW, yellow];
}

/** The reasons that say that all is well, or that nothing is known: never those of a lock. */
const CALM = [REASON.GOOD, REASON.OFF, REASON.UNKNOWN, REASON.NO_SEND];

function check(facts) {
  const right = rightOf(facts);
  if (!right) { more['left open'] += 1; return; }
  checked.combinations += 1;
  const { light, reason } = lightOf(facts);
  const [wanted, reasons] = right;
  if (light !== wanted) wrong(`the light is ${light}, right is ${wanted}`, facts);
  else if (reasons ? !reasons.includes(reason) : CALM.includes(reason)) wrong(`the reason is ${reason}, right is ${reasons ?? 'what locked it'}`, facts);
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
  const right = ms > SLOW_READ ? [YELLOW, REASON.SLOW_READ] : [GREEN, REASON.GOOD];
  const said = lightOfRead({ ok: true, ms });
  if (!same(said, ...right)) wrong(`a reading gives ${JSON.stringify(said)}, right is ${right}`, { ok: true, ms });
}
for (const ms of [null, 0, 8000]) {
  checked.readings += 1;
  const said = lightOfRead({ ok: false, ms });
  if (!same(said, RED, REASON.PANEL_LOST)) wrong(`a reading gives ${JSON.stringify(said)}`, { ok: false, ms });
}

for (const ms of aroundLimit(SLOW_REPLY)) {
  for (const ready of BOTH) {
    checked.tests += 1;
    const facts = { result: 'ok', ms, ready };
    const said = lightOfTest(facts);
    const right = [ms > SLOW_REPLY && REASON.SLOW_REPLY, !ready && REASON.NOT_READY].filter(Boolean);
    const isRight = right.length ? said.light === YELLOW && right.includes(said.reason) : same(said, GREEN, REASON.GOOD);
    if (!isRight) wrong(`a test gives ${JSON.stringify(said)}, right is ${right.length ? `yellow, ${right}` : 'green'}`, facts);
  }
}
// The document names no light for a test that failed, but for the Kin that is not attached. None of them is good.
for (const result of Object.values(PROBLEM)) {
  checked.tests += 1;
  const facts = { result, ms: 100, ready: false };
  const said = lightOfTest(facts);
  const lights = result === PROBLEM.NO_KIN ? [RED] : [YELLOW, RED];
  if (!lights.includes(said.light) || said.reason !== result) wrong(`a test gives ${JSON.stringify(said)}`, facts);
}

part.finish(checked, more);
