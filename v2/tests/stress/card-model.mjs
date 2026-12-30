// What the cards of place and outfit say, written a second time from "In the panel" of docs/modules/place.md and outfit.md. Where they do
// not give the words, they are the ones that the owner has seen on the card. It imports nothing of the app.
import { ONE_PIECE } from './answers.mjs';
import { FAILED, KEPT, UNREADABLE } from './kept-model.mjs';
import { iso } from './part.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A saved time on a phone in UTC at the moment `now`: "09:15", and on another day "6 Aug, 09:15". */
export function whenOf(time, now) {
  const [day, clock] = [time.slice(0, 10), time.slice(11, 16)];
  return day === iso(now).slice(0, 10) ? clock : `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}, ${clock}`;
}

const WORDS = {
  place: {
    name: 'Place', none: 'No place yet', damaged: 'The saved places are damaged', unclear: 'The last reply was not clear about the place.',
    first: (kin) => `The next send asks ${kin} where they are and what they are doing.`, again: () => 'at the next send',
  },
  outfit: {
    name: 'Outfit', none: 'No outfit yet', damaged: 'The saved outfits are damaged', unclear: 'The last question had no clear answer.',
    first: (kin) => `Right after a reply, the app asks ${kin} what they are wearing.`,
    again: ({ kin, isAskedAsleep }) => (isAskedAsleep ? `when ${kin} is awake` : 'after the next reply'),
  },
};
const GOT_LOST = 'The last outfit question did not get through.';
const cannotRead = (kin) => `${kin} answered about the outfit, but not in a form the app can read.`;

/** How it went when nothing is saved, or null when nobody was asked yet. */
function withoutAny({ unclear }, { last, kin }) {
  if (!last) return null;
  return { [FAILED]: GOT_LOST, [UNREADABLE]: cannotRead(kin) }[last] ?? unclear;
}

/** What is said of a record, but for the promise: [title, sentence, whether a promise follows]. */
function aboutSaved({ name, unclear }, { saved, last, now }) {
  const { status, since, checkedAt } = saved;
  const why = last === FAILED ? GOT_LOST : unclear;
  if (checkedAt === null) return [`${name} not known`, why, true];
  const confirmed = `Last confirmed at ${whenOf(checkedAt, now)}.`;
  if (status === 'confirmed') {
    return [`${name} confirmed`, `Confirmed at ${whenOf(checkedAt, now)}.${since === checkedAt ? '' : ` The same since ${whenOf(since, now)}.`}`, false];
  }
  if (status === 'unconfirmed') return [`${name} not confirmed`, `${why} ${confirmed}`, true];
  const before = 'The new one is not known yet. This is the one from before.';
  return [`${name} changed`, [before, ...(last === FAILED ? [why] : []), confirmed].join(' '), true];
}

/** Of a reply about the place that place.json does not hold, though its run is over. */
function aboutUnsaved({ name, none }, { saved, unsaved, now }) {
  const lost = `The ${whenOf(unsaved, now)} reply could not be saved.`;
  if (!saved) return [none, lost, true];
  const latest = [saved.checkedAt, saved.actionAt].filter(Boolean).sort().at(-1);
  return [`${name} not confirmed`, `${lost} This is from ${whenOf(latest, now)}.`, false];
}

/**
 * The title and the sentence of a card. `topic`: place or outfit. `facts`: the name of the `kin`, what is `saved` of it or null, how the
 * `last` question went, the time of an `unsaved` reply, `isDamaged`, `isRunning`, `isAskedAsleep`: it sleeps, and was asked in this
 * sleep, and `now`.
 */
export function cardText(topic, facts) {
  const words = WORDS[topic];
  const { isDamaged, isRunning, saved, unsaved, kin } = facts;
  const again = words.again(facts);
  if (isDamaged) return [words.damaged, `None can be shown. The app starts over${isRunning ? `, and asks again ${again}` : ''}.`];
  if (!saved && !unsaved && !facts.last) return [words.none, words.first(kin)];
  const said = unsaved ? aboutUnsaved(words, facts) : saved ? aboutSaved(words, facts) : [words.none, withoutAny(words, facts), true];
  const [title, sentence, isOpen] = said;
  return [title, `${sentence}${isOpen && isRunning ? ` The app asks again ${again}.` : ''}`];
}

/** The lines of a card, by the id of their element: '' for one that is hidden. Those of a card without anything saved are all hidden. */
export function cardLines(topic, { saved, now }) {
  const before = saved?.status === 'changed' ? ' before' : '';
  const line = (id, name, text) => ({ [`${id}-name`]: saved ? name : '', [id]: saved ? (text ?? 'Not known') : '' });
  if (topic === 'place') {
    const at = saved?.actionAt ? `at ${whenOf(saved.actionAt, now)}` : '';
    return { ...line('place', `Place${before}`, saved?.place), ...line('action', 'Action', saved?.action), 'action-note': at };
  }
  const isOne = saved?.lower === ONE_PIECE;
  const [, ...others] = Object.keys(KEPT.outfit.fields).slice(0, 4);
  const lines = others.map((part) => line(part, `${part[0].toUpperCase()}${part.slice(1)}${before}`, saved?.[part]));
  return Object.assign(line('upper', `${isOne ? 'Clothes' : 'Upper'}${before}`, saved?.upper), ...lines, isOne && { 'lower-name': '', lower: '' });
}
