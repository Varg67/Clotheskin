// The outfit of the Kin: when outfit.json is read, and its card. What an answer does is in core/outfit/outfit.js.
import { ANSWER_STATUS } from '../core/field.js';
import { ONE_PIECE } from '../core/outfit/config.js';
import { readOutfits } from '../core/outfit/outfit.js';
import { FILES } from '../core/saved.js';
import { RUN_ENDS_MS } from './config.js';
import { $, setText } from './draw.js';
import { parse } from './store.js';

/**
 * What outfit.json holds. The run saves it some time after the start shows in state.json, but before the run ends. So it
 * is read with the readings of the store from the moment a start is seen until one that began after that run's end, and
 * then not again before the next start. A reading that fails says nothing about the connection.
 */
export class Outfits {
  constructor({ bridge, now, changed }) {
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.byKin = null; // the outfits by the id of their Kin; null when never read or damaged
    this.isDamaged = false;
    this.hasFailed = false; // the last reading
    this.readAt = null; // when the last good reading began
    this.startAt = undefined; // the last start seen, as state.json has it
    this.runEndsAt = 0;
    this.isDue = true;
    this.isReading = false;
  }

  /** After a reading of the store, with the last start it knows. */
  async follow(startAt) {
    const began = this.now();
    if (startAt !== this.startAt) Object.assign(this, { startAt, runEndsAt: began + RUN_ENDS_MS, isDue: true });
    if (!this.isDue || this.isReading) return;
    this.isReading = true;
    try {
      const file = parse(readOutfits, await this.bridge.read(FILES.OUTFIT));
      this.byKin = file && file.outfits;
      this.isDamaged = file === null;
      this.hasFailed = false;
      this.readAt = began;
      if (began >= this.runEndsAt) this.isDue = false;
    } catch {
      this.hasFailed = true;
    }
    this.isReading = false;
    this.changed();
  }
}

function unknownText({ isDamaged, hasFailed }) {
  if (isDamaged) return ['The saved outfits are damaged', 'None can be shown. The app starts over, and asks again after the next reply.'];
  return hasFailed ? ['Outfit not known', 'Kindroid did not give it to the panel, which tries again within a minute.'] : ['Outfit', 'Reading what was saved.'];
}

/** The card in words: { title, sentence, outfit, isOld }. `outfit` is null when there is none to show. */
function outfitText({ kinId, kin, now, times }, outfits) {
  const said = (title, sentence, outfit = null) => (
    { title, sentence, outfit, isOld: outfit !== null && outfit.status === ANSWER_STATUS.CHANGED });
  if (!outfits.byKin) return said(...unknownText(outfits));
  const name = kin ? kin.name : 'the Kin';
  const outfit = outfits.byKin[kinId];
  if (!outfit) return said('No outfit yet', `Right after a reply, the app asks ${name} what they are wearing.`);

  const checked = times.when(outfit.checkedAt, now);
  const latest = outfits.hasFailed ? ` Kindroid did not give the panel the latest. This is what was known at ${times.when(outfits.readAt, now)}.` : '';
  const again = `Last confirmed at ${checked}. The app asks again after the next reply.${latest}`;
  if (outfit.status === ANSWER_STATUS.CHANGED) return said('Outfit changed', `The new one is not known yet. This is the one from before. ${again}`, outfit);
  if (outfit.status === ANSWER_STATUS.UNCONFIRMED) return said('Outfit not confirmed', `The last question had no clear answer. ${again}`, outfit);
  const same = outfit.since === outfit.checkedAt ? '' : ` The same since ${times.when(outfit.since, now)}.`;
  return said('Outfit confirmed', `Confirmed at ${checked}.${same}${latest}`, outfit);
}

/** The lines of the card: [id, name, text or null], a text for what the Kin said. One piece stands in `upper` and has no `lower`. */
function partsOf({ upper, lower, shoes, accessories }) {
  const isOnePiece = lower === ONE_PIECE;
  return [
    ['upper', isOnePiece ? 'Clothes' : 'Upper', upper],
    ...(isOnePiece ? [] : [['lower', 'Lower', lower]]),
    ['shoes', 'Shoes', shoes],
    ['accessories', 'Accessories', accessories],
  ];
}

export function drawOutfit(view, outfits) {
  const { title, sentence, outfit, isOld } = outfitText(view, outfits);
  setText('outfit-title', title);
  setText('outfit-sentence', sentence);
  $('outfit').hidden = !outfit;
  if (!outfit) return;
  $('lower').parentElement.hidden = outfit.lower === ONE_PIECE;
  partsOf(outfit).forEach(([id, name, text]) => {
    setText(`${id}-name`, isOld ? `${name} before` : name);
    setText(id, text ?? 'Not known');
    $(id).classList.toggle('unknown', text === null);
  });
}
