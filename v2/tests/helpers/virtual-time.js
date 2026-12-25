// A clock for a Kindroid in memory. What takes time side by side takes the time of the longest, as with real calls, and a day
// passes in milliseconds.
import { setImmediate } from 'node:timers';

/**
 * `holder.t` is the time in ms, and may also be set from outside between two waits. `takes(ms)` is over that much later, and
 * `stop()` forgets everything that is still waited for.
 */
export function virtualTime(holder) {
  let waiting = [];
  let isGoing = false;
  /** Everything that could be done at this moment is done: on to the next one. */
  const goOn = () => {
    if (waiting.length === 0) { isGoing = false; return; }
    const next = waiting.reduce((first, one) => (one.at < first.at ? one : first));
    waiting.splice(waiting.indexOf(next), 1);
    holder.t = Math.max(holder.t, next.at);
    next.done();
    setImmediate(goOn);
  };
  return {
    takes: (ms) => new Promise((done) => {
      waiting.push({ at: holder.t + ms, done });
      if (!isGoing) setImmediate(goOn);
      isGoing = true;
    }),
    stop: () => { waiting = []; },
  };
}
