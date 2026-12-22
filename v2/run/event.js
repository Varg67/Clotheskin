// What started a run: one line of JSON on stdin.
import { TEST_ACTION } from '../src/core/connection/config.js';

/**
 * The event, or null when it is missing or broken. It does not wait for the end of the stream, which may never come,
 * and never longer than `limitMs`: the clock must not depend on it.
 * @param {import('node:stream').Readable} stream
 */
export function readEvent(stream, limitMs) {
  return new Promise((resolve) => {
    let text = '';
    const finish = (event) => {
      clearTimeout(limit);
      stream.destroy(); // an open stdin would keep the run alive
      resolve(event);
    };
    const limit = setTimeout(finish, limitMs, null);
    stream.on('error', () => finish(null));
    stream.on('end', () => finish(null));
    stream.on('close', () => finish(null));
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      text += chunk;
      try { finish(JSON.parse(text)); } catch { /* the rest is still to come, or it is not JSON */ }
    });
  });
}

/** Whether the person asked for the test with the Kin. Everything else is a normal start. */
export const isKinTest = (event) => event?.trigger === 'action' && event.action === TEST_ACTION;
