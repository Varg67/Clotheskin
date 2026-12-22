// What kind of garment a written piece is, for pieces the Kin named without a slot ("clothing": ["a dress", "boots"]).
const LAYERS = '(?!-|\\s+(?:shirt|coat|jacket|blouse|vest|pants|trousers|shoes|socks|boots))';
// A top that also covers the legs: underpants under it are not mentioned, and it replaces trousers.
// A dress shirt or a dress coat is no dress; a bikini top is only a top.
const ONE_PIECE = new RegExp(String.raw`\b(?:dress${LAYERS}|gown|jumpsuit|romper|playsuit|overalls|robe|bathrobe|kimono|onesie|nightgown|nightie|nightdress`
  + String.raw`|sundress|towel|pyjamas|pajamas|pjs|swimsuit|bathing suit|swimming costume|bikini(?!\s+(?:top|bottoms?))|wetsuit|catsuit|unitard|leotard)\b`, 'i');
// Worn under a dress as well as on their own.
const LEG_LAYER = /\b(?:leggings|tights|stockings|pantyhose|bike shorts|cycling shorts)\b/i;

/** @type {Array<[string, RegExp]>} */
const KINDS = [
  ['footwear', /\b(?:shoes?|sneakers?|boots?|booties|heels|stilettos|sandals?|slippers?|flats|loafers?|pumps|trainers|flip[- ]?flops|clogs|cleats|moccasins|oxfords)\b/i],
  ['footunderwear', /\b(?:socks?|stockings?|tights|pantyhose)\b/i],
  ['headwear', /\b(?:hat|cap|beanie|beret|hood|helmet|headscarf|bonnet)\b/i],
  ['bottomwear', /\b(?:jeans|pants|trousers|skirt|shorts|leggings|sweatpants|joggers|slacks|chinos|bottoms|culottes)\b/i],
  ['topunderwear', /\b(?:bra|bralette|undershirt|camisole)\b/i],
  ['bottomunderwear', /\b(?:panties|underwear|underpants|boxers?|briefs|thong|knickers)\b/i],
  ['topwear', /\b(?:shirt|t-?shirt|tee|blouse|sweater|sweatshirt|hoodie|jacket|coat|cardigan|top|tank|jumper|pullover|blazer|vest|tunic|corset|polo|turtleneck|suit)\b/i],
];

export const isOnePiece = (piece) => ONE_PIECE.test(piece);
export const isLegLayer = (piece) => LEG_LAYER.test(piece);
export const isBag = (piece) => /\b(?:bag|purse|handbag|backpack|tote|clutch|suitcase|briefcase|satchel|rucksack|basket)\b/i.test(piece);

/** The clothing slots a piece belongs to; empty when its words say nothing. */
export function kindsOf(piece) {
  const kinds = KINDS.filter(([, words]) => words.test(piece)).map(([slot]) => slot);
  return isOnePiece(piece) && !kinds.includes('topwear') ? [...kinds, 'topwear'] : kinds;
}

const EDGES = new Set(['footwear', 'headwear', 'footunderwear']);

/** The pieces of a loose group that remain when a later answer names only `slots`. */
export function outsideSlots(pieces, slots) {
  const onlyEdges = slots.every((slot) => EDGES.has(slot));
  return pieces.filter((piece) => {
    const kinds = kindsOf(piece);
    if (!kinds.length) return onlyEdges;
    if (slots.includes('bottomwear') && isOnePiece(piece)) return false;
    return !kinds.some((kind) => slots.includes(kind));
  });
}

/** "a white shirt and jeans" -> its pieces, only when every part names a garment ("a black and white shirt" is one). */
export function splitPieces(text) {
  const parts = text.split(/\s*,\s*(?:and\s+)?|\s+and\s+/);
  return parts.length > 1 && parts.every((part) => kindsOf(part).length) ? parts : [text];
}
