// The word `same` in an answer about something that is saved: when it stands for the saved text. Any other text stays as the Kin
// wrote it, for a rule that is too wide erases what it said. So it is read only when the words beside it add nothing.

/** The only words that may stand before `same`. */
const BEFORE_SAME = new Set(['the', 'still', 'exactly']);
/** Words that only point back to what was said before. */
const POINTS_BACK = new Set([...BEFORE_SAME, 'as', 'before', 'earlier', 'above', 'previously', 'saved', 'last', 'time', 'one', 'ones']);

/** In a saved text, one of these means that it names more than one thing. A dash is one only with a space beside it. */
const SIGNS_BETWEEN_THINGS = /[,;+&/]|\s\p{Pd}|\p{Pd}\s/u;
const WORDS_BETWEEN_THINGS = new Set((
  'and or plus with without over under above below beneath in inside outside on at of by near beside behind between next to from for').split(' '));

/** The words of a text without capitals and without the signs between them. */
const plainWords = (text) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const withoutPointing = (words) => words.filter((word) => !POINTS_BACK.has(word));

/** What a text that begins with `same`, or `still the same`, says beside it, as words. Null for any other text. */
function besideSame(text) {
  const words = plainWords(text);
  const at = words.findIndex((word) => !BEFORE_SAME.has(word));
  return words[at] === 'same' ? withoutPointing(words.slice(at + 1)) : null;
}

const namesOneThing = (text) => !SIGNS_BETWEEN_THINGS.test(text) && !plainWords(text).some((word) => WORDS_BETWEEN_THINGS.has(word));

/**
 * Whether some words are the whole of a text or, when that names one thing, its last words. Of a black jacket over a white
 * shirt the white shirt may be all that is left.
 */
function areOf(text, words) {
  const all = withoutPointing(plainWords(text));
  const before = all.length - words.length;
  return (before === 0 || (before > 0 && namesOneThing(text))) && words.every((word, i) => word === all[before + i]);
}

/**
 * What the Kin wrote in a field, with the saved text in place of `same`. That is unknown when nothing is saved there (null),
 * or when the question went without what is saved: then nobody asked whether it is still so (`asked` undefined).
 * @param {string|null} text
 * @param {string|null} saved
 * @param {any} asked what the Kin answered to whether it is still so
 * @param {{ names: string[], comparedWith?: (string|null)[] }} field `names`: the words that name the field and no thing.
 *   `comparedWith`: the texts that its words are compared with, when that is not the saved one alone
 */
export function inFull(text, saved, asked, { names, comparedWith = [saved] }) {
  const words = text === null ? null : besideSame(text);
  if (words === null) return text;
  const known = asked === undefined ? null : saved;
  if (words.length === 0 || (words.length === 1 && names.includes(words[0]))) return known;
  return known !== null && comparedWith.some((other) => other !== null && areOf(other, words)) ? known : text;
}
