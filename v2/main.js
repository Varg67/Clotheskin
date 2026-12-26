// The entry of a run (kin.json). Whatever happens, it ends with one `kin end`. It tests the way to the Kin when the
// person asked for that; everything else that starts it, known or not, is a normal start of the clock.
import { setTimeout as wait } from 'node:timers/promises';
import { afterSend } from './run/after-send.js';
import { isKinTest, readEvent } from './run/event.js';
import { kin } from './run/kin.js';
import { EVENT_MAX_MS, LAST_END_MS, LAST_END_TEST_MS, WATCHDOG_MS, WATCHDOG_TEST_MS } from './run/limits.js';
import { runProgram } from './run/program.js';
import { HANGING_TEST, testKin } from './run/test-kin.js';
import { twice } from './run/twice.js';
import { wantedNotes } from './run/wanted-notes.js';

const CLOCK = {
  run: (_event, io) => runProgram(io, wantedNotes, afterSend),
  hanging: { ok: false, message: 'The run took too long and was ended. It tries again at the next start.' },
  watchdogMs: WATCHDOG_MS,
  lastEndMs: LAST_END_MS,
};
const KIN_TEST = {
  run: (event, io) => testKin(event.input?.kinId ?? null, io),
  hanging: HANGING_TEST,
  watchdogMs: WATCHDOG_TEST_MS,
  lastEndMs: LAST_END_TEST_MS,
};

const elapsed = () => performance.now();
const log = (line) => console.error(`[clock] ${line}`); // never a reply, a name or a raw error

const event = await readEvent(process.stdin, EVENT_MAX_MS);
const { run, hanging, watchdogMs, lastEndMs } = isKinTest(event) ? KIN_TEST : CLOCK;

// A run that hangs is ended here, with time left for `kin end`.
const endAt = Number(process.env.CLOCK_WATCHDOG_MS) || watchdogMs;
const watchdog = setTimeout(async () => {
  await end(hanging);
  process.exit(); // stops whatever still hangs
}, Math.max(0, endAt - elapsed()));

let ended = false;
async function end({ ok, message }) {
  if (ended) return;
  ended = true;
  clearTimeout(watchdog);
  try {
    await twice(() => kin.end(message, ok), { elapsed, wait }, { until: lastEndMs });
  } catch {
    log('kin end failed');
    process.exitCode = 1;
  }
}

// A wait that nobody needs any more does not keep the process alive; the watchdog does, as long as the run goes on.
const waitLoosely = (ms) => wait(ms, undefined, { ref: false });
await end(await run(event, {
  kin, wait: waitLoosely, log, now: () => new Date(), elapsed, tz: process.env.TZ,
}));
