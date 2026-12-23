import { RUN } from '../src/core/clock/config.js';
import { readSettings } from '../src/core/clock/records.js';
import { FILES } from '../src/core/saved.js';
import { read } from './files.js';

/** Whether the settings now say paused, stopped or another Kin. Unreadable settings say nothing, so a reply is kept. */
export async function hasChangedMind(kinId, io) {
  try {
    const settings = readSettings(await read(io, FILES.SETTINGS));
    return settings.run !== RUN.RUNNING || settings.kinId !== kinId;
  } catch {
    return false;
  }
}
