// Interpret a Kin's reading and format its card. The wardrobe can carry prior observations onto the card.
// Sharing uses a separate projection of what the current answer actually confirms.
import { ACCESSORY_SLOTS, BAG_SLOT, CLOTHING_SLOTS, NOT_DESCRIBED } from './constants.js';
import { readingFieldOf, normalizeSlot, looseGroupOf, isPortugueseKey } from './vocabulary.js';
import { cleanString, capitalizeFirst, describeDoing, joinNatural, nothingSaid, stripWrapping, trimEndPunctuation } from './text.js';
import { cleanLocation, describeLocation, cleanPose, cleanAction, isPlaceNotPose, endedPosture, cleanHair, cleanMakeup, describeHair, describeMakeup } from './phrases.js';
import { currentObservation } from './scene.js';
import { parseJsonObject } from './json.js';
import { looksCopiedFromExample } from './prompt.js';
/** @import { Failure } from './json.js' */

/** Accessories in reading order, then bags. (Clothing is ordered in describeOutfit, with underwear where it shows.) */
const ACCESSORY_ORDER = [...ACCESSORY_SLOTS, BAG_SLOT, 'accessories'];
const CLOTHING_SLOT_SET = new Set(['headwear', 'topwear', 'bottomwear', 'footwear', 'topunderwear', 'bottomunderwear', 'clothing']);
// Beside the slots, an outfit holds how the Kin is ("barefoot", "shirtless") and whether it said it wears nothing.
const STATES = '_states';
const NAKED_KEY = '_naked';

const PLACEHOLDER = nothingSaid({ extra: ['no\\s.*'] }); // "no shoes" is not a piece either
// "unknown top", "none mentioned", "not specified in the chat": no piece.
const PLACEHOLDER_START = /^(unknown|unspecified|none (mentioned|specified|described|stated)|not (mentioned|specified|stated|known|visible|described|given))\b/i;
const UNCHANGED = /^(?:unchanged|no change(?:s)?|as (?:before|earlier)|(?:still )?(?:the )?same(?: (?:outfit|clothes|clothing|accessories))?(?: as (?:before|earlier))?)$/i;
// Wearing nothing at all (a real roleplay answer): not "no outfit described", which would keep the last clothes.
const NAKED = /^(naked|nude|completely naked|stark naked|undressed|nothing( at all| on)|wearing nothing( at all)?|no clothes( at all)?|not wearing anything)$/i;
// Not a piece but how the Kin is: "Wearing a dress, barefoot."
/** @type {Array<[string, RegExp]>} */
const BARE_STATES = [
  ['barefoot', /^(barefoot(ed)?|bare ?feet|no (shoes|footwear))$/i],
  ['shirtless', /^(shirtless|bare[- ]chested|no shirt)$/i],
  ['topless', /^(topless|no top)$/i],
];
// A piece the Kin says it took off is not worn: "a jacket (taken off)".
const TAKEN_OFF = /\b(taken off|took (it|them) off|removed|discarded|no longer (worn|wearing|on)|not (worn|wearing)|was wearing|on the (floor|chair|bed)|in (her|his|my|their) (hand|hands|bag))\b/i;
// "a jacket hung on a hook", "boots by the door": put away. Only furniture and fixtures count, because
// "a sweater draped over her shoulders" is worn.
const PUT_AWAY = new RegExp(String.raw`[\s,(]+(?:(?:is |are )?(?:now )?(?:hung|hanging|draped|thrown|tossed|folded|left|lying|resting|set|placed|dropped|kicked off)(?: up| down| neatly)?\s+)?`
  + String.raw`(?:on|over|by|at|in|near|beside|under|across|from|next to) (?:a|an|the|her|his|my|their) (?:[\p{L}-]+ ){0,2}`
  + String.raw`(?:chair|armchair|hook|hanger|rack|door|doorknob|floor|ground|bed|sofa|couch|table|nightstand|desk|counter|closet|wardrobe|dresser|drawer|locker|bench|stool|railing|peg|basket|hamper|laundry|entrance|suitcase)\b.*$`, 'iu');
// A plan or a memory written as a piece: "about to put on a dress", "a dress for tomorrow", "a shirt yesterday".
const NOT_NOW_START = /^(?:(?:I['’]m|I am|is|she is|he is|they are)\s+)?(?:(?:about|going|getting ready|hoping|intending|wanting|ready) to|planning|considering|thinking (?:of|about)|picking out|choosing)\b/i;
const NOT_NOW_END = /\bfor (?:tomorrow|later|next)\b|\b(?:tomorrow|later)$|(?<!\b(?:from|as|since|than|like|until)\s)\b(?:yesterday|last (?:night|week|time))$/i;
const MAX_PER_SLOT = 8;
const MAX_LEN = 80;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const LOOSE_SLOTS = new Set(['clothing', 'accessories']); // pieces grouped without a slot: no layers
const union = (a, b = []) => [...new Set([...(a || []), ...b])];

/** A piece the Kin wrote as an object ({"item":"shirt","color":"white"}): its words, in a natural order. */
function pieceFromObject(o) {
  const order = ['color', 'colour', 'pattern', 'material', 'fabric', 'style', 'item', 'name', 'type', 'piece', 'garment'];
  const words = order.map((k) => o[k]).filter((v) => typeof v === 'string' && v.trim());
  return words.length ? words.join(' ') : null;
}

/** One written piece as text ("wearing A White Shirt." -> "a White Shirt"), or null when it is no text. */
function pieceText(raw) {
  const text = isPlainObject(raw) ? pieceFromObject(raw) : raw;
  if (typeof text !== 'string') return null;
  return cleanString(text, MAX_LEN).replace(/[.;,]+$/, '')
    .replace(/^(?:still|currently|now)\s+/i, '')                   // "still wearing the white shirt"
    .replace(/^(?:trying on|putting on|slipping into)\s+/i, '')
    .replace(/^(wearing|dressed in|has on|have on)\s+/i, '')       // "wearing a red dress"
    .replace(/^(A|An|The|My)\b/, (w) => w.toLowerCase());          // "A White Shirt" -> "a White Shirt"
}

/** The piece in "a jacket (taken off)" or "a jacket hung on a hook", '' when it is not named, or null when it is worn. */
function takenOff(s) {
  if (TAKEN_OFF.test(s)) {
    const item = s.split(TAKEN_OFF)[0].replace(/[,;( -]+$/, '').trim() || s.replace(/^(?:removed|not wearing|no longer wearing)\s+/i, '');
    return TAKEN_OFF.test(item) ? '' : item;
  }
  return PUT_AWAY.test(s) ? s.replace(PUT_AWAY, '').trim() : null;
}

const NO_PIECES = /^no (?:earrings|jewelry|rings|necklace|bracelet|hat|glasses|gloves|bags?|socks|underwear|pants|trousers|bottoms)$/i;

/**
 * What a written piece is: { piece }, { state } ("barefoot"), { naked }, { nothing } (a bare "none"), { removed } (a
 * piece taken off), { denied } ("no jacket": only removes a known jacket), or {} (no piece).
 */
function kindOfPiece(s) {
  if (UNCHANGED.test(trimEndPunctuation(stripWrapping(s)))) return {};
  if (NAKED.test(s)) return { naked: true };
  const state = BARE_STATES.find(([, re]) => re.test(s));
  if (state) return { state: state[0], shoesOff: /^no (shoes|footwear)$/i.test(s) };
  if (/^(nothing|none)$/i.test(s)) return { nothing: true };
  const removed = takenOff(s);
  if (removed !== null) return removed ? { removed } : {};
  if (NO_PIECES.test(s)) return { nothing: true };
  return pieceOrDenial(s);
}

function pieceOrDenial(s) {
  const denied = s.match(/^(?:no|without)\s+(?:(?:a|an|any|the|my|her|his)\s+)?(.+)$/i);
  if (denied) return { denied: denied[1] };
  if (PLACEHOLDER.test(s) || PLACEHOLDER_START.test(s) || NOT_NOW_START.test(s) || NOT_NOW_END.test(s)) return {};
  return { piece: s };
}

function addPiece(out, kind, seen) {
  if (kind.shoesOff) out.shoesOff = true;
  if (kind.naked) out.naked = true;
  else if (kind.state) out.states = union(out.states, [kind.state]);
  else if (kind.nothing) out.nothing = true;
  else if (kind.removed) out.removed.push(kind.removed);
  else if (kind.denied) out.denied.push(kind.denied);
  else if (kind.piece && !seen.has(kind.piece.toLowerCase())) { seen.add(kind.piece.toLowerCase()); out.pieces.push(kind.piece); }
}

/**
 * One slot's pieces: { pieces, states, naked, nothing } or null (a value that is no text). `states` are "barefoot",
 * "shirtless" and the like; `naked` is an explicit "naked"; `nothing` is a bare "nothing" or "none".
 */
function cleanPieces(v, name) {
  const out = { pieces: /** @type {string[]} */ ([]), states: /** @type {string[]} */ ([]),
    removed: /** @type {string[]} */ ([]), denied: /** @type {string[]} */ ([]), naked: false, nothing: false, shoesOff: false };
  const seen = new Set();
  for (const raw of Array.isArray(v) ? v : [v]) {
    const piece = pieceText(raw);
    const s = typeof piece === 'string' && name ? currentObservation(piece, name) : piece;
    if (piece !== null && s === null) continue;
    if (s === null) return null;
    const kind = s ? kindOfPiece(s) : {};
    addPiece(out, kind, seen);
  }
  out.pieces = out.pieces.slice(0, MAX_PER_SLOT);
  return out;
}

/**
 * The outfit of a parsed answer: { outfit: { slot: [pieces], _states, _naked }, warnings, errors }. The reading's own
 * keys (location, pose, …) are skipped without a warning; a key that is no slot is ignored with one.
 */
function outfitFromObject(doc, name, nested = false) {
  /** @type {{ outfit: Outfit, warnings: string[], errors: string[], clothingSlots: number, nothingIn: number }} */
  const found = { outfit: {}, warnings: [], errors: [], clothingSlots: 0, nothingIn: 0 };
  for (const [key, value] of Object.entries(doc)) readSlot(found, key, value, { nested, name });
  // "nothing" in every clothing slot the Kin gave means naked if they cover top and bottom ({"topwear":["nothing"],
  // "bottomwear":["nothing"]}). Shoes off, or a top off alone, says nothing about the rest.
  if (!found.outfit[NAKED_KEY] && found.nothingIn && found.nothingIn === found.clothingSlots && emptiesBody(found.outfit._empty)) {
    found.outfit[NAKED_KEY] = true;
    found.outfit._inferredNaked = true;
  }
  return { outfit: found.outfit, warnings: found.warnings, errors: found.errors };
}

const emptiesBody = (empty) => empty.includes('clothing') || (empty.includes('topwear') && empty.includes('bottomwear'));

function readSlot(found, key, value, { nested, name }) {
  if (readingFieldOf(key)) return;
  const slot = normalizeSlot(key) || looseGroupOf(key);
  if (!slot) { found.warnings.push(`"${key}" is not a slot and was ignored`); return; }
  if (value === null || value === undefined || value === false) return;
  // {"outfit":{"topwear":[…],"bottomwear":[…]}}: a Kin that groups the slots under one key is understood.
  if (LOOSE_SLOTS.has(slot) && isPlainObject(value) && !nested) { mergeFound(found, outfitFromObject(value, name, true)); return; }
  const got = cleanPieces(value, name);
  if (got === null) found.errors.push(`"${slot}" must be a text or a list of texts.`);
  else addSlot(found, slot, got);
}

/** One slot's pieces, states and "naked" into the outfit; clothing slots that said only "nothing" are counted. */
function addSlot(found, slot, got) {
  addPieces(found.outfit, slot, got.pieces);
  if (got.states.length) found.outfit[STATES] = union(found.outfit[STATES], got.states);
  if (got.naked) found.outfit[NAKED_KEY] = true;
  if (got.nothing && !got.pieces.length) found.outfit._empty = union(found.outfit._empty, [slot]);
  if (got.shoesOff) found.outfit._shoesOff = true;
  addNested(found.outfit, '_removed', slot, got.removed);
  addNested(found.outfit, '_denied', slot, got.denied);
  if (!CLOTHING_SLOT_SET.has(slot)) return;
  found.clothingSlots += 1;
  if (got.nothing && !got.pieces.length) found.nothingIn += 1;
}

const addPieces = (outfit, slot, pieces) => { if (pieces.length) outfit[slot] = [...(outfit[slot] || []), ...pieces]; };

/** Pieces taken off or denied, kept per slot beside the worn ones. */
function addNested(outfit, key, slot, items) {
  if (!items.length) return;
  outfit[key] ??= {};
  addPieces(outfit[key], slot, items);
}

/** A group's outfit into the answer's: pieces added, states joined, "naked" kept (a flag, not a list of pieces). */
function mergeFound(found, inner) {
  for (const [slot, value] of Object.entries(inner.outfit)) {
    if (slot === NAKED_KEY || slot === '_shoesOff' || slot === '_inferredNaked') found.outfit[slot] = true;
    else if (slot === STATES || slot === '_empty') found.outfit[slot] = union(found.outfit[slot], value);
    else if (slot === '_removed' || slot === '_denied') {
      for (const [which, items] of Object.entries(value)) addNested(found.outfit, slot, which, items);
    } else addPieces(found.outfit, slot, value);
  }
  found.warnings.push(...inner.warnings);
  found.errors.push(...inner.errors);
}

/** @returns {{ ok: true, doc: Object<string, any>, locations: any[] } | Failure} */
function parseObject(text, name) {
  const parsed = parseJsonObject(text, { includeSource: true });
  if (!parsed.ok) return parsed;
  // A Kin that wraps its one object in a list ([{...}]) is understood.
  const value = Array.isArray(parsed.value) && parsed.value.length === 1 && isPlainObject(parsed.value[0]) ? parsed.value[0] : parsed.value;
  if (!isPlainObject(value)) return { ok: false, error: 'The answer must be a JSON object.' };
  const doc = openWrapper(value, name);
  const depth = 1 + Number(Array.isArray(parsed.value)) + Number(doc !== value);
  const locations = Object.keys(doc).some(isLocationKey) ? locationValues(parsed.source || '', depth) : [];
  return { ok: true, doc, locations };
}

const isLocationKey = (key) => readingFieldOf(key) === 'location';
const locationKeyEnds = (token, key) => token === ':' && key !== null && isLocationKey(JSON.parse(key));

/** Recover all location values in the selected JSON object. JSON.parse validates the source but keeps only the last
 * occurrence of a key. Walk its tokens so quoted braces, nested values and escaped key names stay scoped correctly.
 */
function locationValues(source, targetDepth) {
  const values = [];
  let depth = 0;
  let key = null;
  let valueStart = null;
  for (const match of source.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],:]/gs)) {
    const [token] = match;
    if (depth === targetDepth) {
      if (valueStart !== null && /^[,}]$/.test(token)) {
        values.push(JSON.parse(source.slice(valueStart, match.index)));
        valueStart = null;
      } else if (locationKeyEnds(token, key)) {
        valueStart = match.index + 1;
      }
      key = token.startsWith('"') ? token : null;
    }
    if (token === '{' || token === '[') depth += 1;
    if (token === '}' || token === ']') depth -= 1;
  }
  return values;
}

/** Read location statements again after JSON validation so key order cannot settle a conflict. */
function readLocation(values, name, errors) {
  const locations = new Map();
  const exclusions = new Map();
  for (const claim of values.filter((value) => value !== false).flatMap((value) => currentObservation(value, name) ?? [])) {
    if (typeof claim !== 'string') { errors.push('"location" must be a text.'); continue; }
    const absent = claim.match(/^(?:(?:I am|I'm|I’m)\s+)?(?:not|no longer)\s+((?:at|in|on|inside|outside)\s+.+)$/i);
    const place = cleanLocation(absent ? absent[1] : claim);
    if (!place) continue;
    const description = describeLocation(place);
    (absent ? exclusions : locations).set(description.toLowerCase(), absent ? description : place);
  }
  return resolveLocation(locations, exclusions);
}

/** A location is singular. Equivalent claims agree, while conflicting places leave the previous location intact. */
function resolveLocation(locations, exclusions) {
  const [place] = locations.values();
  const conflicting = locations.size > 1 || Boolean(place && exclusions.has(describeLocation(place).toLowerCase()));
  return {
    location: conflicting ? null : place ?? null,
    excludedLocation: !conflicting && exclusions.size === 1 ? exclusions.values().next().value : null,
    conflicting,
  };
}

/** {"Isa":{…}} or {"status":{…}}: one key holding the real answer is opened, if the answer is inside it. */
function openWrapper(doc, name) {
  const keys = Object.keys(doc);
  if (keys.length !== 1) return doc;
  const [key] = keys;
  const inner = doc[key];
  const isOwnKey = (k) => readingFieldOf(k) || normalizeSlot(k);
  const wraps = isPlainObject(inner) && !normalizeSlot(key) && !looseGroupOf(key) && Object.keys(inner).some(isOwnKey);
  if (!wraps) return doc;
  if (name && key.toLowerCase() !== name.toLowerCase() && !/^(status|reading|result|response|data|kin|character|scene)$/i.test(key)) return {};
  return inner;
}

// ---- English only: the Kin is asked to answer in English (fewer tokens, and the sentences are English). Portuguese
// keys and values are still read, but they are reported so the diagnostics show whether the Kin follows the rule.
const PT_WORDS = [
  'uma', 'um', 'umas', 'uns', 'com', 'na', 'nas', 'nos', 'da', 'das', 'dos', 'em', 'sem', 'meu', 'minha', 'seu',
  'sua', 'estou', 'está', 'esta', 'sentada', 'sentado', 'deitada', 'deitado', 'vestindo', 'usando', 'calça', 'calca',
  'camisa', 'camiseta', 'vestido', 'saia', 'jaqueta', 'casaco', 'tênis', 'sapato', 'sapatos', 'bota', 'botas',
  'meia', 'meias', 'bolsa', 'mochila', 'óculos', 'colar', 'brinco', 'brincos', 'cabelo', 'preso', 'presa', 'solto',
  'solta', 'batom', 'maquiagem', 'rímel', 'sala', 'quarto', 'cozinha', 'banheiro', 'casa', 'cama', 'sofá', 'tomando',
  'lendo', 'bebendo', 'olhando', 'conversando', 'cozinhando',
].join('|');
const PT_WORD = new RegExp(`(?<![\\p{L}.])(${PT_WORDS})(?![\\p{L}])`, 'iu');
// ã or õ inside a lowercase word ("algodão", "botões"); a capitalised name ("São Paulo") is a place, not a slip.
// ç alone is not enough: English has "façade". Portuguese words with ç ("calça") are in the list above.
const PT_ACCENT = /(?<!\p{L})[a-zà-ÿ]*[ãõ][a-zà-ÿ]*(?!\p{L})/u;
const PT_TEXT = { test: (t) => PT_WORD.test(t) || PT_ACCENT.test(t) };
const textsOf = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(textsOf) : isPlainObject(v) ? Object.entries(v).flatMap(([k, x]) => [k, ...textsOf(x)]) : []);

/** The keys of an answer that were written (key or value) in Portuguese instead of English. At most 8. */
export function notEnglishKeys(doc) {
  if (!isPlainObject(doc)) return [];
  const portuguese = ([k, v]) => isPortugueseKey(k) || textsOf(v).some((t) => PT_TEXT.test(t));
  return Object.entries(doc).filter(portuguese).map(([k]) => String(k).slice(0, 30)).slice(0, 8);
}

/**
 * @typedef {Object<string, any>} Outfit  slot -> pieces, innermost first; also _states ("barefoot"...) and _naked (true)
 * @typedef {{ ok: true, outfit: Outfit, location: string|null, pose: string|null, action: string|null, hair: string|null,
 *   makeup: string|null, endedAction?: string, endedPose?: string, excludedLocation?: string,
 *   warnings: string[], notEnglish: string[] }} Reading
 */

/**
 * One parse for the whole answer: where the Kin is, how it is positioned, what it is doing and what it wears.
 * Unknown keys are ignored with a warning; a wrong value type is an error (nothing is guessed). `{}` is valid and
 * means "nothing described".
 * @returns {Reading | Failure}
 */
export function parseReading(text, name = '') {
  const parsed = parseObject(text, name);
  if (!parsed.ok) return parsed;
  const { outfit, warnings, errors } = outfitFromObject(parsed.doc, name);
  const place = readLocation(parsed.locations, name, errors);
  let endedAction = null;
  let endedPose = null;
  const read = (field, clean) => {
    const key = Object.keys(parsed.doc).find((k) => readingFieldOf(k) === field);
    if (!key || parsed.doc[key] === false) return null;
    const value = currentObservation(parsed.doc[key], name);
    if (field === 'action' && typeof value === 'string') {
      const end = value.replace(/^[*\s]+|[*.!\s]+$/g, '').match(/^(?:(?:I|she|he|they)\s+)?(?:just\s+)?(?:stopped|finished|no longer)\s+(.+)$/i);
      if (end) { endedAction = cleanAction(end[1]); return null; }
    }
    if (field === 'pose' && (endedPose = endedPosture(value))) return null;
    const v = clean(value);
    if (v === undefined) errors.push(`"${field}" must be a text.`);
    return v ?? null;
  };
  let { location } = place;
  let pose = read('pose', cleanPose);
  const action = read('action', cleanAction);
  const hair = read('hair', cleanHair);
  const makeup = read('makeup', cleanMakeup);
  // A pose that is really a place ("in the kitchen") is not a pose. It becomes the location if there is none.
  if (pose && isPlaceNotPose(pose)) {
    if (!location && !place.conflicting) location = cleanLocation(pose);
    pose = null;
  }
  if (errors.length) return { ok: false, error: errors.join(' ') };
  // A model may copy the format example instead of describing itself. That is not a reading.
  if (looksCopiedFromExample(parsed.doc)) return { ok: false, error: 'The Kin copied the example from the question instead of describing itself.' };
  return { ok: true, outfit, location, pose, action, hair, makeup, ...(endedAction ? { endedAction } : {}),
    ...(endedPose ? { endedPose } : {}),
    ...(place.excludedLocation ? { excludedLocation: place.excludedLocation } : {}), warnings, notEnglish: notEnglishKeys(parsed.doc) };
}

/**
 * The sentences shown on the card. A partial result (nothing read) gives the "nothing described" sentences.
 * @param {Partial<Reading>} [reading]
 * @param {string} [outfitSentence] An already-rendered projection from updateWardrobe.
 * @returns {{ location: string, doing: string, outfit: string, hair: string, makeup: string }}
 */
export function describeReading({ outfit = {}, location = null, pose = null, action = null, hair = null, makeup = null } = {},
  outfitSentence = describeOutfit(outfit)) {
  return {
    location: describeLocation(location),
    doing: describeDoing({ pose, action }),
    outfit: outfitSentence,
    hair: describeHair(hair),
    makeup: describeMakeup(makeup),
  };
}

const inOrder = (outfit, order) => order.flatMap((slot) =>
  // inside a real slot the Kin lists innermost first, so the sentence names the outermost first; a loose group keeps the Kin's order
  (LOOSE_SLOTS.has(slot) ? [...(outfit[slot] || [])] : [...(outfit[slot] || [])].reverse()));
// Earlier versions saved only the rendered sentence. Keep its clothing and accessories as loose groups
// until an observation identifies individual slots. Do not guess what an older English item belongs to.
function legacyWardrobe(sentence) {
  if (typeof sentence !== 'string') return {};
  const [main, accessories] = sentence.replace(/\.$/, '').split(', with ');
  const outfit = {};
  if (main.startsWith('Wearing ')) outfit.clothing = [main.slice(8)];
  if (main.startsWith('Not wearing anything')) outfit._naked = true;
  if (accessories) outfit.accessories = [accessories];
  else if (main.startsWith('Accessories: ')) outfit.accessories = [main.slice(13)];
  return outfit;
}

const GARMENTS = [...CLOTHING_SLOTS, 'clothing'];
const stateSlots = { barefoot: ['footwear', 'footunderwear'], shirtless: ['topwear'], topless: ['topwear', 'topunderwear'] };
const garmentName = (s) => s.toLowerCase().replace(/^(?:a|an|the|my|her|his|their)\s+/, '');

/** A loose group and its individually named slots are alternate representations of the same clothes. */
function replaceGroups(wardrobe, observation) {
  /** @type {Array<[string[], string]>} */
  const groups = [[GARMENTS, 'clothing'], [ACCESSORY_ORDER, 'accessories']];
  for (const [slots, group] of groups) {
    if (observation[group]) for (const slot of slots) delete wardrobe[slot];
    else if (slots.some((slot) => observation[slot])) delete wardrobe[group];
  }
}

const isSameGarment = (piece, name) => garmentName(piece) === name || garmentName(piece).endsWith(' ' + name);
const looseGroup = (slot) => (GARMENTS.includes(slot) ? 'clothing' : 'accessories');

function removeItem(wardrobe, slot, item) {
  const name = garmentName(item);
  const matches = (p) => isSameGarment(p, name);
  if (wardrobe[slot]) wardrobe[slot] = wardrobe[slot].filter((p) => !matches(p));
  const group = looseGroup(slot);
  if (wardrobe[group]?.some(matches)) wardrobe[group] = wardrobe[group].filter((p) => !matches(p));
  // A legacy aggregate cannot safely be edited item by item.
  if (wardrobe[group]?.some((p) => garmentName(p).includes(name))) delete wardrobe[group];
}

/** "no jacket" takes off a known jacket, and proves nothing about one the Kin was never seen wearing. */
function removeDenied(wardrobe, slot, item) {
  const pieces = [...(wardrobe[slot] || []), ...(wardrobe[looseGroup(slot)] || [])];
  const known = pieces.filter((p) => isSameGarment(p, garmentName(item)));
  if (known.length) removeItem(wardrobe, slot, item);
  return known;
}

function removeClothes(wardrobe, observation) {
  const removed = [];
  for (const [slot, items] of Object.entries(observation._removed || {})) {
    for (const item of items) {
      removed.push(item);
      removeItem(wardrobe, slot, item);
    }
  }
  for (const [slot, items] of Object.entries(observation._denied || {})) {
    for (const item of items) removed.push(...removeDenied(wardrobe, slot, item));
  }
  for (const slot of observation._empty || []) {
    if (wardrobe[slot]) removed.push(...wardrobe[slot]);
    delete wardrobe[slot];
  }
  return removed;
}

function applyBareStates(wardrobe, observation, naked) {
  if (naked) {
    for (const slot of GARMENTS) delete wardrobe[slot];
    delete wardrobe._states;
    wardrobe._naked = true;
  }
  for (const state of observation._states || []) {
    const slots = state === 'barefoot' && observation._shoesOff ? ['footwear'] : stateSlots[state];
    for (const slot of slots) delete wardrobe[slot];
    delete wardrobe.clothing;
  }
}

function applyPieces(wardrobe, observation) {
  if (observation.topwear?.some((p) => ONE_PIECE.test(p))) delete wardrobe.bottomwear;
  if (observation.bottomwear && wardrobe.topwear?.some((p) => ONE_PIECE.test(p))) delete wardrobe.topwear;
  for (const slot of [...GARMENTS, ...ACCESSORY_ORDER]) {
    if (observation[slot]) wardrobe[slot] = observation[slot];
    else if (!wardrobe[slot]?.length) delete wardrobe[slot];
  }
  if (GARMENTS.some((slot) => observation[slot])) delete wardrobe._naked;
  const visible = union(wardrobe._states, observation._states)
    .filter((state) => !stateSlots[state].some((slot) => wardrobe[slot]?.length));
  if (visible.length) wardrobe._states = visible;
  else delete wardrobe._states;
}

const EMPTY_OUTFIT = { outfit: NOT_DESCRIBED.outfit, freshOutfit: NOT_DESCRIBED.outfit, partialOutfit: false };

/**
 * Apply an observation and return separate card and sharing projections.
 * `partialOutfit` means the visible card contains detail the current answer did not confirm.
 */
export function updateWardrobe(observation, previous) {
  if (!Object.keys(observation).length) return EMPTY_OUTFIT;
  const wardrobe = { ...(previous?.wardrobe || legacyWardrobe(previous?.outfit)) };
  // One empty slot doesn't contradict a known garment elsewhere. An explicit "naked" still clears all garments.
  const inferred = observation._inferredNaked && !observation._empty.includes('clothing');
  const otherClothes = inferred && GARMENTS.some((slot) => wardrobe[slot] && !observation._empty.includes(slot));
  const removed = removeClothes(wardrobe, observation);
  replaceGroups(wardrobe, observation);
  applyBareStates(wardrobe, observation, observation._naked && !otherClothes);
  applyPieces(wardrobe, observation);
  const outfit = withRemovals(describeOutfit(wardrobe), removed);
  // An empty slot may retire stored items on the card. Only an explicitly named removal can repeat its name.
  const namedRemovals = Object.values(observation._removed || {}).flat();
  const freshOutfit = withRemovals(describeOutfit(wardrobe, observation), namedRemovals);
  return { wardrobe, outfit, freshOutfit, partialOutfit: outfit !== freshOutfit };
}

/** Removing the last known piece does not establish that the Kin has no other clothes. */
function withRemovals(outfit, removed) {
  return outfit === NOT_DESCRIBED.outfit && removed.length ? `No longer wearing ${joinNatural(removed)}.` : outfit;
}

// A top that also covers the legs: underpants under it are not mentioned.
// A dress shirt or a dress coat is no dress.
const ONE_PIECE = /\b(dress(?![\s-]+(?:shirt|coat|jacket|blouse|vest|pants|trousers|shoes|socks|boots))|gown|jumpsuit|romper|playsuit|overalls|robe|bathrobe|kimono|onesie|nightgown|nightie|nightdress|sundress|towel|pyjamas|pajamas|pjs)\b/i;

/** Keep the first occurrence across slots after applying their display order. */
function uniquePieces(pieces) {
  const seen = new Set();
  return pieces.filter((piece) => {
    const name = piece.toLowerCase();
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

/** The clothing slots in reading order; underwear only where nothing covers it (a bra with no top, underpants with no bottom). */
function clothingOrder(outfit) {
  const tops = [...(outfit.topwear || []), ...(outfit.clothing || [])];
  const coversTop = tops.length > 0;
  const coversBottom = (outfit.bottomwear || []).length > 0 || (outfit.clothing || []).length > 0 || tops.some((p) => ONE_PIECE.test(p));
  return ['headwear', 'topwear', ...(coversTop ? [] : ['topunderwear']), 'bottomwear', ...(coversBottom ? [] : ['bottomunderwear']), 'footwear', 'footunderwear', 'clothing'];
}

/** "barefoot", "shirtless": how the Kin is. "barefoot" with shoes or socks is a contradiction: the pieces win. */
function statesOf(outfit) {
  const footed = (outfit.footwear || []).length > 0 || (outfit.footunderwear || []).length > 0;
  return (outfit[STATES] || []).filter((s) => !(s === 'barefoot' && footed));
}

/**
 * The sentence: "Wearing a leather jacket, a perfumed white shirt and blue jeans, with glasses."
 * Underwear is mentioned where nothing covers it (real test: "a purple shirt" alone hid that the Kin wore no
 * trousers). A piece in two slots is said once. "Not wearing anything" for a Kin that says it is naked; "barefoot"
 * or "shirtless" after the pieces.
 * When an observation is supplied, include only its confirmed pieces and states. Coverage is still determined by
 * the effective wardrobe, so observing a covered garment alone does not make it visible.
 */
export function describeOutfit(given, observation = null) {
  const outfit = isPlainObject(given) ? given : {};
  const observed = observation || outfit;
  const clothing = uniquePieces(inOrder(outfit, clothingOrder(outfit).filter((slot) => observed[slot])));
  const accessories = uniquePieces(inOrder(outfit, ACCESSORY_ORDER.filter((slot) => observed[slot])));
  const states = statesOf(outfit).filter((state) => observed[STATES]?.includes(state));
  return renderOutfit(clothing, accessories, states, outfit[NAKED_KEY] && observed[NAKED_KEY]);
}

function renderOutfit(clothing, accessories, states, naked) {
  const extra = (s) => `${s}${states.length ? `, ${joinNatural(states)}` : ''}.`;
  const withAcc = accessories.length ? `, with ${joinNatural(accessories)}` : '';
  if (!clothing.length && naked) return extra(`Not wearing anything${withAcc}`);
  if (!clothing.length && !accessories.length && !states.length) return NOT_DESCRIBED.outfit;
  if (!clothing.length && !accessories.length) return capitalizeFirst(`${joinNatural(states)}.`);
  if (!clothing.length) return extra(`Accessories: ${joinNatural(accessories)}`);
  return capitalizeFirst(extra(`Wearing ${joinNatural(clothing)}${withAcc}`));
}
