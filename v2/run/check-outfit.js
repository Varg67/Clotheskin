// After a send that had a reply: what the Kin is wearing. What an answer does is decided in src/core/outfit/outfit.js.
// Nothing here touches the clock or its record.
import { outfitAfter, readOutfits } from '../src/core/outfit/outfit.js';
import { outfitQuestion } from '../src/core/outfit/question.js';
import { FILES } from '../src/core/saved.js';
import { ask } from './ask-kin.js';
import { hasChangedMind } from './changed-mind.js';
import { read } from './files.js';
import { LAST_ASK_MS } from './limits.js';
import { savedAnswer } from './saved-answer.js';

const OUTFIT = {
  path: FILES.OUTFIT,
  damagedPath: FILES.OUTFIT_DAMAGED,
  key: 'outfits',
  read: readOutfits,
  question: outfitQuestion,
  after: outfitAfter,
};

const hasTime = (io) => io.elapsed() <= LAST_ASK_MS;

/** Asks about the outfit when there is time, and saves the answer. It never throws: the next send asks again. */
export async function checkOutfit({ kinId, tz }, io) {
  if (!hasTime(io)) return;
  try {
    const text = await read(io, FILES.OUTFIT, LAST_ASK_MS);
    if (!hasTime(io)) return;
    const outfit = savedAnswer(OUTFIT, { kinId, tz, fileText: () => text }, io);
    const reply = await ask({ kinId, question: outfit.question, once: true }, io);
    if (!await hasChangedMind(kinId, io)) await outfit.keep(reply.text ?? ''); // a question that failed has no clear answer either
  } catch {
    io.log('the outfit waits for the next send');
  }
}
