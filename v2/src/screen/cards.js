// The cards of what the app saves of a Kin: place and action, and the outfit. What an answer does is in core/place/place.js
// and core/outfit/outfit.js. The card of the sleep, in sleep-card.js, is drawn with the same parts.
import { ANSWER_STATUS } from '../core/field.js';
import { LAST_QUESTION, ONE_PIECE } from '../core/outfit/config.js';
import { $, setText } from './draw.js';
import { unsavedReply } from './last-reply.js';
import { isRunning } from './view.js';

const PLACE_CARD = {
  id: 'place',
  name: 'Place',
  none: 'No place yet',
  damaged: 'The saved places are damaged',
  nothing: (kin) => `The next send asks ${kin} where they are and what they are doing.`,
  unclear: 'The last reply was not clear about the place.',
  again: 'at the next send',
  known: savedText,
  unsaved: unsavedPlaceText,
};
const OUTFIT_CARD = {
  id: 'outfit',
  name: 'Outfit',
  none: 'No outfit yet',
  damaged: 'The saved outfits are damaged',
  nothing: (kin) => `Right after a reply, the app asks ${kin} what they are wearing.`,
  unclear: 'The last question had no clear answer.',
  failed: 'The last outfit question did not get through.',
  unreadable: (kin) => `${kin} answered about the outfit, but not in a form the app can read.`,
  again: 'after the next reply',
  known: savedText,
  unsaved: () => null,
};

/** The promise that follows a sentence, with the space before it. Nothing while the app does not send. */
export const asksAgain = ({ again }, view) => (isRunning(view) ? ` The app asks again ${again}.` : '');

/** What is known of the one the card is about, as [title, sentence]. `hasFailed`: the last question did not get through. */
function savedText(card, { since, checkedAt, status }, view) {
  const { hasFailed, now, times } = view;
  const { name } = card;
  const why = hasFailed ? card.failed : card.unclear;
  if (checkedAt === null) return [`${name} not known`, `${why}${asksAgain(card, view)}`];
  const checked = times.when(checkedAt, now);
  const next = `Last confirmed at ${checked}.${asksAgain(card, view)}`;
  if (status === ANSWER_STATUS.CHANGED) {
    return [`${name} changed`, `The new one is not known yet. This is the one from before. ${hasFailed ? `${why} ` : ''}${next}`];
  }
  if (status === ANSWER_STATUS.UNCONFIRMED) return [`${name} not confirmed`, `${why} ${next}`];
  return [`${name} confirmed`, `Confirmed at ${checked}.${since === checkedAt ? '' : ` The same since ${times.when(since, now)}.`}`];
}

/** Without anything saved: the first question is still to come or, by how the last one went, what came of it. */
function nothingText(card, last, view) {
  const { kin } = view;
  if (!last) return card.nothing(kin ? kin.name : 'the Kin');
  const why = { [LAST_QUESTION.FAILED]: card.failed, [LAST_QUESTION.UNREADABLE]: card.unreadable(kin ? kin.name : 'The Kin') }[last];
  return `${why ?? card.unclear}${asksAgain(card, view)}`;
}

/** The same when what the last reply told could not be saved. `old`: when what is saved was told, and in words, or null. */
export function unsavedText(card, reply, old, view) {
  const { now, times } = view;
  const text = `The ${times.when(reply.at, now)} reply could not be saved.`;
  if (!old) return [card.none, `${text}${asksAgain(card, view)}`];
  return [`${card.name} not confirmed`, `${text} This is from ${times.when(old.at, now)}${old.said ? `: ${old.said}` : '.'}`];
}

/** The same for the place, or null when it was saved. */
function unsavedPlaceText(file, saved, view) {
  const reply = unsavedReply(view, file);
  const from = saved ? [saved.checkedAt, saved.actionAt].filter(Boolean).sort().pop() : null;
  return reply && unsavedText(PLACE_CARD, reply, from ? { at: from, said: '' } : null, view);
}

/** The title and the sentence of a card. `saved` is what the file holds of the Kin, or null. */
function cardText(card, file, saved, view) {
  const { kinId, now, times } = view;
  if (file.isDamaged) return [card.damaged, `None can be shown. The app starts over${isRunning(view) ? `, and asks again ${card.again}` : ''}.`];
  if (!file.content) {
    return file.hasFailed ? [`${card.name} not known`, 'Kindroid did not give it to the panel, which tries again within a minute.']
      : [card.name, 'Reading what was saved.'];
  }
  const { lastQuestion = {} } = file.content; // only of the outfit
  const last = lastQuestion[kinId];
  if (!saved) return [card.none, nothingText(card, last, view)];
  const [title, sentence] = card.known(card, saved, { ...view, hasFailed: last === LAST_QUESTION.FAILED });
  const latest = file.hasFailed ? ` Kindroid did not give the panel the latest. This is what was known at ${times.when(file.readAt, now)}.` : '';
  return [title, sentence + latest];
}

/** What a file holds of the Kin, or null. */
export const savedIn = ({ byKin }, { kinId }) => (byKin && byKin[kinId]) || null;

/** Draws the title and the sentence of a card. */
export function drawCard(card, file, saved, view) {
  const [title, sentence] = card.unsaved(file, saved, view) || cardText(card, file, saved, view);
  setText(`${card.id}-title`, title);
  setText(`${card.id}-sentence`, sentence);
}

/** The same of a card with parts, which are there only with something saved. Returns what is saved, or null. */
function drawWithParts(card, file, view) {
  const saved = savedIn(file, view);
  drawCard(card, file, saved, view);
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
  const saved = drawWithParts(PLACE_CARD, file, view);
  if (!saved) return;
  drawPart('place', nameOf('Place', saved), saved.place);
  drawPart('action', 'Action', saved.action); // always of the last reply
  setText('action-note', saved.actionAt ? `at ${view.times.when(saved.actionAt, view.now)}` : '');
}

/** `sleep`: the one that still counts, or null. The outfit is asked once each time the Kin falls asleep, then not until it is awake. */
export function drawOutfit(view, file, sleep) {
  const isLeftAlone = sleep !== null && sleep.isAsleep && sleep.isOutfitAsked;
  const card = isLeftAlone ? { ...OUTFIT_CARD, again: `when ${view.kin ? view.kin.name : 'the Kin'} is awake` } : OUTFIT_CARD;
  const saved = drawWithParts(card, file, view);
  if (!saved) return;
  const isOnePiece = saved.lower === ONE_PIECE; // it stands in `upper`
  $('lower').parentElement.hidden = isOnePiece;
  drawPart('upper', nameOf(isOnePiece ? 'Clothes' : 'Upper', saved), saved.upper);
  if (!isOnePiece) drawPart('lower', nameOf('Lower', saved), saved.lower);
  drawPart('shoes', nameOf('Shoes', saved), saved.shoes);
  drawPart('accessories', nameOf('Accessories', saved), saved.accessories);
}
