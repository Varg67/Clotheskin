// Interpret a Kin's reading and format its card. The wardrobe can carry prior observations onto the card.
// Sharing uses a separate projection of what the current answer actually confirms.
import { ACCESSORY_SLOTS, BAG_SLOT, CLOTHING_SLOTS, NOT_DESCRIBED } from './constants.js';
import { readingFieldOf, normalizeSlot, looseGroupOf, garmentKey, isPortugueseKey } from './vocabulary.js';
import { cleanString, capitalizeFirst, toSentence, describeDoing, joinNatural, nothingSaid, NOT_STATED_OR_UNSURE, UNCHANGED, clipWords, stripWrapping, trimEndPunctuation } from './text.js';
import { cleanLocation, describeLocation, cleanPose, cleanAction, activityInPose, isPlaceNotPose, endedPosture, cleanHair, cleanMakeup, describeHair, describeMakeup } from './phrases.js';
import { isBag, isClothLike, isOnePiece, isPutDown, isReplacedBy, kindsOf, outsideSlots, replacesBottoms, slotsOf, splitPieces } from './garments.js';
import { capitalsAreNames, currentObservation } from './scene.js';
import { activityShowsAwake, looksAsleep, readAsleep } from './sleep.js';
import { parseAnswer, usableValue } from './answer.js';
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
// Wearing nothing at all (a real roleplay answer): not "no outfit described", which would keep the last clothes.
// A nude bra is a colour, so "nude" counts only alone or in bed.
const COVERS = '(?:sheets?|covers|blankets?|duvet|comforter|quilt|bedding)';
const NAKED = new RegExp(String.raw`^(?:(?:completely|fully|totally|entirely|stark|all|still|now)\s+)*`
  + String.raw`(?:(?:naked|unclothed)(?:\s*[,(].*|\s+(?:in|on(?! top\b| the bottom\b)|and|with|(?:under|beneath|underneath)(?=\s+\S))\b.*)?|nude|undressed|(?:naked|nude) (?:under|beneath|underneath)(?: (?:the|her|his|my|their|a))? (?:\S+ )?${COVERS}\b.*)$`
  + String.raw`|^(?:nothing( at all| on)|wearing nothing( at all)?|no clothes( at all)?|not wearing anything)$`, 'i');
// "naked under her robe", "naked, wrapped in a towel", "naked, only socks on": what is worn after all. Each clause after
// "naked" is read on its own, so in "naked in the shower, her robe on the hook" the shower and the robe never meet.
const NUDE = /^(?:(?:completely|fully|totally|entirely|stark|all|still|now)\s+)*(?:naked|nude|undressed|unclothed)\b/i;
const NEXT_CLAUSE = /\s*[,;()]\s*|\s+(?:and|but)\s+(?=(?:(?:only|just|still|now)\s+)*(?:wearing|wrapped|dressed|draped|in)\b)/i;
const CLAUSE_START = /^\s*(?:(?:and|but(?! for\b)|now|still|(?:in|on) (?:the |her |his |my )?(?:bed|sofa|couch)(?=\s))\s+)*/i;
const ONLY = '(?:only|just|nothing but)';
const NAKED_BUT = new RegExp(String.raw`^(?:except(?: for)?|(?:but|save) for|apart from|(?:${ONLY}\s+)?wearing(?! off\b)(?:\s+${ONLY})?)\s+(?!no\b|nothing\b)(.+)$`, 'i');
const NAKED_UNDER = new RegExp(String.raw`^(?:under|beneath|underneath)\s+(?!(?:(?:the|a|her|his|my|their) )?(?:\S+ )?${COVERS}\b)(.+)$`, 'i');
const NAKED_IN = new RegExp(String.raw`^(?:${ONLY}\s+)?(?:(?:wrapped|draped|bundled)(?: up)? |dressed )?(?:${ONLY}\s+)?in(?:\s+${ONLY})?\s+(.+)$`, 'i');
const NAKED_WITH = new RegExp(String.raw`^(?:with\s+${ONLY}|${ONLY}(?! wearing\b)|with(?=.* on$| (?:a|the|her|his|my|their) (?:\S+ )?(?:towel|robe|sheet|blanket)\b))\s+(.+)$`, 'i');
const AROUND_BODY = /\baround (?:her|him|me|them)(?:self|selves)?$|\baround (?:her|his|my|their) (?:waist|body|chest|hips)$/i;
const WRAP = /\b(?:towel|sheet|blanket|duvet|quilt|comforter|throw|apron|cape|cloak|shawl|poncho)\b/i;
const ROOM = /\b(?:closet|room|store|shop|rack|bunk|drawer)$/i;
// Not a piece but how the Kin is: "Wearing a dress, barefoot."
/** @type {Array<[string, RegExp]>} */
const BARE_STATES = [
  ['barefoot', /^(barefoot(ed)?|bare ?feet|no (shoes|footwear)|(?:shoes|boots|heels|sneakers) off)$/i],
  ['shirtless', /^(shirtless|bare[- ]chest(?:ed)?|bare torso|chest bare|no shirt|shirt off)$/i],
  ['topless', /^(topless|no top|naked on top)$/i],
];
// A piece the Kin says it took off is not worn: "a jacket (taken off)".
const OFF_VERB = '(?:taken|took|taking|kicked|kicking|slipped|pulled|peeled|stripped|shrugged) off(?!\\s+(?:one|the|her|his|my|their|a|both)\\s+shoulders?)';
const TOOK_OFF = new RegExp(`^(?:(?:I|she|he|they|just|has|have)\\s+)*${OFF_VERB}\\s+(?!and\\b|on\\b|by\\b)(.+)$`, 'i');
const TAKEN_OFF = new RegExp(String.raw`\b(${OFF_VERB}|took (it|them) off|removed|discarded|no longer (worn|wearing|on)|not (worn|wearing)|was wearing|on the (floor|chair|bed)|in (her|his|my|their) (hand|hands|bag))\b`, 'i');
const IN_HAND = /\bin (?:her|his|my|their) hands?$/i;
// "a jacket hung on a hook", "boots by the door": put away. Only furniture and fixtures count, because
// "a sweater draped over her shoulders" is worn.
const PUT_AWAY = new RegExp(String.raw`[\s,(]+(?:(?:is |are )?(?:now )?(?:hung|hanging|draped|thrown|tossed|folded|left|lying|resting|set|placed|dropped|kicked off)(?: up| down| neatly)?\s+)?`
  // Something "from his closet" was taken out of it; only a jacket hanging from a hook is put away.
  + String.raw`(?:on|over|by|at|in|near|beside|under|across|(?<=hung |hanging )from|next to) (?:a|an|the|her|his|my|their) (?:[\p{L}-]+ ){0,2}`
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
  return cleanString(usableValue(text, 'piece'), 400).replace(/[.;,]+$/, '')
    .replace(/^(?:I['’]m|I am|(?:she|he)(?:['’]s| is)|they(?:['’]re| are))\s+(?=(?:(?:still|currently|now)\s+)?(?:wearing|dressed in)\b)/i, '')
    .replace(/^(?:still|currently|now)\s+/i, '')                   // "still wearing the white shirt"
    .replace(/^(?:trying on|putting on|slipping into)\s+/i, '')
    .replace(/^(wearing|dressed in|has on|have on|accessories:)\s+/i, '')       // "wearing a red dress"
    .replace(/^(A|An|The|My)\b/, (w) => w.toLowerCase());          // "A White Shirt" -> "a White Shirt"
}

/** The piece in "a jacket (taken off)" or "a jacket hung on a hook", '' when it is not named, or null when it is worn. */
// "a blanket over her on the couch", "a jacket over her shoulders": worn, wherever the Kin is.
const WORN_OVER = /\b(?:over|around|across|on) (?:(?:her|him|me|them|us|herself|himself|myself)(?= (?:on|in|at|by)\b)|(?:her|his|my|their) (?:shoulders?|legs|lap|knees|waist|body|neck|hips))\b/i;

function takenOff(s) {
  if (WORN_OVER.test(s)) return null;
  const took = TOOK_OFF.exec(s);
  if (took) return took[1].trim();
  if (TAKEN_OFF.test(s)) {
    const item = s.split(TAKEN_OFF)[0].replace(/[,;( -]+$/, '').trim() || s.replace(/^(?:removed|not wearing|no longer wearing)\s+/i, '');
    return TAKEN_OFF.test(item) ? '' : item;
  }
  return PUT_AWAY.test(s) ? s.replace(PUT_AWAY, '').trim() : null;
}

const NO_PIECES = /^no (?:earrings|jewelry|rings|necklace|bracelet|hat|glasses|gloves|bags?|socks|underwear|pants|trousers|bottoms)$/i;

/** Whether a text begins with something to wear: "the robe he gave her", not "his lap with a towel". */
function startsWithGarment(text) {
  const [head] = text.split(/\s+(?:with|on|at|in|under|over|from|of|by|near|around|that|he|she|I|you)\s/);
  return (WRAP.test(head) || slotsOf(head).length > 0) && !ROOM.test(head);
}

/** The piece on somebody naked ("naked, wrapped in a towel"), or undefined when nothing named is worn. */
function wornWhenNaked(s) {
  const [nude] = NUDE.exec(s) || [];
  if (!nude) return undefined;
  return s.slice(nude.length).split(NEXT_CLAUSE).map((part) => wornInClause(part.replace(CLAUSE_START, ''))).find(Boolean);
}

function wornInClause(clause) {
  const alone = (text) => text.replace(/\s+(?:and|while)\s+(?=\S+ing\b).*$/, '');
  const after = (link) => (link.exec(clause) || [])[1];
  const but = after(NAKED_BUT);
  if (but) return alone(but);
  const under = after(NAKED_UNDER);
  if (under) return startsWithGarment(under) || /\b(?:clothes|outfit|uniform)\b/i.test(under) ? alone(under) : null;
  const inside = after(NAKED_IN);
  if (inside) return startsWithGarment(inside) ? alone(inside).replace(PUT_AWAY, '') : null;
  if (AROUND_BODY.test(clause) && isOnePiece(clause)) return clause.replace(/^with\s+/i, '');
  const beside = after(NAKED_WITH);
  return beside && isOnBody(beside) ? alone(beside).replace(/ on$/i, '') : null;
}

const isOnBody = (piece) => startsWithGarment(piece) && !IN_HAND.test(piece) && takenOff(piece) === null && !/\b(?:off|nearby|within reach)$/i.test(piece);

/**
 * What a written piece is: { piece } (`undressed`: nothing else is worn), { state } ("barefoot"), { naked }, { nothing } (a bare
 * "none"), { removed } (a piece taken off), { denied } ("no jacket": only removes a known jacket), or {} (no piece).
 */
function kindOfPiece(s, slot) {
  if (UNCHANGED.test(trimEndPunctuation(stripWrapping(s))) || HALF_DRESSED.test(s)) return {};
  return nudity(s) || clothesOrState(s, slot);
}

function nudity(s) {
  const worn = wornWhenNaked(s);
  if (worn) return { piece: worn, undressed: true };
  return NAKED.test(s) ? { naked: true } : null;
}

function clothesOrState(s, slot) {
  const state = BARE_STATES.find(([, re]) => re.test(s));
  if (state) return { state: state[0], shoesOff: /^no (shoes|footwear)$|off$/i.test(s) };
  if (NOTHING_ON.test(s) || BARE_PART.test(s)) return emptyPart(s, slot);
  const carried = IN_HAND.test(s) && (slot === BAG_SLOT || isBag(s));
  const removed = carried ? null : takenOff(s);
  if (removed !== null) return removed ? { removed } : {};
  return pieceOrDenial(s);
}

const HALF_DRESSED = /^(?:(?:going )?commando|half[- ](?:naked|dressed|undressed)|nothing (?:else|under\w*|special|new).*|bare (?:shoulders?|arms?|hands?|neck|back|skin|midriff))$/i;
// "nothing on top", "bare legs", "socks off": the slot is empty.
const NOTHING_ON = /^(?:none|nothing(?: (?:on|at all|up top|on (?:the |her |his |my )?(?:top|bottom|chest|legs|feet|head)|down there))?)$/i;
const BARE_PART = /^(?:(?:bare|naked) legs?|bare[- ]legged|legs bare|(?:the |her |his |my )?(?:socks|pants|trousers|jeans|skirt|top|bra|underwear|hat|coat|jacket) off)$/i;

/** Within a list of clothes only the named piece is gone. */
const emptyPart = (s, slot) => (slot === 'clothing' && BARE_PART.test(s) ? { denied: s.replace(/ off$|^(?:the|her|his|my) /gi, '') } : { nothing: true });

function pieceOrDenial(s) {
  if (NO_PIECES.test(s)) return { nothing: true };
  const denied = s.match(/^(?:no|without)\s+(?:(?:a|an|any|the|my|her|his)\s+)?(.+)$/i);
  if (denied) return { denied: denied[1] };
  if (PLACEHOLDER.test(s) || PLACEHOLDER_START.test(s) || NOT_NOW_START.test(s) || NOT_NOW_END.test(s)) return {};
  return { piece: s };
}

// The app's own sentence puts how the Kin is after the pieces: "a red dress, barefoot".
const STATE_AFTER = /(?:,\s*(?:and\s+)?(?:barefoot|shirtless|topless))+$/i;

function addWorn(out, text, seen) {
  const [after] = STATE_AFTER.exec(text) || [''];
  if (after) out.states = union(out.states, after.toLowerCase().match(/barefoot|shirtless|topless/g) || []);
  const piece = clipWords(text.slice(0, text.length - after.length), MAX_LEN);
  if (seen.has(piece.toLowerCase())) return;
  seen.add(piece.toLowerCase());
  out.pieces.push(piece);
}

function addPiece(out, kind, seen) {
  if (kind.shoesOff) out.shoesOff = true;
  if (kind.undressed) out.undressed = true;
  if (kind.naked) out.naked = true;
  else if (kind.state) out.states = union(out.states, [kind.state]);
  else if (kind.nothing) out.nothing = true;
  else if (kind.removed) out.removed.push(kind.removed);
  else if (kind.denied) out.denied.push(kind.denied);
  else if (kind.piece) addWorn(out, kind.piece, seen);
}

const NOT_STATED = new RegExp(`${PLACEHOLDER_START.source}|^(?:n/?a|unknown|unspecified)$`, 'i'); // also in brackets: "(not stated)"

const textsOfPiece = (own, slot) => (!own ? [] : slot === 'clothing' ? splitPieces(own) : [own]);

/**
 * One slot's pieces: { pieces, states, naked, nothing } or null (a value that is no text). `states` are "barefoot",
 * "shirtless" and the like; `naked` is an explicit "naked"; `nothing` is a bare "nothing" or "none".
 */
function cleanPieces(v, name, slot) {
  const out = { pieces: /** @type {string[]} */ ([]), states: /** @type {string[]} */ ([]),
    removed: /** @type {string[]} */ ([]), denied: /** @type {string[]} */ ([]),
    naked: false, undressed: false, nothing: false, shoesOff: false };
  const seen = new Set();
  for (const raw of Array.isArray(v) ? v : [v]) {
    if (typeof raw === 'string' && NOT_STATED.test(stripWrapping(raw))) continue;
    const piece = pieceText(raw);
    if (piece === null) return null;
    const own = name ? currentObservation(piece, name) : piece;
    for (const one of textsOfPiece(own, slot)) addPiece(out, kindOfPiece(one, slot), seen);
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
  if (saysComplete(doc)) found.outfit._complete = true;
  // "nothing" in every clothing slot the Kin gave means naked if they cover top and bottom ({"topwear":["nothing"],
  // "bottomwear":["nothing"]}). Shoes off, or a top off alone, says nothing about the rest.
  if (!found.outfit[NAKED_KEY] && found.nothingIn && found.nothingIn === found.clothingSlots && emptiesBody(found.outfit._empty)) {
    found.outfit[NAKED_KEY] = true;
    found.outfit._inferredNaked = true;
  }
  return { outfit: found.outfit, warnings: found.warnings, errors: found.errors };
}

const NOTHING_TEXT = nothingSaid({ notWords: NOT_STATED_OR_UNSURE });

/** "none" for the place, the pose or the action too: the Kin has nothing to report, so an empty slot is not a bare body. */
function saysNothing(doc) {
  const values = Object.keys(doc).map((key) => [readingFieldOf(key), doc[key]]).filter(([field]) => field && !['asleep', 'complete'].includes(field));
  const scene = values.filter(([field]) => ['location', 'pose', 'action'].includes(field));
  const empty = (value) => [value].flat().every((v) => v === null || v === '' || (typeof v === 'string' && NOTHING_TEXT.test(v.trim())));
  return scene.length > 1 && values.every(([, value]) => empty(value));
}

/** The outfit of the whole answer, without the empty slots of a Kin that has nothing to report. */
function outfitOf(doc, name) {
  const found = outfitFromObject(doc, name);
  const silent = saysNothing(doc);
  const outfit = { ...found.outfit };
  if (silent || !outfit._complete) { delete outfit._complete; delete outfit._unread; }
  if (!silent) return { ...found, outfit };
  if (outfit._inferredNaked) delete outfit[NAKED_KEY];
  delete outfit._inferredNaked;
  delete outfit._empty;
  return { ...found, outfit };
}

const emptiesBody = (empty) => empty.includes('clothing') || (empty.includes('topwear') && empty.includes('bottomwear'));

/** {"dress":"red"}: the key names the garment when the value does not. */
function namedByKey(value, key) {
  const garment = key.replace(/[_-]+/g, ' ').toLowerCase();
  if (typeof value === 'string' && /^(?:yes|true|on|visible|worn|\S+ing\b.*)$/i.test(value.trim())) return 'not stated';
  const complete = (text) => (/^[\p{L}-]+(?: [\p{L}-]+)?$/u.test(text) && !slotsOf(text).length && !NOTHING_TEXT.test(text) && kindOfPiece(text).piece
    ? `${text} ${garment}` : text);
  return Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? complete(item) : item)) : typeof value === 'string' ? complete(value) : value;
}

/** "outfit_complete": true. Anything else is read as a key that was left out. */
const saysComplete = (doc) => Object.entries(doc)
  .some(([key, value]) => readingFieldOf(key) === 'complete' && /^(?:true|yes)$/i.test(String(value).trim()));

function readSlot(found, key, value, { nested, name }) {
  if (readingFieldOf(key)) return;
  const slot = normalizeSlot(key) || looseGroupOf(key);
  if (!slot) { found.warnings.push(`"${key}" is not a slot and was ignored`); return; }
  if (value === null || value === undefined || value === false) return;
  // {"outfit":{"topwear":[…],"bottomwear":[…]}}: a Kin that groups the slots under one key is understood.
  if (LOOSE_SLOTS.has(slot) && isPlainObject(value) && !nested) { mergeFound(found, outfitFromObject(value, name, true)); return; }
  const got = cleanPieces(garmentKey(key) ? namedByKey(value, key) : value, name, slot);
  if (got === null) found.errors.push(`"${slot}" must be a text or a list of texts.`);
  else addSlot(found, slot, { ...got, unread: isUnread(got, value) });
}

/** "same as before" or "not mentioned": the slot is named, and tells nothing about its pieces. */
const isUnread = (got, value) => !got.naked && !got.nothing && [value].flat().some(Boolean)
  && ![got.pieces, got.states, got.removed, got.denied].some((list) => list.length > 0);

/** One slot's pieces, states and "naked" into the outfit; clothing slots that said only "nothing" are counted. */
function addSlot(found, slot, got) {
  addPieces(found.outfit, slot, got.pieces);
  if (got.states.length) found.outfit[STATES] = union(found.outfit[STATES], got.states);
  if (got.naked) found.outfit[NAKED_KEY] = true;
  if (got.undressed) found.outfit._undressed = true;
  if (got.nothing && !got.pieces.length) found.outfit._empty = union(found.outfit._empty, [slot]);
  if (got.shoesOff) found.outfit._shoesOff = true;
  if (got.unread) found.outfit._unread = union(found.outfit._unread, [slot]);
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

const FLAGS = new Set([NAKED_KEY, '_shoesOff', '_undressed', '_inferredNaked', '_complete']);
const SLOT_LISTS = new Set([STATES, '_empty', '_unread']);

/** A group's outfit into the answer's: pieces added, states joined, "naked" kept (a flag, not a list of pieces). */
function mergeFound(found, inner) {
  for (const [slot, value] of Object.entries(inner.outfit)) {
    if (FLAGS.has(slot)) found.outfit[slot] = true;
    else if (SLOT_LISTS.has(slot)) found.outfit[slot] = union(found.outfit[slot], value);
    else if (slot === '_removed' || slot === '_denied') {
      for (const [which, items] of Object.entries(value)) addNested(found.outfit, slot, which, items);
    } else addPieces(found.outfit, slot, value);
  }
  found.warnings.push(...inner.warnings);
  found.errors.push(...inner.errors);
}

/** Read location statements again after JSON validation so key order cannot settle a conflict. */
function readLocation(values, name, errors) {
  const before = errors.length;
  const locations = new Map();
  const exclusions = new Map();
  for (const claim of values.filter((value) => value !== false).flatMap((value) => currentObservation(usableValue(value, 'location'), name, 'location') ?? [])) {
    if (typeof claim !== 'string') { errors.push('"location" must be a text.'); continue; }
    const absent = claim.match(/^(?:(?:I am|I'm|I’m)\s+)?(?:not|no longer)\s+((?:at|in|on|inside|outside)\s+.+)$/i);
    const place = cleanLocation(absent ? absent[1] : claim);
    if (!place) continue;
    const description = describeLocation(place);
    (absent ? exclusions : locations).set(description.toLowerCase(), absent ? description : place);
  }
  // A list with something else in it settles nothing.
  return errors.length > before ? { location: null, excludedLocation: null, conflicting: true } : resolveLocation(locations, exclusions);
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
 *   makeup: string|null, asleep?: boolean, awakeInPose?: boolean, endedAction?: string, endedPose?: string, excludedLocation?: string,
 *   warnings: string[], notEnglish: string[] }} Reading
 */

const keyOf = (doc, field) => Object.keys(doc).find((k) => readingFieldOf(k) === field);

/** What the answer says about sleep beside its words: the "asleep" key, and an activity inside the pose that nobody does asleep. */
function sleepOf(doc, action, inPose) {
  const key = keyOf(doc, 'asleep');
  const asleep = key ? readAsleep(doc[key]) : undefined;
  return { ...(asleep === undefined ? {} : { asleep }), ...(!action && activityShowsAwake(inPose) ? { awakeInPose: true } : {}) };
}

/** A field of a wrong type costs only itself, unless the answer has nothing else. */
const refused = (errors, outfit, fields) => errors.length > 0 && !fields.some(Boolean) && !Object.keys(outfit).length;

/**
 * One parse for the whole answer: where the Kin is, how it is positioned, what it is doing and what it wears.
 * Unknown keys and values of a wrong type are ignored with a warning (nothing is guessed); an answer with nothing else
 * is an error. `{}` is valid and means "nothing described".
 * @returns {Reading | Failure}
 */
export function parseReading(text, name = '') {
  const parsed = parseAnswer(text, name);
  if (!parsed.ok) return parsed;
  const { outfit, warnings, errors } = outfitOf(parsed.doc, name);
  const place = readLocation(parsed.locations, name, errors);
  let endedAction = null;
  let endedPose = null;
  let inPose = null;
  const read = (field, clean) => {
    const key = keyOf(parsed.doc, field);
    if (!key || parsed.doc[key] === false) return null;
    const others = Object.keys(parsed.doc).filter((k) => readingFieldOf(k) && readingFieldOf(k) !== field).map((k) => parsed.doc[k]);
    const value = currentObservation(usableValue(parsed.doc[key], field), name, field, capitalsAreNames(others, name));
    if (field === 'action' && typeof value === 'string') {
      const end = value.replace(/^[*\s]+|[*.!\s]+$/g, '').match(/^(?:(?:I|she|he|they)\s+)?(?:just\s+)?(?:stopped|finished|no longer)\s+(.+)$/i);
      if (end) { endedAction = cleanAction(end[1]); return null; }
    }
    if (field === 'pose' && (endedPose = endedPosture(value))) return null;
    if (field === 'pose') inPose = activityInPose(value);
    const v = clean(value);
    if (v === undefined) errors.push(`"${field}" must be a text.`);
    return v ?? null;
  };
  let { location } = place;
  let pose = read('pose', cleanPose);
  const action = read('action', cleanAction);
  const hair = read('hair', cleanHair);
  const makeup = read('makeup', cleanMakeup);
  const sleep = sleepOf(parsed.doc, action, inPose);
  // A pose that is really a place ("in the kitchen") is not a pose. It becomes the location if there is none.
  if (pose && isPlaceNotPose(pose)) {
    if (!location && !place.conflicting) location = cleanLocation(pose);
    pose = null;
  }
  if (refused(errors, outfit, [location, pose, action, hair, makeup, endedAction, endedPose, place.excludedLocation, sleep.asleep !== undefined])) return { ok: false, error: errors.join(' ') };
  warnings.push(...errors);
  // A model may copy the format example instead of describing itself. That is not a reading.
  if (looksCopiedFromExample(parsed.doc)) return { ok: false, error: 'The Kin copied the example from the question instead of describing itself.' };
  return { ok: true, outfit, location, pose, action, hair, makeup, ...(endedAction ? { endedAction } : {}),
    ...(endedPose ? { endedPose } : {}), ...sleep,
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

/** A list of clothes is the whole outfit. A list of accessories replaces only its own kinds: the glasses stay. */
function replacedByGroup(group, slots, pieces) {
  return group === 'clothing' ? slots : slots.filter((slot) => slot === group || pieces.some((piece) => slotsOf(piece).includes(slot)));
}

/** A named slot replaces its own kind of piece in a loose group. The other pieces are still worn. */
function keepOutside(wardrobe, group, slots, bottoms) {
  if (!slots.length) return;
  const kept = outsideSlots(wardrobe[group], slots, bottoms);
  if (kept.length) wardrobe[group] = kept;
  else delete wardrobe[group];
}

/**
 * Whether these pieces are the ones already known in the slot ("jeans" for the "blue jeans"). Said again, they are no
 * change of clothes: a swimsuit and jeans named together stay together.
 */
function isSaidAgain(wardrobe, slot, pieces = []) {
  const known = wardrobe[slot] || (wardrobe.clothing || []).filter((piece) => kindsOf(piece).includes(slot));
  const same = (piece, one) => isSameGarment(piece, garmentName(one)) || isSameGarment(one, garmentName(piece));
  return known.length === pieces.length && pieces.every((piece) => known.some((one) => same(piece, one)));
}

/** A loose group and its individually named slots are alternate representations of the same clothes. */
function replaceGroups(wardrobe, observation, newBottoms) {
  /** @type {Array<[string[], string]>} */
  const groups = [[GARMENTS, 'clothing'], [ACCESSORY_ORDER, 'accessories']];
  for (const [slots, group] of groups) {
    const named = slots.filter((slot) => slot !== group && observation[slot]);
    if (observation[group]) for (const slot of replacedByGroup(group, slots, observation[group])) delete wardrobe[slot];
    else if (wardrobe[group]) keepOutside(wardrobe, group, named, newBottoms);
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

/** Empties a slot, and takes the same kind of piece out of the loose group. Returns what was there. */
function emptySlot(wardrobe, slot) {
  const group = looseGroup(slot);
  const loose = group === slot ? [] : (wardrobe[group] || []).filter((piece) => slotsOf(piece).includes(slot));
  const gone = [...(wardrobe[slot] || []), ...loose];
  delete wardrobe[slot];
  if (loose.length) wardrobe[group] = wardrobe[group].filter((piece) => !loose.includes(piece));
  return gone;
}

// "clothing": ["white shirt (taken off)"] names no slot: the shirt is where it was last seen.
const slotsUnder = (slot) => ({ clothing: GARMENTS, accessories: ACCESSORY_ORDER })[slot] || [slot];

function removeClothes(wardrobe, observation) {
  const removed = [];
  for (const [slot, items] of Object.entries(observation._removed || {})) {
    for (const item of items) {
      removed.push(item);
      for (const one of slotsUnder(slot)) removeItem(wardrobe, one, item);
    }
  }
  for (const [slot, items] of Object.entries(observation._denied || {})) {
    for (const item of items) removed.push(...removeDenied(wardrobe, slot, item));
  }
  for (const slot of observation._empty || []) {
    removed.push(...emptySlot(wardrobe, slot));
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
    if (wardrobe.clothing) keepOutside(wardrobe, 'clothing', slots);
  }
}

const isCovered = (wardrobe, slot) => wardrobe[slot]?.length || wardrobe.clothing?.some((piece) => kindsOf(piece).includes(slot));
const BARE_EXTRAS = ['footwear', 'footunderwear', 'headwear']; // shoes or a hat do not dress a naked Kin

function applyPieces(wardrobe, observation, newBottoms) {
  if (replacesBottoms(observation.topwear || []) && !isSaidAgain(wardrobe, 'topwear', observation.topwear)) delete wardrobe.bottomwear;
  // Trousers replace a dress, not the cardigan over it. Leggings go under the dress.
  if (newBottoms.length && wardrobe.topwear) {
    wardrobe.topwear = wardrobe.topwear.filter((p) => !isReplacedBy(p, newBottoms));
  }
  for (const slot of [...GARMENTS, ...ACCESSORY_ORDER]) {
    if (observation[slot]) wardrobe[slot] = observation[slot];
    else if (!wardrobe[slot]?.length) delete wardrobe[slot];
  }
  if (GARMENTS.some((slot) => observation[slot] && !BARE_EXTRAS.includes(slot))) delete wardrobe._naked;
  const visible = union(wardrobe._states, observation._states)
    .filter((state) => !stateSlots[state].some((slot) => isCovered(wardrobe, slot)));
  if (visible.length) wardrobe._states = visible;
  else delete wardrobe._states;
}

const JOINERS = /^(?:[\s,.]|\b(?:and|with|wearing|accessories:|barefoot|shirtless|topless)(?=[\s,.]|$))+/i;

/** "a white shirt and blue jeans" as one piece, when both are known: the card's or a note's sentence said again. */
function isRecital(piece, known) {
  let rest = piece.toLowerCase().replace(/…$/, '');
  let named = 0;
  while ((rest = rest.replace(JOINERS, ''))) {
    const next = known.find((one) => rest.startsWith(one));
    if (!next) return named > 1 && known.some((one) => one.startsWith(rest)); // the end was cut
    rest = rest.slice(next.length);
    named += 1;
  }
  return named > 1;
}

/** The observation without sentences that only repeat known pieces: they would pile up in one slot. */
function withoutRecitals(observation, wardrobe) {
  const known = Object.entries(wardrobe).filter(([slot]) => !slot.startsWith('_')).flatMap(([, pieces]) => pieces)
    .map((piece) => piece.toLowerCase()).sort((a, b) => b.length - a.length);
  const accessories = ACCESSORY_ORDER.flatMap((slot) => wardrobe[slot] || []).map((piece) => piece.toLowerCase());
  const isRepeated = (piece, slot) => isRecital(piece, known) || (GARMENTS.includes(slot) && accessories.includes(piece.toLowerCase()));
  if (!known.length) return observation;
  return Object.fromEntries(Object.entries(observation).map(([slot, pieces]) =>
    [slot, slot.startsWith('_') ? pieces : pieces.filter((piece) => !isRepeated(piece, slot))])
    .filter(([slot, pieces]) => slot.startsWith('_') || pieces.length));
}

const EMPTY_OUTFIT = { outfit: NOT_DESCRIBED.outfit, freshOutfit: NOT_DESCRIBED.outfit, partialOutfit: false, notWearing: null };

// The Kin's own shower, bath or swim: it has put its bag, gloves and earbuds down. Only the place itself or what the Kin
// does counts, so "watching the kids in the water", "bathing the dog" and "on a boat in the sea" change nothing.
const WATER = '(?:shower|bath|bathtub|tub|pool|lake|sea|ocean|water|river|hot tub)';
const IN_WATER = String.raw`(?:in the ${WATER}|(?:in|under) (?:a|an|the|her|his|my|their|your|our) (?:(?:hot|warm|cold|long|quick) )?shower)(?=$|,|\s+(?:with|at|by|near|behind|and|while)\b)`;
const IN_WATER_PLACE = new RegExp(`^${IN_WATER}`, 'i');
const OWN = String.raw`(?=$|,|\s+(?:with|in|at|together|alone|and|while|before|after|off)\b)(?! in the (?:sun|moon)|.*\b(?:sun|moon)?light\b)`;
const BATHES = new RegExp(String.raw`^(?:(?:[a-z]+ly|still|now)\s+)*(?:(?:taking|having) (?:a|an|her|his|my|their) (?:(?!rain|baby|bridal|wedding)[a-z]+ ){0,2}(?:shower|bath)${OWN}`
  + String.raw`|(?:showering|bathing)${OWN}|skinny[- ]dipping\b|swimming\b(?! (?:pools?|lessons?|class|costume|trunks|gear|goggles))`
  + String.raw`|(?:standing|sitting|lying|laying|leaning|kneeling|soaking|relaxing|resting|reclining|floating|splashing|playing|cooling off|singing|washing (?:up|off|(?:her|his|my|their) (?:hair|body|face)))`
  + String.raw`(?: (?:up|down|back|naked|together|around|[a-z]+ly))? ${IN_WATER})`, 'i');

/** @typedef {{ location?: string|null, pose?: string|null, action?: string|null, asleep?: boolean }} OutfitScene  asleep: confirmed */
const bathes = ({ location, pose, action }) => IN_WATER_PLACE.test(location || '')
  || [pose, action].some((doing) => BATHES.test(doing || ''));
const sleeps = ({ location, pose, action, asleep }) => asleep || looksAsleep([location, pose, action].filter(Boolean).join(', '));

/** Things put down to wash, swim, sleep or undress. A Kin that says it is naked has no scarf, tie, belt or hat on either. */
function putThingsDown(wardrobe, observation, scene) {
  if (!observation._naked && !observation._undressed && !bathes(scene) && !sleeps(scene)) return false;
  const naked = observation._undressed || (observation._naked && !observation._inferredNaked);
  const before = JSON.stringify(wardrobe);
  for (const slot of ACCESSORY_ORDER) {
    if (!wardrobe[slot]) continue;
    const kept = slot === BAG_SLOT ? [] : wardrobe[slot].filter((piece) => !isPutDown(piece) && !(naked && isClothLike(piece)));
    if (kept.length) wardrobe[slot] = kept;
    else delete wardrobe[slot];
  }
  return JSON.stringify(wardrobe) !== before;
}

// ---- "outfit_complete": true
const TOP = ['topwear', 'topunderwear'];
const BOTTOM = ['bottomwear', 'bottomunderwear'];
const BODY = [...TOP, ...BOTTOM, 'clothing'];
const EXTRAS = ['headwear', 'footunderwear', ...ACCESSORY_ORDER];

/** Whether the answer says something about a slot: a piece, "none", or "same as before". */
const answers = (observation, slot) => Boolean(observation[slot]
  || [observation._empty, observation._unread].some((slots) => slots?.includes(slot)));

/** A one-piece, a top with a bottom, or a bare body: an answer that can be everything the Kin wears. */
function coversBody(observation) {
  if (observation._naked || observation._undressed || answers(observation, 'clothing') && !observation.clothing) return true;
  const loose = observation.clothing || [];
  if ([...(observation.topwear || []), ...loose].some(isOnePiece)) return true;
  const bare = (observation._states || []).flatMap((state) => stateSlots[state]);
  const covers = (slots) => slots.some((slot) => bare.includes(slot) || answers(observation, slot)
    || loose.some((piece) => kindsOf(piece).includes(slot)));
  return covers(TOP) && covers(BOTTOM);
}

/**
 * The Kin says that these slots are all it has on, so what it leaves out is gone. An answer that covers the body can
 * retire garments. One that does not, and forgets a garment the app knows, is no complete list: it takes nothing away.
 */
function retireUnnamed(wardrobe, observation, given) {
  // A repeated sentence is left out of the observation, so the rest is not the whole list.
  if (!given._complete || Object.keys(given).some((slot) => !observation[slot])) return false;
  const covered = coversBody(observation);
  const forgotten = ['topwear', 'bottomwear', 'clothing'].some((slot) => wardrobe[slot]?.length && !answers(observation, slot));
  if (!covered && (forgotten || !BODY.some((slot) => answers(observation, slot)))) return false;
  const before = JSON.stringify(wardrobe);
  const kept = new Set((observation._unread || []).flatMap(slotsUnder));
  // Underwear below clothes is not on the card, and easily left out: it stays until the Kin speaks of it.
  const garments = covered ? ['topwear', 'bottomwear', 'footwear', 'clothing'] : [];
  // "clothing": ["a shirt", "jeans", "glasses"]: the glasses are named, under a key that is not theirs.
  const named = new Set(Object.values(given).filter(Array.isArray).flat().map((piece) => piece.toLowerCase()));
  for (const slot of [...garments, ...EXTRAS]) {
    if (observation[slot] || kept.has(slot)) continue;
    const still = emptySlot(wardrobe, slot).filter((piece) => named.has(piece.toLowerCase()));
    if (still.length) wardrobe[slot] = still;
  }
  return JSON.stringify(wardrobe) !== before;
}

/** Empty slots do not contradict a known garment elsewhere. An explicit "naked" clears all garments. */
function isUndressed(wardrobe, observation) {
  if (observation._undressed) return true;
  const inferred = observation._inferredNaked && !observation._empty.includes('clothing');
  return observation._naked && !(inferred && GARMENTS.some((slot) => wardrobe[slot]?.length));
}

/** An old necklace does not make the clothes just described look old. Only an unconfirmed garment does. */
function isPartial(wardrobe, observation, differs) {
  const clothes = GARMENTS.filter((slot) => wardrobe[slot]?.length);
  return differs && (!clothes.length || clothes.some((slot) => !observation[slot]));
}

/**
 * Apply an observation and return separate card and sharing projections.
 * `partialOutfit` means the visible card contains clothes the current answer did not confirm.
 * @param {Outfit} given @param {any} previous @param {OutfitScene} [scene]
 */
export function updateWardrobe(given, previous, scene = {}) {
  const wardrobe = { ...(previous?.wardrobe || legacyWardrobe(previous?.outfit)) };
  const heard = withoutRecitals(given, wardrobe);
  const retired = retireUnnamed(wardrobe, heard, given);
  /** @type {any} */
  const observation = Object.fromEntries(Object.entries(heard).filter(([key]) => key !== '_complete' && key !== '_unread'));
  const putDown = putThingsDown(wardrobe, observation, scene) || retired;
  if (!Object.keys(observation).length) {
    return putDown ? { ...EMPTY_OUTFIT, wardrobe, outfit: describeOutfit(wardrobe), partialOutfit: true } : EMPTY_OUTFIT;
  }
  const removed = removeClothes(wardrobe, observation);
  const newBottoms = isSaidAgain(wardrobe, 'bottomwear', observation.bottomwear) ? [] : observation.bottomwear || [];
  replaceGroups(wardrobe, observation, newBottoms);
  applyBareStates(wardrobe, observation, isUndressed(wardrobe, observation));
  applyPieces(wardrobe, observation, newBottoms);
  const outfit = withRemovals(describeOutfit(wardrobe), removed);
  // An empty slot may retire stored items on the card. Only an explicitly named removal can repeat its name.
  const namedRemovals = Object.values(observation._removed || {}).flat();
  const freshOutfit = withRemovals(describeOutfit(wardrobe, observation), namedRemovals);
  const partialOutfit = isPartial(wardrobe, observation, outfit !== freshOutfit);
  return { wardrobe, outfit, freshOutfit, partialOutfit, notWearing: notWearing(observation._empty) };
}

const SLOT_NAMES = { topwear: 'a top', bottomwear: 'bottoms', footwear: 'shoes', footunderwear: 'socks', headwear: 'a hat', topunderwear: 'a bra',
  bottomunderwear: 'underwear', 'ears-accessory': 'earrings', 'eyes-accessory': 'glasses', 'neck-accessory': 'a necklace', bags: 'a bag' };

/** "Not wearing a top or shoes.": what the current answer says is off, without naming the pieces of an earlier one. */
function notWearing(empty = []) {
  const names = empty.map((slot) => SLOT_NAMES[slot]).filter(Boolean);
  return names.length ? `Not wearing ${joinNatural(names).replace(/ and /, ' or ')}.` : null;
}

/** Removing the last known piece does not establish that the Kin has no other clothes. */
function withRemovals(outfit, removed) {
  return outfit === NOT_DESCRIBED.outfit && removed.length ? `No longer wearing ${joinNatural(removed)}.` : outfit;
}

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
  const coversBottom = (outfit.bottomwear || []).length > 0 || (outfit.clothing || []).length > 0 || tops.some(isOnePiece);
  return ['headwear', 'topwear', ...(coversTop ? [] : ['topunderwear']), 'bottomwear', ...(coversBottom ? [] : ['bottomunderwear']), 'clothing', 'footwear', 'footunderwear'];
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
  const extra = (s) => toSentence(`${s}${states.length ? `, ${joinNatural(states)}` : ''}`);
  const withAcc = accessories.length ? `, with ${joinNatural(accessories)}` : '';
  if (!clothing.length && naked) return extra(`Not wearing anything${withAcc}`);
  if (!clothing.length && !accessories.length && !states.length) return NOT_DESCRIBED.outfit;
  if (!clothing.length && !accessories.length) return capitalizeFirst(`${joinNatural(states)}.`);
  if (!clothing.length) return extra(`Accessories: ${joinNatural(accessories)}`);
  return extra(`${naked ? 'Not wearing anything but' : 'Wearing'} ${joinNatural(clothing)}${withAcc}`);
}
