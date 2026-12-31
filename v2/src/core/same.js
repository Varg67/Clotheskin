// The word `same` in an answer about something that is saved: whether the words beside it add nothing. Any other text stays as the
// Kin wrote it, for a clumsy text that is true is better than an old one that is shown as confirmed.

/** The only words that may stand before `same`. */
const BEFORE_SAME = new Set(['the', 'still', 'exactly']);
/** Words that only point back to what was said before. */
const POINTS_BACK = new Set([...BEFORE_SAME, 'as', 'before', 'earlier', 'previously', 'saved', 'last', 'time', 'ones']);

/** A saved text names one thing in at most so many words, */
const THING_WORDS_MAX = 4;
/** and without one of these, which set two things beside each other. A dash is one only with a space beside it. */
const SIGNS_BETWEEN_THINGS = /[,;+&/]|\s\p{Pd}|\p{Pd}\s/u;
const WORDS_BETWEEN_THINGS = new Set((
  'and or plus with without over under underneath above below beneath atop across against along around at behind beside between by covered covering '
  + 'facing for from in inside into layered near next of on onto opposite outside overlooking through tied to tucked upon worn').split(' '));

/** The words of a text without capitals and without the signs between them. */
const plainWords = (text) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const withoutPointing = (words) => words.filter((word) => !POINTS_BACK.has(word));

/** What a text that begins with `same`, or `still the same`, says beside it, as words. Null for any other text. */
function besideSame(text) {
  const words = text === null ? [] : plainWords(text);
  const at = words.findIndex((word) => !BEFORE_SAME.has(word));
  return words[at] === 'same' ? withoutPointing(words.slice(at + 1)) : null;
}

/** Whether a text is `same` with nothing beside it, or with one of these words, which name no thing. */
export function pointsBack(text, names) {
  const words = besideSame(text);
  return words !== null && (words.length === 0 || (words.length === 1 && names.includes(words[0])));
}

/** How many words of a saved text stand before the words beside `same`, when it ends with them. Otherwise null. */
function wordsBefore(text, saved) {
  const words = besideSame(text) ?? [];
  if (words.length === 0 || saved === null) return null;
  const all = withoutPointing(plainWords(saved));
  const before = all.length - words.length;
  return words.every((word, i) => word === all[before + i]) ? before : null;
}

const namesOneThing = (text) => text.trim().split(/\s+/).length <= THING_WORDS_MAX
  && !SIGNS_BETWEEN_THINGS.test(text) && !plainWords(text).some((word) => WORDS_BETWEEN_THINGS.has(word));

/** Whether a text is `same` with the whole saved text (null: none). */
export const namesAgain = (text, saved) => wordsBefore(text, saved) === 0;

/** The same, or with its last words when it names one thing: of a jacket over a white shirt, the shirt may be all that is left. */
export const namesAgainInShort = (text, saved) => namesAgain(text, saved) || (wordsBefore(text, saved) !== null && namesOneThing(saved));
