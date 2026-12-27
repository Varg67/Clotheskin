// Closed questions: the Kin completes one line of JSON, and only what it clearly filled in counts.
import { LEFT_OUT, NO, STILL_SAME, TEXT, YES, YES_EXPLAINED } from '../field.js';
import { ASK_LENGTH } from '../kindroid.js';
import { ANSWER_LENGTH, REPLY_LENGTH } from './config.js';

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

/** The text of the object that opens at `start`, or null when it never closes. */
function objectAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString && char === '\\') i += 1;
    else if (char === '"') inString = !inString;
    else if (!inString && char === '{') depth += 1;
    else if (!inString && char === '}') depth -= 1;
    if (depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** What JSON has for a real line break or tab, and for the backslash that Markdown puts before an underscore. */
const mendedChar = (part) => (part.startsWith('\\') ? part.replace('\\_', '_') : JSON.stringify(part).slice(1, -1));
/** The three slips that leave no doubt: those inside a text or a name, and a comma after the last field. */
const mended = (text) => text.replace(/"(?:\\.|[^"\\])*"|,(?=\s*\})/g, (part) => (
  part === ',' ? '' : part.replace(/\\.|[\n\r\t]/g, mendedChar)));

/** An object as JSON, also with the curly quotes that a phone or a model may put. */
function parse(text) {
  for (const candidate of [text, mended(text), mended(text.replace(/[“”]/g, '"'))]) {
    try { return JSON.parse(candidate); } catch { /* the next one */ }
  }
  return null;
}

const LOOKS_LIKE_JSON = /^\{\s*(["“”']|[\w\\]+\s*:)/;
const BEGINNING = 100; // characters that tell

/** The objects of a reply. One that is broken or cut off is passed over whole: what is nested in it is not an answer. */
function objectsIn(text) {
  const found = [];
  for (let start = text.indexOf('{'); start >= 0;) {
    const source = objectAt(text, start);
    const object = source && parse(source);
    if (object) found.push(object);
    const isJson = object || LOOKS_LIKE_JSON.test(text.slice(start, start + BEGINNING));
    if (isJson && !source) break;
    start = text.indexOf('{', isJson ? start + source.length : start + 1);
  }
  return found;
}

const compact = (text) => text.toLowerCase().replace(/\s/g, '');
const withoutStop = (value) => value.trim().replace(/\.$/, '').trim();
const isUnfilled = (value, field) => typeof value === 'string' && (field === TEXT
  ? /^([\s[\].…]*|\[a short text\])$/i.test(withoutStop(value))
  : compact(withoutStop(value)) === compact(slot(field)));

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

/** A name in one form: the Kin may write it in other capitals, or with the backslash of Markdown. */
const plainName = (name) => name.replaceAll('\\_', '_').toLowerCase();
/** The pattern of a name in the text of a reply, where JSON writes that backslash twice. */
const nameIn = (name) => name.replaceAll('_', '\\\\{0,2}_');

/** What a reply fills in, by field: every different value once, null for unknown. None when it is said in a part that is broken. */
function saidIn(reply, fields) {
  const text = reply.slice(0, REPLY_LENGTH);
  const objects = objectsIn(text);
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => {
    const said = objects.flatMap(Object.entries).filter(([key]) => plainName(key) === plainName(name)).map(([, value]) => value);
    const mentions = (where) => [...where.matchAll(new RegExp(`["“”]${nameIn(name)}["“”]\\s*:`, 'gi'))].length;
    const isClear = mentions(text) === mentions(JSON.stringify(objects)); // none said twice, or in a part that was not read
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

/** Whether a reply names a field anywhere, also with a space, a hyphen, a backslash or nothing between its words. */
const isNamed = (name, reply) => new RegExp(name.replaceAll('_', '[\\s_\\\\\\p{Pd}]*'), 'iu').test(reply);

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
