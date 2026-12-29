// The notes under load, in the real `node main.js` with the official `kin`: scene.json with the longest notes of a thousand Kins,
// and a slow Kindroid that never answers a note. The send must go out all the same, at most 8 seconds later where a note is to be
// taken back first, and every run must end in its time. No start
// has time for so many notes, so those that are left wait for the next ones. It goes by the real clock: some two minutes.
import { FILES } from '../../src/core/saved.js';
import { notesEnv, withModule } from './app-copy.mjs';
import { officialKin, openHome } from './app-process.mjs';
import { MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, LATER_MAX, LONGEST_HOURS, LONGEST_TEXT, SLEEP } from './notes-model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, iso, openPart } from './part.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { KINS, PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, kins: 1000 });
const app = await loadApp(part.app);
const withNotes = await withModule(part.app);
const RUN_MAX = 2 * MINUTE; // Kindroid ends the run then, and it counts from the start of the container
const SLOW_CONTAINER = 10000;
const SLOW_REPLY = 40000;
const AFTER_SLOT = 1000;
const [{ id: KIN }] = KINS;
const LONGEST = { text: `${PRIVATE} `.padEnd(LONGEST_TEXT, 'x'), hours: LONGEST_HOURS };
const OLD_TEXT = `${PRIVATE} `.padEnd(LONGEST_TEXT, 'y');
const OTHERS = Array.from({ length: part.kins }, (_, i) => `kin-${i}`);
const REPLY = JSON.stringify({ same_place: 'no', place: 'garden', action: 'reading', asleep: 'no', same_outfit: 'no', upper: 'a robe', lower: 'none', shoes: 'none', accessories: 'none' });

const hangs = ({ call }) => (call === 'tell' ? FAULTS.never : null);
/** `kin` itself needs this long to start, for the list of Kins and the question. */
const STARTS_MS = 2000;
const hangsAfterSlowReply = ({ call, n }) => (call === 'ask' && n === 1 ? { ms: SLOW_REPLY } : hangs({ call }));

/**
 * `ends`: in how many hours the notes of all these Kins end, none when there are not any. `isDue`: whether the start sends too.
 * `others`: what becomes of the notes of other Kins: they `stay`, for Kindroid said that these are not attached, or `some` are
 * done with. `isTold`: whether the chosen Kin must get its note in this very start. `wants`: what the module wants, the longest note
 * unless it is said. `waits`: the question waits for a take-back that never gets an answer, up to its limit.
 */
const CASES = {
  'a send, and notes of Kins that are gone': { ends: 1, isDue: true, others: 'stay', isTold: true },
  'a send, and notes that ended': { ends: -1, isDue: true, others: 'some' },
  'no send, and notes to take back': { ends: 1, isDue: false, others: 'some' },
  'a slow send, and notes that hang': { isDue: true, fault: hangsAfterSlowReply, container: SLOW_CONTAINER },
  'a send, and a take-back before it that hangs': { ends: 1, isDue: true, others: 'stay', fault: hangs, wants: {}, waits: true, container: SLOW_CONTAINER },
  'a slow send, and a take-back before it that hangs': { ends: 1, isDue: true, others: 'stay', fault: hangsAfterSlowReply, wants: {}, waits: true, container: SLOW_CONTAINER },
  'no send, and notes that hang': { ends: 1, isDue: false, others: 'some', fault: hangs, container: SLOW_CONTAINER },
};
const totals = Object.fromEntries(Object.keys(CASES).map((name) => [name, 0]));
const more = { 'ms in the longest run': 0, 'ms from the list of Kins to a question that waits, at the most': 0, 'notes of other Kins done in one start, at the least': Infinity };

function filesOf(t, { ends, isDue }) {
  const slot = iso(quarterOf(t));
  const files = new Model({ run: 'running', every: 15, since: quarterOf(t) - 1 }).files(); // Play was just before
  if (!isDue) files[FILES.STATE] = JSON.stringify({ v: 1, lastSlot: slot, log: [{ slot, at: slot, ms: 3000, result: 'ok', kinId: KIN }] });
  if (ends === undefined) return files;
  const note = { text: OLD_TEXT, until: iso(t + ends * HOUR), sure: true };
  const told = Object.fromEntries([KIN, ...OTHERS].map((id) => [id, { [SLEEP]: note, [DREAM]: note }]));
  return { ...files, [FILES.SCENE]: JSON.stringify({ v: 1, told }) };
}

/** What holds for every one of these runs. */
function checkRun({ platform, run, ms, home }, wrong) {
  more['ms in the longest run'] = Math.max(more['ms in the longest run'], ms);
  if (ms > RUN_MAX) wrong(`it took ${ms} ms`);
  const end = platform.calls.at(-1);
  if (run.code !== 0 || end?.call !== 'end' || end.body.outcome !== 'done') wrong(`it did not end well: ${run.said.slice(0, 300)}`);
  if (`${run.said}${JSON.stringify(end?.body)}`.includes(PRIVATE)) wrong('private text in the log or in kin end');
  if (app.readState(platform.files.get(FILES.STATE)).log[0]?.result !== 'ok') wrong('the send went wrong');
  if (home.leftovers().length) wrong(`temporary files stay behind: ${home.leftovers()}`);
}

/** The notes of the other Kins that are gone from scene.json, or were tried and wait. */
function checkOthers(told, others, wrong) {
  const isLeft = (kinId, key) => told[kinId]?.[key] && !told[kinId][key].failed;
  const done = OTHERS.flatMap((kinId) => [SLEEP, DREAM].filter((key) => !isLeft(kinId, key))).length;
  if (others === 'stay' && done > 0) wrong(`${done} notes of Kins that are not attached were changed`);
  if (others === 'some' && done === 0) wrong('no start would ever be done with the notes of other Kins');
  const name = 'notes of other Kins done in one start, at the least';
  if (others === 'some') more[name] = Math.min(more[name], done);
}

/** The question that waits for a take-back goes out when its time is over, and nothing of the take-back goes on during it. */
function checkWait({ calls }, wrong) {
  const [kins, ask] = ['kins', 'ask'].map((name) => calls.find(({ call }) => call === name));
  const ms = ask.at - kins.at;
  const name = 'ms from the list of Kins to a question that waits, at the most';
  more[name] = Math.max(more[name], ms);
  if (ms > LATER_MAX + STARTS_MS) wrong(`the question went out ${ms} ms after the Kins were asked for`);
  const backs = calls.filter(({ call }) => call === 'tell').map(({ at }) => at);
  if (backs.length !== 2 || backs.some((at) => at > ask.at)) wrong(`${backs.length} take-backs, at ${backs.map((at) => at - ask.at)} ms from the question`);
}

async function start([name, one]) {
  const wrong = (what) => part.note(null, `${name}: ${what}`);
  const { others, isTold, fault = () => null, container = 0, ends, wants = { [SLEEP]: LONGEST }, waits } = one;
  const startedAt = Date.now();
  const t = quarterOf(startedAt) + QUARTER + AFTER_SLOT;
  const home = openHome(officialKin());
  const platform = await openPlatform({ files: filesOf(t, one), kins: [KINS[0]] });
  Object.assign(platform, { fault, reply: () => REPLY });
  const env = { ...platform.envOf('load'), STRESS_SHIFT_MS: t - startedAt, STRESS_START_MS: container, ...notesEnv(wants) };
  const run = await home.run(withNotes.folder, { env });
  checkRun({ platform, run, ms: Date.now() - startedAt, home }, wrong);
  const { told } = JSON.parse(platform.files.get(FILES.SCENE));
  if (ends !== undefined) checkOthers(told, others, wrong);
  const isThere = platform.drawers.at(Date.now()).some(({ kinId, text }) => kinId === KIN && text === LONGEST.text);
  if (waits) checkWait(platform, wrong);
  if (isTold && !isThere) wrong('the chosen Kin did not get its note');
  totals[name] += 1;
  platform.close();
  home.remove();
}

await inParallel(Object.entries(CASES), (one) => start(one).catch((error) => part.note(null, `it threw ${error.stack}`)), Object.keys(CASES).length);
withNotes.remove();
part.finish(totals, more);
