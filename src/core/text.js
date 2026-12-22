import { NOT_DESCRIBED } from './constants.js';

// Invisible characters a model may leak (zero-width space, word joiner, byte-order mark, soft hyphen). The zero-width
// joiner is kept: emoji sequences need it.
const INVISIBLE = /[\u200B\u2060\uFEFF\u00AD]/g;
/** Never ends in half of an emoji (a lone surrogate) after a cut. */
const dropHalfChar = (s) => s.replace(/[\uD800-\uDBFF]$/, '');

export function capitalizeFirst(s) {
  const str = String(s ?? '');
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

/** Drops invisible characters, collapses whitespace, trims and caps the length (never half an emoji). */
export function cleanString(s, max = 200) {
  return dropHalfChar(String(s ?? '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().slice(0, max));
}

/** One line, at most `max` characters, marked with "…" when cut. */
export function oneLine(text, max = 500) {
  const s = String(text ?? '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return `${dropHalfChar(s.slice(0, max - 1))}…`;
}

/** A field meant for the Kin is prose. Never pass through a serialized object or array of JSON values. */
export function isPlainFact(value) {
  return typeof value === 'string' && !/[{}]|\[\s*["{[]|["]\s*:/.test(value);
}

/** "in the kitchen" -> "In the kitchen." No period after one already there, or after the "…" of a cut. */
export function toSentence(s) {
  const str = String(s ?? '');
  return capitalizeFirst(/[.!?…]$/.test(str) ? str : `${str}.`);
}

/** Present posture and activity together, dropping the shorter phrase when it repeats part of the other. */
/** @param {{ pose?: string|null, action?: string|null }} [motion] */
export function describeDoing({ pose, action } = {}) {
  const p = pose ? pose.toLowerCase() : '';
  const a = action ? action.toLowerCase() : '';
  const parts = [];
  if (pose && !(a && a !== p && containsPhrase(a, p))) parts.push(pose);
  if (action && !(p && containsPhrase(p, a))) parts.push(action);
  return parts.length ? toSentence(parts.join(', ')) : NOT_DESCRIBED.doing;
}

/** Whole words only: "sitting" repeats "sitting by the window", but not "babysitting". */
function containsPhrase(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(text);
}

/** Cuts at a word boundary and marks the cut with "…". */
export function clipWords(s, max) {
  return s.length > max ? `${dropHalfChar(s.slice(0, max).replace(/\s+\S*$/, '').slice(0, max - 1))}…` : s;
}

/** Drops the punctuation and spaces at the end ("in the kitchen." -> "in the kitchen"). */
export const trimEndPunctuation = (s) => s.replace(/[.;,!?\s]+$/, '');

/** Drops what a model wraps a value in: markdown emphasis, quotes and brackets ("**'in the kitchen'**"). */
export const stripWrapping = (s) => s.replace(/^[\s*_"'“”‘’()[\]]+/, '').replace(/[\s*_"'“”‘’()[\]]+$/, '');

/** "a" / "a and b" / "a, b and c". */
export function joinNatural(list) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}


// What a model writes when it has nothing to say: "unknown", "none", "n/a", "---", "???", "not mentioned".
const NOTHING = ['unknown', 'unspecified', 'undefined', 'null', 'none', 'nothing', 'n\\/?a', '-+', '\\?+'];
const NOT_STATED = ['mentioned', 'specified', 'stated', 'known', 'visible', 'described'];

/**
 * A regular expression for a whole value that says nothing: the words above, "not <one of notWords>", and the
 * `extra` alternatives (regular-expression source). Case is ignored.
 * @param {{ extra?: string[], notWords?: string[] }} [words]
 */
export function nothingSaid({ extra = [], notWords = NOT_STATED } = {}) {
  return new RegExp(`^(${[...NOTHING, ...extra, `not (${notWords.join('|')})`].join('|')})$`, 'i');
}

// "no change", "the same shirt as before", "same as always": nothing new, so the last known value stays.
const BEFORE = '(?:before|earlier|always|usual|ever)';
export const UNCHANGED = new RegExp(`^(?:still\\s+)?(?:(?:the|her|his|my|their)\\s+)?(?:unchanged(?: .*)?|no (?:real |visible )?changes?(?: .*)?`
  + `|nothing(?: has)? changed|(?:has |have )?not changed|same(?:\\s+(?!as\\b)[\\p{L}-]+){0,3}(?:\\s+as\\s+${BEFORE})?|as ${BEFORE})$`, 'iu');

const letters = (s) => String(s ?? '').normalize('NFC').replace(/’/g, "'").replace(/[^\p{L}\p{M}\p{N}\s'.-]/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** Whether `text` is the Kin's name: whole or only the first name, without the emoji a name may carry. */
export function isOwnName(text, name) {
  const [own, given] = [letters(name), letters(text)];
  return own !== '' && (given === own || given === own.split(' ')[0]);
}

/** Also "not sure" and "not clear": a value that hesitates says nothing either. */
export const NOT_STATED_OR_UNSURE = [...NOT_STATED, 'sure', 'clear'];

/**
 * Stable FNV-1a fingerprint used to deduplicate sleep observations and look notes.
 * The persisted marks depend on this algorithm and its eight-character hex output.
 */
export function sentenceMark(text) {
  let hash = 0x811c9dc5;
  for (const character of String(text ?? '')) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

