// After a send that had a reply: is the Kin still wearing the saved outfit, and if not, what is it wearing? What an answer
// does is decided in src/core/outfit/outfit.js. Nothing here touches the clock or its record.
import { closedPrompt } from '../src/core/communication/ask.js';
import { afterDescription, afterSame, isDescribed, readOutfits, withOutfit } from '../src/core/outfit/outfit.js';
import { DESCRIBE_QUESTION, sameQuestion } from '../src/core/outfit/question.js';
import { FILES } from '../src/core/saved.js';
import { ask } from './ask-kin.js';
import { hasChangedMind } from './changed-mind.js';
import { openFile, read, write } from './files.js';
import { LAST_ASK_MS } from './limits.js';

const hasTime = (io) => io.elapsed() <= LAST_ASK_MS;

async function openOutfits(io) {
  const text = await read(io, FILES.OUTFIT, LAST_ASK_MS);
  const saved = openFile(readOutfits, text);
  if (saved) return saved;
  await write(io, FILES.OUTFIT_DAMAGED, text, LAST_ASK_MS);
  await write(io, FILES.OUTFIT, JSON.stringify(readOutfits(null)));
  return readOutfits(null);
}

/** The outfit after the questions it needs, or null when the settings changed meanwhile: then no answer counts. */
async function askAbout(saved, kinId, io) {
  let outfit = saved;
  /** Asks, and gives the answer to `use`. Whether the settings still say so. */
  const question = async (closed, use) => {
    const { fields } = await ask({ kinId, question: closedPrompt(closed), fields: closed.fields, once: true }, io);
    if (await hasChangedMind(kinId, io)) return false;
    if (fields) use(fields);
    return true;
  };
  if (isDescribed(outfit)) {
    let answer = null; // a question that failed has no clear answer either
    if (!await question(sameQuestion(outfit), (fields) => { answer = fields.same_outfit; })) return null;
    outfit = afterSame(outfit, answer, io.now().toISOString());
  }
  if (!isDescribed(outfit) && hasTime(io)) {
    const describe = (fields) => { outfit = afterDescription(outfit, fields, io.now().toISOString()); };
    if (!await question(DESCRIBE_QUESTION, describe)) return null;
  }
  return outfit;
}

/** Asks about the outfit when there is time, and saves what changed. It never throws: the next send asks again. */
export async function checkOutfit(kinId, io) {
  if (!hasTime(io)) return;
  try {
    const saved = await openOutfits(io);
    if (!hasTime(io)) return;
    const last = saved.outfits[kinId] ?? null;
    const outfit = await askAbout(last, kinId, io);
    if (outfit && outfit !== last) await write(io, FILES.OUTFIT, JSON.stringify(withOutfit(saved, kinId, outfit)));
  } catch {
    io.log('the outfit waits for the next send');
  }
}
