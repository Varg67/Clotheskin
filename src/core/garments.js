// What kind of garment a written piece is, for pieces the Kin named without a slot ("clothing": ["a dress", "boots"]).
import { CLOTHING_SLOTS } from './constants.js';

const LAYERS = '(?!-|\\s+(?:shirt|coat|jacket|blouse|vest|pants|trousers|shoes|socks|boots))';
const PART = '(?!\\s+(?:top|shirt|jacket|vest|blouse|pants|trousers|bottoms?|shorts|skirt))'; // "a pajama top" is only a top
// A top that also covers the legs: underpants under it are not mentioned, and it replaces trousers.
// A dress shirt or a dress coat is no dress. A towel over the shoulder covers nothing.
const ONE_PIECE = new RegExp(String.raw`\b(?:(?!headdress)[a-z]*dress${LAYERS}|[a-z]*gown|jumpsuit|romper|playsuit|overalls|coveralls|dungarees|bathrobe|robe`
  + String.raw`|kimono|yukata|kaftan|caftan|sari|saree|abaya|onesie|nightie|nightshirt|negligee|négligée|chemise|babydoll|slip(?![- ]?ons?\b)`
  + String.raw`|towel(?!\s+(?:around|on|in|over|across) (?:her|his|my|their) (?:neck|hair|head|shoulders?|arm)\b)`
  + String.raw`|(?:pyjama|pajama)s?${PART}|pjs|swimsuit|swimming costume|bikini${PART}|leotard|unitard|costume`
  + String.raw`|(?:[a-z]+ ?)?suit${PART}|(?:lingerie|lounge|loungewear|matching|two-piece) set)\b`, 'i');
const SWIMWEAR = /\b(?:swimsuit|swimming costume|(?:bathing|swim) suit|bikini|leotard)\b/i;
const BEACH_LAYER = /\b(?:shorts|sarong|skirt|wrap|pareo)\b/i;
// Worn under a dress as well as on their own.
const LEG_LAYER = /\b(?:leggings|tights|stockings|pantyhose|bike shorts|cycling shorts)\b/i;

/** @type {Array<[string, RegExp]>} */
const KINDS = [
  ['footwear', /\b(?:shoes?|sneakers?|boots?|booties|heels|stilettos|sandals?|slippers?|flats|loafers?|pumps|trainers|flip[- ]?flops|clogs|cleats|moccasins|oxfords)\b/i],
  ['footunderwear', /\b(?:socks?|stockings?|tights|pantyhose)\b/i],
  ['headwear', /\b(?:hat|cap|beanie|beret|hood|helmet|headscarf|bonnet)\b/i],
  ['bottomwear', /\b(?:jeans|pants|trousers|trunks|sarong|skirt|shorts|leggings|sweatpants|joggers|slacks|chinos|bottoms|culottes)\b/i],
  ['topunderwear', /\b(?:bra|bralette|undershirt|camisole)\b/i],
  ['bottomunderwear', /\b(?:panties|underwear|underpants|boxers?|briefs|thong|knickers)\b/i],
  ['topwear', /\b(?:shirt|t-?shirt|blouse|sweater|sweatshirt|hoodie|jacket|coat|cardigan|top|tank|jumper|pullover|blazer|vest|tunic|corset|polo|turtleneck|tee)\b/i],
];

/** @type {Array<[string, RegExp]>} */
const ACCESSORY_KINDS = [
  ['bags', /\b(?:bag|purse|handbag|backpack|tote|clutch|suitcase|briefcase|satchel|rucksack|basket)s?\b/i],
  ['ears-accessory', /\b(?:earrings?|ear ?studs?|hoops|earbuds|earphones|headphones|airpods|ear ?cuffs?)\b/i],
  ['eyes-accessory', /\b(?:glasses|sunglasses|spectacles|shades|goggles)\b/i],
  ['neck-accessory', /\b(?:necklace|choker|pendant|scarf|tie|bow ?tie|locket)\b/i],
  ['arms-accessory', /\b(?:watch|bracelets?|bangles?|wristband|armband)\b/i],
  ['hands-accessory', /\b(?:rings?|gloves?|mittens)\b/i],
  ['waist-accessory', /\bbelt\b/i],
];
/** Things that are put down to wash, swim, sleep or undress. Jewelry and glasses stay. */
export const isPutDown = (piece) => /\b(?:gloves?|mittens|earbuds|earphones|headphones|airpods|umbrella|phone|helmet)\b|\bin (?:her|his|my|their|one|the other|each) (?:other )?hands?$/i.test(piece) || isBag(piece);

const accessoryKinds = (piece) => ACCESSORY_KINDS.filter(([, words]) => words.test(piece)).map(([slot]) => slot);
/** The slots of a loosely named piece, a garment or an accessory. */
export const slotsOf = (piece) => [...kindsOf(piece), ...accessoryKinds(piece)];

/** "dress", "Shoes" or "denim_jacket" used as a key: the slot it means, or undefined. */
export function slotOfKey(key) {
  const words = String(key).replace(/[_-]+/g, ' ').trim().split(/\s+/);
  return words.length <= 2 ? slotsOf(words[words.length - 1])[0] : undefined;
}

// A robe over other clothes leaves them on. A dress under a cardigan does not.
const OVER_CLOTHES = /\b(?:bathrobe|robe|kimono)\b/i;
/** Whether these tops leave no room for trousers put on earlier. */
export function replacesBottoms(tops) {
  const whole = tops.filter(isOnePiece);
  return whole.length > 0 && !(tops.length > whole.length && whole.every((piece) => OVER_CLOTHES.test(piece)));
}
/** Whether a dress is gone once these bottoms are named: not under leggings, nor a swimsuit under shorts. */
export const isReplacedBy = (piece, bottoms) => isOnePiece(piece)
  && !bottoms.every((one) => isLegLayer(one) || (SWIMWEAR.test(piece) && BEACH_LAYER.test(one)));

export const isOnePiece = (piece) => ONE_PIECE.test(piece);
const isLegLayer = (piece) => LEG_LAYER.test(piece);
export const isBag = (piece) => ACCESSORY_KINDS[0][1].test(piece);

/** The clothing slots a piece belongs to; empty when its words say nothing. */
export function kindsOf(piece) {
  const kinds = KINDS.filter(([, words]) => words.test(piece)).map(([slot]) => slot);
  return isOnePiece(piece) && !kinds.includes('topwear') ? [...kinds, 'topwear'] : kinds;
}

const EDGES = new Set(['footwear', 'headwear', 'footunderwear']);

/** The pieces of a loose group that remain when a later answer names only `slots`, with `bottoms` if it named any. */
export function outsideSlots(pieces, slots, bottoms = []) {
  const onlyEdges = slots.every((slot) => EDGES.has(slot) || !CLOTHING_SLOTS.includes(slot));
  return pieces.filter((piece) => {
    const kinds = slotsOf(piece);
    if (!kinds.length) return onlyEdges;
    if (bottoms.length && isReplacedBy(piece, bottoms)) return false;
    return !kinds.some((kind) => slots.includes(kind));
  });
}

/** "a white shirt and jeans" -> its pieces, only when every part names a garment ("a black and white shirt" is one). */
export function splitPieces(text) {
  const parts = text.split(/\s*,\s*(?:and\s+)?|\s+and\s+/);
  return parts.length > 1 && parts.every((part) => kindsOf(part).length) ? parts : [text];
}
