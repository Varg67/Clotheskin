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

// "Ari making coffee": somebody named before an activity. "Christmas shopping" and "Upstairs getting ready" are the
// Kin's own, so another person is only assumed when nothing else fits; in doubt the words are kept.
const NAMED_ACTIVITY = /^(\p{Lu}[\p{L}'’-]+)\s+(?=\p{Ll}+ing\s+\S)/u;
const A_PERSON = /^(?:(?:some|any|every)(?:one|body)|mom|mum|dad|(?:grand)?(?:mother|father)|grandma|grandpa)$/i;
// When, where or how something is done, the first half of a verb ("Spoon feeding"), or a function word ("After eating").
const NOT_A_NAME = new RegExp("['’](?:m|re|s|ve|ll|d)$|(?:ing|ly|ed|less|day|side|stairs|doors)$"
  + '|^(?:I|we|you|she|he|they|it|my|the|an?|and|or|but|not|both|all|while|when|after|before|by|with|without|from|for|about|between|like|in|on|at|into|instead'
  + '|still|just|now|then|again|also|always|almost|already|once|first|early|late|halfway|midway|together|tonight|today|morning|evening|night|midnight|weekend'
  + '|christmas|easter|halloween|spring|summer|autumn|winter|home|online|outside|inside|here|away|back|nearby|backstage|abroad|bed|couch|sofa|kitchen|balcony|porch|garden'
  + '|alone|solo|barefoot|naked|nude|awake|asleep|upright|cozy|cosy|comfy|happy|sad|sleepy|lazy|busy|drunk|tipsy|sick|quiet|calm|half|hard|deep|mid|slow'
  + '|hand|spoon|bottle|finger|speed|binge|stress|hate|rage|marathon|power|window|meal|batch|machine|vacuum|steam|group|phone|video|text|house|dog|cat|pet'
  + '|head|chin|back|chest|knees?|legs?|arms?|hands|feet|eyes|fingers)$', 'i');
// What is done to something ("making coffee"), a posture ("sitting beside her") or something done to the Kin ("reading to
// me") has a person before it. "Cookie baking with Ari" and "Wine tasting tour" have none.
const NO_OBJECT = '(?:with|without|for|to|in|into|on|onto|at|by|from|of|off|out|up|down|over|under|near|next|beside|behind|around|along|across|through|about|against|before|after|during'
  + '|until|while|as|and|or|but|then|together|alone|online|again|outside|inside|upstairs|downstairs|here|there|now|today|tonight|home|\\p{L}+ly'
  + '|(?:\\p{L}+ )?(?:session|party|event|spree|trip|tour|contest|competition|class|lesson|course|workshop|practice|marathon|night|day|date|duty)(?:e?s)?)';
const DONE_BY_SOMEBODY = new RegExp(`^(?:(?:sitting(?! for\\b)|standing|lying|leaning|kneeling|sleeping|crying|laughing|smiling|waiting)\\b|\\p{Ll}+ing\\s+(?!${NO_OBJECT}(?![\\p{L}'’-]))|.*\\bme\\b)`, 'iu');

const isSomebody = (word, activity) => A_PERSON.test(word) || (!NOT_A_NAME.test(word) && DONE_BY_SOMEBODY.test(activity));

/** The Kin's part of "<Name> <activity>", or null when the name is somebody else's. */
function namedActivity(value, name, field) {
  const found = ['pose', 'action'].includes(field) && NAMED_ACTIVITY.exec(value);
  if (!found || !name) return value;
  const activity = value.slice(found[0].length);
  if (isOwnName(found[1], name)) return activity;
  return isSomebody(found[1], activity) ? null : value;
}

// "He massages her shoulders": of two people, and which one is the Kin stays open. It is left out.
const BETWEEN_TWO = /^(?:he\s+\S+s\s+(?:.*\s)?(?:her|she)\b|she\s+\S+s\s+(?:.*\s)?(?:him|his|he)\b|(?:he|she|they)\s+\S+\s+(?:.*\s)?(?:me|my)\b)/i;

function clause(text, name, field) {
  const value = namedActivity(text.replace(TEMPORAL, ''), name, field);
  if (value === null || (field === 'action' && BETWEEN_TWO.test(value))) return null;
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
function ownClause(part, i, { parts, last, name, field }) {
  if (i && /^(?:she|he|they)\b/i.test(part)) return null;
  if (parts.length > 1 && IMPLICIT.test(part) && !last && !/^(?:I|we)\b/i.test(parts[0])) return null;
  return clause(part.replace(IMPLICIT, ''), name, field);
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
    if (!detail) last = ownClause(part, i, { parts, last, name, field }) || last;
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
