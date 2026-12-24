// Whether the person chose something else while the Kin was replying: the buttons and the Kin are read again, at once.
import { RUN } from '../src/core/clock/config.js';
import { readChosenKin, readRun } from '../src/core/clock/settings.js';
import { FILES } from '../src/core/saved.js';
import { read } from './files.js';

/** What one file says to a question about it. A file that cannot be read says nothing. */
async function says(path, readFile, isTrue, io) {
  try { return isTrue(readFile(await read(io, path))); } catch { return false; }
}

/** Whether the app is now paused or stopped, or has another Kin. When neither file can be read, a reply is kept. */
export async function hasChangedMind(kinId, io) {
  const answers = await Promise.all([
    says(FILES.RUN, readRun, ({ run }) => run !== RUN.RUNNING, io),
    says(FILES.CHOSEN_KIN, readChosenKin, (chosen) => chosen.kinId !== kinId, io),
  ]);
  return answers.includes(true);
}
