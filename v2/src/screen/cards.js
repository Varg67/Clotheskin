// The cards of what the app saves of a Kin: place and action, and the outfit. What an answer does is in core/place/place.js
// and core/outfit/outfit.js.
import { ANSWER_STATUS } from '../core/field.js';
import { ONE_PIECE } from '../core/outfit/config.js';
import { $, setText } from './draw.js';

const PLACE_CARD = {
  id: 'place',
  name: 'Place',
  damaged: 'The saved places are damaged',
  nothing: (kin) => `The next send asks ${kin} where they are and what they are doing.`,
  unclear: 'The last reply was not clear about the place.',
  again: 'at the next send',
};
const OUTFIT_CARD = {
  id: 'outfit',
  name: 'Outfit',
  damaged: 'The saved outfits are damaged',
  nothing: (kin) => `Right after a reply, the app asks ${kin} what they are wearing.`,
  unclear: 'The last question had no clear answer.', // or it failed
  again: 'after the next reply',
};

/** What is known of the one the card is about, as [title, sentence]. */
function savedText({ name, unclear, again }, { since, checkedAt, status }, { now, times }) {
  if (checkedAt === null) return [`${name} not known`, `${unclear} The app asks again ${again}.`];
  const checked = times.when(checkedAt, now);
  const next = `Last confirmed at ${checked}. The app asks again ${again}.`;
  if (status === ANSWER_STATUS.CHANGED) return [`${name} changed`, `The new one is not known yet. This is the one from before. ${next}`];
  if (status === ANSWER_STATUS.UNCONFIRMED) return [`${name} not confirmed`, `${unclear} ${next}`];
  return [`${name} confirmed`, `Confirmed at ${checked}.${since === checkedAt ? '' : ` The same since ${times.when(since, now)}.`}`];
}

/** The title and the sentence of a card. `saved` is what the file holds of the Kin, or null. */
function cardText(card, file, saved, view) {
  const { kin, now, times } = view;
  if (file.isDamaged) return [card.damaged, `None can be shown. The app starts over, and asks again ${card.again}.`];
  if (!file.byKin) {
    return file.hasFailed ? [`${card.name} not known`, 'Kindroid did not give it to the panel, which tries again within a minute.']
      : [card.name, 'Reading what was saved.'];
  }
  if (!saved) return [`No ${card.id} yet`, card.nothing(kin ? kin.name : 'the Kin')];
  const [title, sentence] = savedText(card, saved, view);
  const latest = file.hasFailed ? ` Kindroid did not give the panel the latest. This is what was known at ${times.when(file.readAt, now)}.` : '';
  return [title, sentence + latest];
}

/** Draws a card but for its parts, and returns what is saved of the Kin, or null. */
function drawCard(card, file, view) {
  const saved = (file.byKin && file.byKin[view.kinId]) || null;
  const [title, sentence] = cardText(card, file, saved, view);
  setText(`${card.id}-title`, title);
  setText(`${card.id}-sentence`, sentence);
  $(`${card.id}-parts`).hidden = !saved;
  return saved;
}

/** One line of a card. `text` is what the Kin said, null when it did not say. */
function drawPart(id, name, text) {
  setText(`${id}-name`, name);
  setText(id, text ?? 'Not known');
  $(id).classList.toggle('unknown', text === null);
}

/** After a change without the new one, what is shown is what was there before, and its name says so. */
const nameOf = (name, { status }) => (status === ANSWER_STATUS.CHANGED ? `${name} before` : name);

export function drawPlace(view, file) {
  const saved = drawCard(PLACE_CARD, file, view);
  if (!saved) return;
  drawPart('place', nameOf('Place', saved), saved.place);
  drawPart('action', 'Action', saved.action); // always of the last reply
  setText('action-note', saved.actionAt ? `at ${view.times.when(saved.actionAt, view.now)}` : '');
}

export function drawOutfit(view, file) {
  const saved = drawCard(OUTFIT_CARD, file, view);
  if (!saved) return;
  const isOnePiece = saved.lower === ONE_PIECE; // it stands in `upper`
  $('lower').parentElement.hidden = isOnePiece;
  drawPart('upper', nameOf(isOnePiece ? 'Clothes' : 'Upper', saved), saved.upper);
  if (!isOnePiece) drawPart('lower', nameOf('Lower', saved), saved.lower);
  drawPart('shoes', nameOf('Shoes', saved), saved.shoes);
  drawPart('accessories', nameOf('Accessories', saved), saved.accessories);
}
