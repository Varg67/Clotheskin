// The question of the clock: where the Kin is and what it is doing. What an answer does is decided in src/core/place/place.js.
// The clock never waits for place.json and never fails because of it.
import { closedPrompt, readAnswer } from '../src/core/communication/ask.js';
import { directed } from '../src/core/communication/directive.js';
import { afterAnswer, readPlaces, withPlace } from '../src/core/place/place.js';
import { placeQuestion } from '../src/core/place/question.js';
import { FILES } from '../src/core/saved.js';
import { openFile, write } from './files.js';
import { LAST_SAVE_MS } from './limits.js';

async function save(path, text, io) {
  if (io.elapsed() > LAST_SAVE_MS) throw new Error('no time');
  await write(io, path, text);
}

/** Starts to read place.json, beside what the clock does before its question. */
export function openPlace({ kinId, tz }, io) {
  let text; // of the file; null when there is none yet, undefined while it could not be read
  io.kin.read(FILES.PLACE).then((found) => { text = found; }, () => io.log('the places could not be read'));
  let asked = null; // what the question was made with: a file that arrives later was not in it

  return {
    /** The question for the Kin. Without the file it goes without the saved place. */
    question({ name }) {
      const saved = text === undefined ? null : openFile(readPlaces, text);
      const last = saved?.places[kinId] ?? null;
      const question = placeQuestion(last?.place ?? null);
      asked = { text, saved, last, fields: question.fields };
      return closedPrompt(directed(question, { name, tz, now: io.now() }));
    },
    /** Saves what the reply says. It never throws. What was not read is not overwritten. */
    async keep(reply) {
      const { text: before, saved, last, fields } = asked;
      if (before === undefined) return;
      const place = afterAnswer(last, readAnswer(reply, fields), io.now().toISOString());
      try {
        if (!saved) await save(FILES.PLACE_DAMAGED, before, io);
        const places = saved ?? readPlaces(null);
        if (place || !saved) await save(FILES.PLACE, JSON.stringify(place ? withPlace(places, kinId, place) : places), io);
      } catch {
        io.log('the place was not saved');
      }
    },
  };
}
