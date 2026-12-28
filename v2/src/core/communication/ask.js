// Closed questions: the Kin completes one line of JSON, and only what it clearly filled in counts.
import { LEFT_OUT, NO, STILL_SAME, TEXT, YES, YES_EXPLAINED } from '../field.js';
import { ASK_LENGTH } from '../kindroid.js';
import { ANSWER_LENGTH, REPLY_LENGTH } from './config.js';
import { ANY_QUOTE, isSameName, nameIn, objectsIn, readAgain } from './json.js';

const slot = (field) => (field === TEXT ? '[...]' : `[${field.join('|')}]`);

/** A line for the Kin, in a question or a note. Nothing in it can pass for JSON or a slot; Kindroid removes angle brackets. */
export const plainLine = (line) => line.replace(/"/g, "'").replace(/[<>[\]{}\s\p{Cc}]+/gu, ' ').trim();

/**
 * The text of a closed question.
 * @param {{ title: string, lines: string[], fields: Record<string, string[]|'text'> }} question
 *   `fields` maps a name to its options, or to TEXT. The option `unknown` is how the Kin says that it cannot tell
 */
export function closedPrompt({ title, lines, fields }) {
  const kinds = Object.values(fields);
  const how = [kinds.some((kind) => kind !== TEXT) && 'one of its options', kinds.includes(TEXT) && 'a short text'].filter(Boolean).join(' or ');
  const template = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, slot(field)]));
  const prompt = [
    ...[title, ...lines].map(plainLine),
    `Replace each [...] with ${how}. Answer only with the JSON on one line.`,
    JSON.stringify(template),
  ].join('\n');
  if (prompt.length > ASK_LENGTH) throw new TypeError('the question is too long');
  return prompt;
}

const compact = (text) => text.toLowerCase().replace(/\s/g, '');
const withoutStop = (value) => value.trim().replace(/\.$/, '').trim();
/** Whether a value only repeats the template. */
const repeatsSlot = (value, field) => typeof value === 'string' && compact(withoutStop(value)) === compact(withoutStop(slot(field)));
const isUnfilled = (value, field) => repeatsSlot(value, field) ||
  (field === TEXT && typeof value === 'string' && /^([\s[\].…]*|\[a short text\])$/i.test(withoutStop(value)));

/** A value without the pair of brackets around the whole of it, that the Kin left from the template, or a full stop after them. */
const withoutSlot = (value) => value.trim().replace(/^\[((?:[^[\]]|\[[^[\]]*\])*)\]\s*\.?$/, '$1').trim();

/** What may follow an option: nothing, or a comma, a parenthesis or a dash, and its explanation. A hyphen is a dash only beside a space. */
const AFTER_OPTION = /^(?:$|\s*[,(]|\s*(?![-‐‑])\p{Pd}|\s+[-‐‑]|[-‐‑]\s)/u;
/** A word. What a hyphen joins is one. */
const WORD = /[\p{L}\p{M}\p{N}]+(?:[-‐‑][\p{L}\p{M}\p{N}]+)*/gu;
/** The words of a text, each with a space around it. */
const wordsOf = (text) => ` ${(text.match(WORD) ?? []).join(' ')} `;
/** A word in lower case, with JSON's own words for yes and no as those. */
const asOption = (word) => (word === 'true' ? YES : word === 'false' ? NO : word);

/**
 * The option that a value (in lower case) says, or null. With another one in the explanation, nothing is clear. A yes with
 * an explanation is YES_EXPLAINED where the options are STILL_SAME.
 */
function optionOf(value, options) {
  const names = options.map((option) => option.toLowerCase());
  const said = names.findIndex((name) => value.startsWith(name) && AFTER_OPTION.test(value.slice(name.length)));
  if (said < 0) return null;
  const explanation = wordsOf(value.slice(names[said].length));
  if (names.some((name, i) => i !== said && explanation.includes(wordsOf(name))) || names[said] === 'unknown') return null;
  return options === STILL_SAME && options[said] === YES && explanation.trim() ? YES_EXPLAINED : options[said];
}

/** What one value says, or null when it says nothing that can be used. */
function understood(value, field) {
  if (field === TEXT) {
    const text = typeof value === 'string' ? withoutSlot(value) : 'unknown';
    return /^(unknown|null)[.!]?$/i.test(text) ? null : [...text].slice(0, ANSWER_LENGTH).join('');
  }
  if (typeof value !== 'string' && typeof value !== 'boolean') return null;
  const said = withoutStop(withoutSlot(String(value))).toLowerCase().replace(WORD, asOption);
  return optionOf(said, field);
}

/**
 * What a reply fills in, by field: every different value once, null for unknown. None when it is said in a part that is
 * broken, unless the second reading reads the whole of it.
 */
function saidIn(reply, fields) {
  const text = reply.slice(0, REPLY_LENGTH);
  const objects = objectsIn(text);
  const again = readAgain(text, objects, Object.keys(fields), (name, value) => repeatsSlot(value, fields[name]));
  const all = again ?? objects.flatMap(({ object }) => Object.entries(object));
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => {
    const said = all.filter(([own]) => isSameName(own, name)).map(([, value]) => value);
    const mentions = (where) => [...where.matchAll(new RegExp(`["“”]${nameIn(name)}["“”]\\s*:`, 'gi'))].length;
    // None said twice, or in a part that was not read.
    const isClear = again !== null || mentions(text) === mentions(JSON.stringify(objects.map(({ object }) => object)));
    const filled = new Set(said.filter((value) => !isUnfilled(value, field)).map((value) => understood(value, field)));
    if (filled.has(YES_EXPLAINED)) filled.delete(YES); // the same yes, once without the explanation
    return [name, isClear ? [...filled] : []];
  }));
}

/**
 * The fields of a reply, each `null` when it is unknown. A field that is said twice with different values, or once more
 * in a part that is broken or cut off, is unknown too: choosing one would be a guess.
 * @param {string} reply
 * @param {Record<string, string[]|'text'>} fields the ones given to closedPrompt
 */
export function readAnswer(reply, fields) {
  return Object.fromEntries(Object.entries(saidIn(reply, fields)).map(([name, values]) => [name, values.length === 1 ? values[0] : null]));
}

const BETWEEN = '[\\s_\\\\\\p{Pd}]*'; // a space, a hyphen, a backslash, or nothing
/**
 * Whether a reply names a field anywhere, also in another spelling. A name of one word is a word of the Kin too ("I dreamed
 * of..."): that one names the field only when it stands in quotes, or with a colon behind it.
 */
function isNamed(name, reply) {
  const asField = `[${ANY_QUOTE}]${BETWEEN}${name}${BETWEEN}[${ANY_QUOTE}]|(?:^|[^\\p{L}\\p{N}])${name}${BETWEEN}:`;
  return new RegExp(name.includes('_') ? name.replaceAll('_', BETWEEN) : asField, 'iu').test(reply);
}

/**
 * readAnswer for a question about something saved: a field with options that the reply names nowhere, also not in a part
 * that is broken or in another spelling, is LEFT_OUT. That is not the same as unknown.
 */
export function readCheck(reply, fields) {
  const isLeftOut = (name) => fields[name] !== TEXT && !isNamed(name, reply);
  return Object.fromEntries(Object.entries(readAnswer(reply, fields)).map(([name, value]) => [name, isLeftOut(name) ? LEFT_OUT : value]));
}

/** Whether a reply has the form of an answer: at least one field is clearly filled in, if only with unknown. */
export const isReadable = (reply, fields) => Object.values(saidIn(reply, fields)).some((values) => values.length === 1);
