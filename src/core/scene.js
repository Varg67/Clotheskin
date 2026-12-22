// Recover the selected Kin's observation before the field cleaners remove subjects.
// A person after "to" or "with" remains the participant in the Kin's action.
import { cleanString, isOwnName } from './text.js';

const PERSON = String.raw`[\p{L}][\p{L}\p{M}'’-]*(?:\s+[\p{L}][\p{L}\p{M}'’-]*){0,5}?`;
const VERB = 'is|are|was|were|am|has|have|wears|wore|says|said|will|would|might|could|stopped|finished|smiles|laughs|sits|stands|cooks|reads|sleeps|fell|drifted|dozed|walks|takes|offers|hands';
const SUBJECT = new RegExp(`^(${PERSON})\\s+(${VERB})(?:\\s+|$)`, 'iu');
const POSSESSIVE = new RegExp(`^(${PERSON})['’]s\\s+(?=(?:hair|make-?up)\\s+(?:is|was|are)|[a-z]+ing\\b)`, 'iu');
const NEXT_SUBJECT = new RegExp(`(\\s*(?:,?\\s+but\\s+|,?\\s+while\\s+|,?\\s+and\\s+|[.;]\\s+|,\\s+))(?=(?:now\\s+)?(?:${PERSON}\\s+(?:${VERB})\\b|I['’]m\\b|(?:am|is|are)\\s+now\\b))`, 'iu');
const NONCURRENT = /^(?:(?:i|she|he|they|we)\s+)?(?:was|were|wore|had|will|would|might|could|may (?=be|go|wear|have)|used to|plan(?:ning|s)? to|wanted to|if|maybe|perhaps|yesterday|previously|earlier)\b/i;
const NON_SUBJECT = /^(?:my|your|his|her|their|our|the|a|an|not|at|in|on|near|with|wearing|talking|asking|telling|watching)\b/i;
// "holding hands", "taking walks": an activity and its object, not a person and a verb.
const ACTIVITY_OBJECT = /^\p{L}+ing\s+(?:hands|walks|reads|offers|cooks|laughs|smiles)\b/iu;
// "Hair is down", "Lipstick is smudged": a part of the look, never somebody's name.
const LOOK_PART = /^(?:hair|make-?up|lipstick|lipgloss|gloss|mascara|eyeliner|eyeshadow|blush|foundation|nails?|lips|eyes|lashes|eyebrows|brows|bangs|fringe|curls|ends|tips|roots|braids?|ponytail|pigtails|bun|legs|arms|feet)$/i;

const PRONOUN = /^(?:i|we|she|he|they)$/i;
const LABEL = /^(?:current\s+)?(?:location|place|where|pose|posture|position|action|activity|doing|hair|hairstyle|make-?up)\s*(?:[:–—]\s*|-\s+)/i;
const STARRED = /(\*{1,2})([^*]+?)\1/g;
const DIALOGUE = /"[^"]*"|“[^”]*”/g;
const TEMPORAL = /^(?:right now|currently|now|then)\s+/i;

function namedClause(value, name, subject, possessive) {
  const verb = subject[2] || '';
  if (!name) return NONCURRENT.test(verb) ? null : value;
  if (!isOwnName(subject[1], name) || /^(said|says)$/i.test(verb)) return null;
  const rest = value.slice(subject[0].length);
  if (possessive) return rest.replace(/^(?:hair|make-?up) (?:is|are)\s+/i, '');
  if (/^(has|have|wears)$/i.test(verb)) return rest;
  if (/^(is|are|am)$/i.test(verb)) return rest.replace(/^wearing\s+/i, '');
  return (verb + ' ' + rest).trim();
}

function isName(subject, name) {
  if (PRONOUN.test(subject) || NON_SUBJECT.test(subject) || LOOK_PART.test(subject)) return false;
  return !subject.includes(' ') || isOwnName(subject, name) || subject.split(' ').every(word => /^\p{Lu}/u.test(word));
}

function clause(text, name) {
  const value = text.replace(TEMPORAL, '');
  const possessive = value.match(POSSESSIVE);
  const subject = possessive || (ACTIVITY_OBJECT.test(value) ? null : value.match(SUBJECT));
  if (subject && /^(?:the|my|her|his|your|their) (?:baby|friend|sister|brother|mother|father|partner|child|dog|cat)$/i.test(subject[1])) return null;
  const named = subject && isName(subject[1], name);
  const scoped = named ? namedClause(value, name, subject, possessive) : value;
  return scoped && !NONCURRENT.test(scoped) ? scoped : null;
}

function currentText(raw, name, field) {
  const original = cleanString(raw, 600).replace(/^["“]([^"“”]+)["”]$/, '$1');
  if (!original.includes('*')) return currentClause(original, name, field);
  // Check ownership inside the action before its markdown or adjacent dialogue is removed.
  const text = original.replace(STARRED, (_, marks, words) => {
    const scoped = currentClause(words, name, field);
    return scoped ? marks + scoped + marks : '';
  });
  const outside = text.replace(STARRED, '').replace(DIALOGUE, '').trim();
  if (!outside) return text.replace(DIALOGUE, '').trim() || null;
  if (!currentClause(outside, name, field)) return text.match(STARRED)?.join(' ') || null;
  return currentClause(text, name, field);
}

/** How a later clause relates to the one before it: a detail of it ("the ends are curled"), or a statement of its own. */
function isDetail(part) {
  if (ACTIVITY_OBJECT.test(part)) return true;
  const subject = part.match(SUBJECT);
  return Boolean(subject) && !PRONOUN.test(subject[1]) && (LOOK_PART.test(subject[1]) || NON_SUBJECT.test(subject[1]));
}

// An implicit auxiliary after a foreign subject still belongs to that person.
const IMPLICIT = /^(?:am|is|are)\s+now\s+/i;

/** What a clause of its own says about the Kin, or null. A later pronoun belongs to the person named before it. */
function ownClause(part, i, { parts, last, name }) {
  if (i && /^(?:she|he|they)\b/i.test(part)) return null;
  if (parts.length > 1 && IMPLICIT.test(part) && !last && !/^(?:I|we)\b/i.test(parts[0])) return null;
  return clause(part.replace(IMPLICIT, ''), name);
}

/** What surrounds an action or a place ("the TV is on") is not part of it. */
const takesDetail = (part, field) => !['action', 'location'].includes(field) || ACTIVITY_OBJECT.test(part);

function currentClause(text, name, field) {
  const value = text.trim().replace(/,?\s+(?:who|whom|whose|which)\s+.*$/i, '').replace(LABEL, '');
  const pieces = value.split(NEXT_SUBJECT);
  const parts = pieces.filter((_, i) => i % 2 === 0);
  let last = null;
  for (const [i, part] of parts.entries()) {
    const detail = i > 0 && isDetail(part);
    // Somebody else's clause has no details to add.
    if (detail && last && takesDetail(part, field) && clause(part, name)) last += pieces[2 * i - 1] + part;
    if (!detail) last = ownClause(part, i, { parts, last, name }) || last;
  }
  return last;
}

/** Preserve invalid types for the existing validator. Lists and look objects can also contain narrated text. */
export function currentObservation(value, name, field = '') {
  if (typeof value === 'string') return currentText(value, name, field);
  if (Array.isArray(value)) {
    return value.flatMap(item => {
      if (typeof item !== 'string') return [item];
      const scoped = currentText(item, name, field);
      return scoped === null ? [] : [scoped];
    });
  }
  if (value && typeof value === 'object') {
    const parts = Object.entries(value).map(([key,item])=>[key,typeof item === 'string' ? currentText(item,name,field) : item]);
    if (parts.length && parts.every(([,item])=>item === null)) return null;
    return Object.fromEntries(parts);
  }
  return value;
}
