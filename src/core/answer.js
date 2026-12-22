// Finds the Kin's own answer in what it wrote: one JSON object, however it was split, listed, grouped or put beside
// something else. Only the shape is repaired here. A cut-off answer stays an error, and no value is completed.
import { WEAR_SLOTS } from './constants.js';
import { readingFieldOf, normalizeSlot, looseGroupOf } from './vocabulary.js';
import { MAX_ANSWER_CHARS, objectParts, parseJsonObject } from './json.js';
import { isSpeech } from './phrases.js';
import { isOwnName, stripWrapping, trimEndPunctuation } from './text.js';
/** @import { Failure } from './json.js' */

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const meaningOf = (key) => readingFieldOf(key) || normalizeSlot(key) || looseGroupOf(key);
const describes = (value) => isPlainObject(value) && Object.keys(value).some(meaningOf);

/** @returns {{ ok: true, doc: Object<string, any>, locations: any[] } | Failure} */
export function parseAnswer(text, name) {
  const parsed = parseSplit(text) || parseWhole(text);
  if (!parsed.ok) return parsed;
  const value = oneObject(parsed.value);
  if (!value) return { ok: false, error: 'The answer must be a JSON object.' };
  const { doc, groups } = ownAnswer(value, name);
  if (isAboutAnother(value, name) || (Object.keys(value).length && !Object.keys(doc).some(meaningOf))) {
    return { ok: false, error: 'The answer does not describe the Kin.' };
  }
  const locations = locationValues(parsed.source || '').filter(({ path }) => groups.has(path)).map((found) => found.value);
  return { ok: true, doc, locations };
}

/** @typedef {{ ok: true, value: any, source?: string }} Parsed */

/** One object per line, each with other fields: read together. Null when they overlap (an example, then the answer). */
function parseSplit(text) {
  const source = objectParts(text);
  const parsed = source ? parseJsonObject(source, { includeSource: true }) : null;
  return parsed?.ok && oneObject(parsed.value) ? parsed : null;
}

/** @returns {Parsed | Failure} */
function parseWhole(text) {
  const parsed = parseJsonObject(text, { includeSource: true });
  if (parsed.ok) return parsed;
  const fields = answerLines(String(text ?? ''));
  return fields ? { ok: true, value: fields, source: JSON.stringify(fields) } : parsed;
}

/** An object, or a list of objects that never name the same thing twice. Anything else is null. */
function oneObject(value) {
  if (isPlainObject(value)) return value;
  if (!Array.isArray(value) || !value.length || !value.every(isPlainObject)) return null;
  if (value.length > 1 && value.some((part) => !Object.keys(part).length)) return null;
  const meanings = value.flatMap((part) => Object.keys(part).map((key) => meaningOf(key) || key));
  return value.length === 1 || new Set(meanings).size === meanings.length ? Object.assign({}, ...value) : null;
}

const FIELD_LINE = /^[\s*•-]*(?:\d+[.)]\s*)?[*_"]*([\p{L}][\p{L} _-]*?)[*_"]*\s*:\s*(.+)$/u;

/** "location: in the park", one known field on every line, as a list of one-field objects; or null. */
function answerLines(text) {
  if (text.length > MAX_ANSWER_CHARS || text.includes('{')) return null;
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('```'));
  const fields = lines.map((line) => FIELD_LINE.exec(line));
  if (fields.length < 2 || !fields.every((field) => field && meaningOf(field[1]))) return null;
  return fields.map((field) => ({ [field[1]]: lineValue(field[2].replace(/^[*_]+\s+|,$/g, '')) }));
}

function lineValue(value) {
  try { return JSON.parse(value); } catch { return value; }
}

const GROUP = /^(status|reading|result|response|answer|output|data|kin|character|scene|setting|appearance|look|state|current|now|self|me)$/i;
const WHO = /^(?:name|character|person|who|kin)$/i;

/** {"name":"Ari","location":…}: the whole answer is about somebody else. A nickname ("Bella" for Isabella) is the Kin. */
function isAboutAnother(doc, name) {
  const key = Object.keys(doc).find((k) => WHO.test(k) && typeof doc[k] === 'string' && /^\p{Lu}/u.test(doc[k].trim()));
  if (!name || !key) return false;
  const [given, own] = [doc[key].trim().toLowerCase(), name.toLowerCase()];
  return !isOwnName(given, name) && !own.includes(given) && !given.includes(own.split(' ')[0]) && given.slice(0, 3) !== own.slice(0, 3);
}

/**
 * {"Isa":{…}}, {"status":{…},"note":"ok"} and {"scene":{…},"appearance":{…}}: the parts that hold the Kin's answer, as one
 * object, and the keys they were under ('' is the top level). Another person's part is left out.
 */
function ownAnswer(doc, name) {
  const inner = Object.keys(doc).filter((key) => !meaningOf(key) && describes(doc[key]));
  const own = inner.filter((key) => isOwnName(key, name));
  const anyName = !name && Object.keys(doc).length === 1; // without the Kin's name, a single wrapper is taken as its own
  const groups = own.length ? own : inner.filter((key) => anyName || GROUP.test(key));
  const rest = Object.fromEntries(Object.entries(doc).filter(([key]) => !inner.includes(key)));
  return { doc: Object.assign({}, ...groups.map((key) => doc[key]).reverse(), rest), groups: new Set(['', ...groups]) };
}

const isLocationKey = (key) => readingFieldOf(key) === 'location';

/** Keeps `under` in step with a bracket; whether the token ends the reach of the last key. */
function enterOrLeave(under, token, key) {
  if (token === '{' || token === '[') under.push(key);
  if (token === '}' || token === ']') under.pop();
  return /^[{}[\],]$/.test(token);
}

/** Every location of the answer and the keys it is under. JSON.parse validates the source but keeps only the last
 * occurrence of a key. Walk its tokens so quoted braces, nested values and escaped key names stay scoped correctly.
 */
function locationValues(source) {
  const values = [];
  const under = []; // the key each open object or list belongs to, or null
  let text = null; // the last string, if it may be a key
  let key = null;
  let open = null; // a location whose value has not ended yet
  for (const match of source.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],:]/gs)) {
    const [token] = match;
    if (open && under.length === open.depth && /^[,}]$/.test(token)) {
      values.push({ path: open.path, value: JSON.parse(source.slice(open.start, match.index)) });
      open = null;
    }
    if (token === ':' && text !== null) {
      key = JSON.parse(text);
      if (!open && isLocationKey(key)) open = { start: match.index + 1, depth: under.length, path: under.filter((k) => k !== null).join('\n') };
    }
    text = token.startsWith('"') ? token : null;
    if (enterOrLeave(under, token, key)) key = null;
  }
  return values;
}

// ---- values that are not an observation
const TAGS = /<\/?(?:b|i|u|s|em|strong|p|br|span|div|mark|small|code|font)\b[^<>]*>/gi;
// A value that repeats the question or its format, or only hesitates, instead of answering.
const ECHO = new RegExp('^(?:<[^<>]+>|string|placeholder|value|example|unclear|uncertain|undetermined|not applicable'
  + '|at most \\d+ words\\b.*|(?:a )?short (?:-ing |noun )?phrases?\\b.*|(?:the )?place only|where you are|(?:your )?(?:body position|pose)'
  + '|what you are (?:doing|wearing)(?: now)?|your (?:hair|make-?up|action|location))$', 'i');
const VAGUE_PIECE = /^(?:(?:some|the|my|her|his)\s+)?(?:clothes|clothing|outfit|garments?|accessor(?:y|ies))$/i;

/** @type {(s: string, field: string) => boolean} */
const isEcho = (s, field) => ECHO.test(s)
  || (field === 'piece' ? VAGUE_PIECE.test(s) || WEAR_SLOTS.some((slot) => slot === s.toLowerCase()) : readingFieldOf(s) === field);

/** "IN THE PARK" -> "in the park". One short word may be a name or an abbreviation ("TV", "PARIS"). */
function withoutShouting(s, field) {
  const shouted = !/\p{Ll}/u.test(s) && /\p{Lu}{4}/u.test(s) && (/\s/.test(s) || field === 'pose' || field === 'action');
  return shouted ? s.toLowerCase() : s;
}

// The app's own look note repeated as a value: "Your hair right now (21:40 on Sunday): long black hair."
const OWN_NOTE = /^(?:(?:your|my) (?:outfit|hair|make-?up) right now(?:\s*\([^()]*\)|\s+\d{1,2}:\d{2} on \p{L}+)?\s*(?::|\bis\b|\bare\b)\s*)+/iu;

/** A value of the answer without tags or shouting, or null when it echoes the question or is speech.
 * @param {any} value @param {string} field A reading field, or 'piece' */
export function usableValue(value, field) {
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? usableValue(item, field) : item)).filter((item) => item !== null);
  if (typeof value !== 'string') return value;
  const s = value.replace(TAGS, ' ').trim().replace(OWN_NOTE, '');
  if (isEcho(trimEndPunctuation(stripWrapping(s)), field)) return null;
  if ((field === 'pose' || field === 'action') && isSpeech(s)) return null;
  return withoutShouting(s, field);
}
