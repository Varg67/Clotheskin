// Talking with the Kin: a question and its answer, and the notes it is told.
import { RESULT, classify, readSettings } from '../src/core/clock/clock.js';
import { readAnswer } from '../src/core/communication/ask.js';
import { planNotes, readScene } from '../src/core/communication/notes.js';
import { openFile, read, write } from './files.js';
import { isBrief, twice } from './twice.js';

// Time, counted from the start of the process. main.js ends a run that is still going at 100 s.
const ASK_MAX_MS = 75000;
const ASK_MIN_MS = 10000; // with less than this left, a question is not worth starting
const ASK_UNTIL_MS = 80000; // the rest is for reading the settings again, saving and ending
const QUICK_FAILURE_MS = 10000;
const SECOND_TRY_WAIT_MS = 3000;
// A note is read, saved, told and saved again, each at most 8 s: the latest start of it all, and of each second try.
const NOTE_MS = { START: 65000, READ: 67000, SAVE: 75000, TELL: 83000 };
const HOUR_MS = 3600000;
const CALL_MARGIN_MS = 60000; // a note may be in place this long after the moment its call was planned

const failureOf = (fields) => Object.assign(new Error('the send failed'), fields);

// Asking

/** A question is asked again only after a quick failure of the connection or the server. */
const askTwice = (attempt, io) => twice(attempt, io, {
  until: ASK_UNTIL_MS - ASK_MIN_MS,
  waitMs: SECOND_TRY_WAIT_MS,
  when: (failure, tookMs) => isBrief(failure) && failure.status !== 429 && tookMs < QUICK_FAILURE_MS,
});

/**
 * Asks the Kin. Returns { result, ms, text }; `ms` is the time of the last call made. With the `fields` of a closed
 * question it returns them too; a reply that is not the JSON is no failure, only all of them unknown.
 * @param {{ kinId: string|null, question: string, fields?: Record<string, string[]|'text'> }} what
 */
export async function ask({ kinId, question, fields }, io) {
  let startedAt = io.elapsed();
  const took = () => Math.round(io.elapsed() - startedAt);
  try {
    const kinIds = await askTwice(() => { startedAt = io.elapsed(); return io.kin.kinIds(); }, io);
    if (!kinIds.includes(kinId)) throw failureOf({ noKin: true });
    const text = await askTwice(() => {
      startedAt = io.elapsed();
      const timeoutMs = Math.min(ASK_MAX_MS, ASK_UNTIL_MS - startedAt);
      if (timeoutMs < ASK_MIN_MS) throw failureOf({ timedOut: true });
      return io.kin.ask(kinId, question, timeoutMs);
    }, io);
    if (!text) throw failureOf({ empty: true });
    return { result: RESULT.OK, ms: took(), text, ...(fields && { fields: readAnswer(text, fields) }) };
  } catch (failure) {
    return { result: classify(failure), ms: took(), text: null, ...(fields && { fields: null }) };
  }
}

// Notes

/** The steps for every Kin that may have a note: the ones that are no longer selected keep nothing. */
function planAll({ settings, wantedNotes, told, now }) {
  const others = Object.keys(told).filter((kinId) => kinId !== settings.kinId);
  const plan = (kinId, wanted) => planNotes(wanted, told[kinId] ?? {}, now).map((step) => ({ ...step, kinId }));
  const left = others.flatMap((kinId) => plan(kinId, {}));
  if (settings.kinId === null) return left;
  const current = plan(settings.kinId, settings.run === 'running' ? wantedNotes() : {});
  return [...left, ...current.filter((step) => settings.run !== 'paused' || step.do === 'forget')]; // a Pause leaves notes be
}

/** The scene with one note changed, or without it when `note` is null. */
function withNote(scene, { kinId, key }, note) {
  const told = { ...scene.told, [kinId]: { ...scene.told[kinId] } };
  if (note) told[kinId][key] = note;
  else delete told[kinId][key];
  if (!Object.keys(told[kinId]).length) delete told[kinId];
  return { ...scene, told };
}

/** A note is told only when the settings, read right before it, still say so. */
async function isStillWanted(kinId, io) {
  const settings = readSettings(await read(io, 'settings.json', NOTE_MS.READ));
  return settings.run === 'running' && settings.kinId === kinId;
}

/** Does one step. What may be in place is saved before the call, so a run that is cut off forgets nothing. */
async function doStep(step, last, { save, io }) {
  const call = (what) => twice(what, io, { until: NOTE_MS.TELL }); // the key makes a second one harmless
  const endOf = (marginMs) => new Date(io.now().getTime() + step.hours * HOUR_MS + marginMs).toISOString();
  if (step.do === 'takeBack') {
    if (last.sure) await save(step, { ...last, sure: false }, NOTE_MS.SAVE);
    await call(() => io.kin.takeBack(step.kinId, step.key));
    await save(step, null);
  }
  if (step.do === 'tell' && await isStillWanted(step.kinId, io)) {
    const { text } = step;
    const until = [endOf(CALL_MARGIN_MS), last?.until ?? ''].sort().at(-1); // until it is sure, the last one may be there instead
    await save(step, { text, until, sure: false }, NOTE_MS.SAVE);
    await call(() => io.kin.tell(step.kinId, step.key, text, step.hours));
    await save(step, { text, until: endOf(0), sure: true });
  }
  if (step.do === 'forget') await save(step, null);
}

async function openScene(io) {
  const text = await read(io, 'scene.json', NOTE_MS.READ);
  const scene = openFile(readScene, text);
  if (scene) return scene;
  await write(io, 'scene.damaged.json', text, NOTE_MS.SAVE);
  await write(io, 'scene.json', JSON.stringify(readScene(null)));
  return readScene(null);
}

/**
 * Tells the Kin what it should know, and takes back what no longer holds. It never throws: a note that fails, or that
 * there is no time for, waits for the next start.
 */
export async function syncNotes({ settings, wantedNotes }, io) {
  const hasTime = () => io.elapsed() <= NOTE_MS.START;
  const wait = () => io.log('a note waits for the next start');
  if (!hasTime()) return;
  try {
    let scene = await openScene(io);
    const save = (step, note, until) => {
      scene = withNote(scene, step, note);
      return write(io, 'scene.json', JSON.stringify(scene), until);
    };
    for (const step of planAll({ settings, wantedNotes, told: scene.told, now: io.now() })) {
      if (hasTime()) await doStep(step, scene.told[step.kinId]?.[step.key], { save, io }).catch(wait);
      else wait();
    }
  } catch {
    wait();
  }
}
