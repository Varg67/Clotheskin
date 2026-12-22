// The entry of a run (kin.json). Whatever happens, it ends with one `kin end`. What started it (stdin) does not matter:
// the schedule is the only trigger.
import { setTimeout as wait } from 'node:timers/promises';
import { kin } from './run/kin.js';
import { LAST_END_MS, WATCHDOG_MS } from './run/limits.js';
import { runProgram } from './run/program.js';
import { twice } from './run/twice.js';

// A run that hangs is ended here, with time left for `kin end`.
const endAt = Number(process.env.CLOCK_WATCHDOG_MS) || WATCHDOG_MS;
const elapsed = () => performance.now();

const log = (line) => console.error(`[clock] ${line}`); // never a reply, a name or a raw error
const watchdog = setTimeout(async () => {
  await end({ ok: false, message: 'The run took too long and was ended. It tries again at the next start.' });
  process.exit(); // stops whatever still hangs
}, Math.max(0, endAt - elapsed()));

let ended = false;
async function end({ ok, message }) {
  if (ended) return;
  ended = true;
  clearTimeout(watchdog);
  try {
    await twice(() => kin.end(message, ok), { elapsed, wait }, { until: LAST_END_MS });
  } catch {
    log('kin end failed');
    process.exitCode = 1;
  }
}

await end(await runProgram({
  kin, wait, log, now: () => new Date(), elapsed, tz: process.env.TZ,
}));
