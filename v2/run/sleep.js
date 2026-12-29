// sleep.json in one start: read once beside the other files, and changed only after a send. What an answer does, how long the
// app rests and what follows is decided in src/core/sleep/, and which dream counts or is to be asked in src/core/dream/. A send
// never fails because of it.
import { REST_MAX } from '../src/core/clock/config.js';
import { dreamNow, isDreamDue } from '../src/core/dream/dream.js';
import { YES } from '../src/core/field.js';
import { FILES } from '../src/core/saved.js';
import { FOLLOWS } from '../src/core/sleep/config.js';
import { savedSleep } from '../src/core/sleep/question.js';
import {
  readSleeps, restAfter, sleepAfter, sleepNow, whatFollows, withDream, withDreamAsked, withOutfitAsked, withWakeTime,
} from '../src/core/sleep/sleep.js';
import { wakeTime } from '../src/core/sleep/wake-time.js';
import { hasTimeToAsk } from './ask-kin.js';
import { readEarly } from './files.js';
import { SLEEP_WAIT_MS } from './limits.js';
import { savedByKin } from './saved-by-kin.js';

const SLEEP = { path: FILES.SLEEP, damagedPath: FILES.SLEEP_DAMAGED, key: 'sleeps', read: readSleeps };
/** What is saved of a question that is about to be asked. The one about the hour of waking up counts with its reply. */
const AS_ASKED = { [FOLLOWS.OUTFIT]: withOutfitAsked, [FOLLOWS.DREAM]: withDreamAsked };

/**
 * The sleep of one Kin in one send. `slot` is the quarter hour of the send: every rule goes by it.
 * @param {{ kinId: string, tz: string|null, slot: string }} send
 */
function sleepInSend({ kinId, tz, slot }, early, io) {
  const file = savedByKin(SLEEP, { kinId, ...early }, io);
  let last = null; // what counts of the sleep: as the question knew it, then as the answer left it

  return {
    /** The sentence about the saved sleep, for the question, or null. */
    known() {
      last = sleepNow(file.last(), slot);
      return savedSleep(last, tz);
    },
    /** Until when nothing is to be asked after this answer, or null. */
    rest: (said) => restAfter(last, said, slot, tz), // without the file nothing is known, so there is none
    /** Saves the answer, and returns the one question that follows. That one is about to be asked, which is saved with it. */
    async keep(said) {
      let follows = FOLLOWS.OUTFIT;
      const isSaved = await file.keep((saved) => {
        const before = sleepNow(saved, slot);
        last = sleepAfter(before, said, slot, /** @type {any} */ (dreamNow(before, slot)));
        follows = hasTimeToAsk(io) ? whatFollows(last, said, tz, isDreamDue(last, slot)) : FOLLOWS.NOTHING;
        return { sleeps: AS_ASKED[follows]?.(last) ?? last };
      });
      if (isSaved) return follows;
      if (said === YES) return FOLLOWS.NOTHING; // a count that is not saved would never end
      return follows === FOLLOWS.DREAM ? FOLLOWS.OUTFIT : follows; // a dream is saved with its sleep
    },
    /** What counts of the sleep: after `keep`, as the answer left it. */
    last: () => last,
    /** Saves the hour of waking up as the Kin wrote it. One that cannot be used counts as a question too. */
    keepWakeTime: (text) => file.keep((entry) => ({
      sleeps: withWakeTime(entry, wakeTime(text, { slot, tz, maxMin: REST_MAX })),
    })),
    /** Saves what the Kin said of the dream of that sleep: { said, text }. */
    keepDream: (dream) => file.keep((entry) => ({ sleeps: withDream(entry, dream) })),
  };
}

/** Begins to read sleep.json, beside the other files of a start. */
export function openSleep(io) {
  const early = readEarly(io, FILES.SLEEP);
  return {
    /** The file is there, or was waited for long enough. */
    ready: () => early.ready(SLEEP_WAIT_MS),
    /** What is saved of a Kin's sleep, or null. It throws when nobody knows: the file is late, unreadable or damaged. */
    of(kinId) {
      const text = early.fileText();
      if (text === undefined) throw new Error('not read');
      return readSleeps(text).sleeps[kinId] ?? null;
    },
    inSend: (send) => sleepInSend(send, early, io),
  };
}
