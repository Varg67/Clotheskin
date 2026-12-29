// One start of the app, every 15 minutes: read the files of the choices, the record and the sleep, take back what the Kin should not know
// any more (take-back.js) and send when it is time (send.js), then the notes (sync-notes.js) and, after a send with a reply,
// what follows it (after-send.js, given by main.js).
// When to send is decided in src/core/clock/schedule.js.
import { RUN } from '../src/core/clock/config.js';
import { RESULT, closeCutOff, readState, withEntry, withoutFailures } from '../src/core/clock/records.js';
import { isDue, isNewCount, missedSends, nextSlot, slotOf } from '../src/core/clock/schedule.js';
import { joined, readChosenKin, readInterval, readRun } from '../src/core/clock/settings.js';
import { FILES } from '../src/core/saved.js';
import { VERSION } from '../src/core/version.js';
import { openFile, read, write } from './files.js';
import { openScene } from './scene.js';
import { send } from './send.js';
import { openSleep } from './sleep.js';
import { syncNotes } from './sync-notes.js';
import { takeBackFirst } from './take-back.js';
import { NOTHING_WANTED, readWanted } from './wanted-notes.js';

function isTimeZone(tz) {
  try { return Boolean(tz && new Intl.DateTimeFormat('en', { timeZone: tz })); } catch { return false; }
}

/** What the person chose, or null when one of its files is damaged. */
function openSettings({ runText, intervalText, chosenKinText }) {
  const run = openFile(readRun, runText);
  const interval = openFile(readInterval, intervalText);
  const chosenKin = openFile(readChosenKin, chosenKinText);
  return run && interval && chosenKin && joined({ run, interval, chosenKin });
}

/** The state as this start finds it. A damaged one is copied, and then starts over. */
async function openState(io, text) {
  const saved = openFile(readState, text);
  if (!saved) await write(io, FILES.STATE_DAMAGED, text);
  const found = saved ?? readState(null);
  const tz = isTimeZone(io.tz) ? io.tz : found.tz; // the Workshop does not always set it: then the saved one stays
  const state = closeCutOff({ ...found, version: VERSION, tz });
  return { state, isNew: !saved, hasChanged: JSON.stringify(state) !== JSON.stringify(found) };
}

/** The clock's part of a start: sends when it is time, and saves what changed. */
async function tick({ settings, found: { state, isNew, hasChanged }, wanted, scene, sleep, now, io }) {
  const at = now.toISOString();
  const save = (changed) => write(io, FILES.STATE, JSON.stringify({ ...changed, lastStartAt: at }));

  if (!settings || !isDue(settings, state, now)) {
    if (hasChanged) await save(state);
    if (!settings) return { ok: false, message: 'A settings file is damaged. Nothing is sent until it is saved again.' };
    return { ok: true, message: settings.run === RUN.RUNNING ? 'Not time to send yet.' : 'Sending is off.' };
  }
  const count = isNew ? 0 : missedSends(settings, state, now); // a state that starts over cannot know
  const missed = { slot: nextSlot(settings, state, now), at, ms: null, result: RESULT.MISSED, count, kinId: null };
  const counted = isNewCount(settings, state, now) ? withoutFailures(state) : state;
  const notes = takeBackFirst({ kinId: settings.kinId, wanted, scene }, io);
  const sent = { settings, state: count > 0 ? withEntry(counted, missed) : counted, save, notes, sleep, slot: slotOf(now), at, io };
  try { return await send(sent); } finally { await notes.over(); }
}

async function start(io, giveNotes, afterSend) {
  const now = io.now();
  const paths = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN, FILES.STATE];
  const reads = paths.map((path) => read(io, path));
  const sleep = openSleep(io); // beside them, and waited for only a little longer
  const scene = openScene(io); // nothing waits for this one
  const [runText, intervalText, chosenKinText, stateText] = await Promise.all(reads);
  const settings = openSettings({ runText, intervalText, chosenKinText });
  const isRunning = settings?.run === RUN.RUNNING;
  if (isRunning) await sleep.ready();
  const found = await openState(io, stateText);
  const known = { kinId: settings?.kinId, now, tz: found.state.tz, sleepOf: sleep.of };
  const wanted = isRunning ? readWanted(() => giveNotes(known), io.log) : NOTHING_WANTED;
  let attached = /** @type {{ id: string, name?: string }[]|null} */ (null);
  const kin = { ...io.kin, kins: async () => { attached ??= await io.kin.kins(); return attached; } };
  const { answered, ...result } = await tick({ settings, found, wanted, scene, sleep, now, io: { ...io, kin } });
  const kinIds = attached?.map(({ id }) => id) ?? null;
  if (settings) await syncNotes({ settings, wanted, scene, attached: kinIds }, io); // after the send, so it never costs one its time
  if (answered) await afterSend(answered, { ...io, kin });
  return result;
}

/**
 * Runs the app once and returns how `kin end` should tell it.
 * @param {{ kin: typeof import('./kin.js').kin, now: () => Date, elapsed: () => number, wait: (ms: number) => Promise<void>,
 *   tz: string|undefined, log: (line: string) => void }} io `elapsed` is the time since the process started, in ms
 * @param {(known: object) => Record<string, { text: string, hours: number }>} [giveNotes] what the Kin should know now, by key
 *   (wantedNotes in wanted-notes.js)
 * @param {(answered: object, io: object) => Promise<void>} [afterSend] what follows a send with a reply (after-send.js). It must
 *   not throw
 */
export async function runProgram(io, giveNotes = () => ({}), afterSend = async () => {}) {
  try {
    return await start(io, giveNotes, afterSend);
  } catch {
    io.log('the files could not be read or saved');
    return { ok: false, message: "The app's files could not be read or saved. It tries again at the next start." };
  }
}
