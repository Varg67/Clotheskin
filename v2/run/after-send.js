// The one question that may follow a send with a reply. Which one is decided in src/core/sleep/sleep.js.
import { FOLLOWS } from '../src/core/sleep/config.js';
import { checkDream } from './check-dream.js';
import { checkOutfit } from './check-outfit.js';
import { checkWakeTime } from './check-wake-time.js';

/**
 * @param {{ kinId: string, tz: string|null, follows: string, sleep: object }} answered the Kin that replied, one of FOLLOWS,
 *   and its sleep in this send (sleep.js)
 */
export async function afterSend(answered, io) {
  if (answered.follows === FOLLOWS.WAKE_TIME) await checkWakeTime(answered, io);
  if (answered.follows === FOLLOWS.DREAM) await checkDream(answered, io);
  if (answered.follows === FOLLOWS.OUTFIT) await checkOutfit(answered, io);
}
