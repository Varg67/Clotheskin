// The short phrases of a reading, cleaned and turned into the card's sentences: where the Kin is, its pose and
// action, its hair and makeup. A roleplay model writes them loosely ("I'm in the kitchen right now", "*smiles*
// sitting", "Bia is cooking", "going to read later"), so the usual slips are repaired here, and plans, speech,
// feelings and placeholders are not kept. Returns null for "nothing new" (the card then keeps the last known one).
import { cleanString, toSentence, clipWords, trimEndPunctuation, stripWrapping, joinNatural, nothingSaid, NOT_STATED_OR_UNSURE, UNCHANGED } from './text.js';
import { NOT_DESCRIBED } from './constants.js';

// ---- shared first steps
const CLOTHES_CLAUSE = /\s*[,;–—-]?\s*\b(?:(?:getting|being|fully|half|still|all)\s+)?(?:wearing|dressed|undressed)\b.*$/i; // "…, wearing a robe"
// In a pose or an action "getting dressed" is something the Kin does, and "fully dressed" how it is.
const CLOTHES_WORN = /\s*[,;–—-]?\s*\b(?:wearing\b|(?:(?:fully|still|half|nicely|casually|smartly)\s+)?(?<!\bget(?:s|ting)?\s)dressed (?:only )?in\b).*$/i;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Text, a list of texts (joined) or nothing. Returns string | null | undefined (wrong type). */
function rawText(v, max) {
  if (v === null || v === undefined) return null;
  let s;
  if (Array.isArray(v)) {
    if (v.some((x) => typeof x !== 'string')) return undefined;
    s = v.map((x) => x.trim()).filter(Boolean).slice(0, 3).join(', ');
  } else if (typeof v === 'string') s = v;
  else return undefined;
  const text = trimEndPunctuation(stripWrapping(cleanString(s, max)));
  const quotes = (t) => t.split('"').length - 1;
  return quotes(text) % 2 && quotes(s) % 2 === 0 && !text.startsWith('"') && /"[\s.!?*]*$/.test(s) ? `${text}"` : text; // watching "Dune"
}

// "the chat does not say", "same as before": nothing new (the last known sentence stays).
const CHAT_SAYS_NOTHING = 'the (recent )?(chat|conversation) (does not|doesn[\'’]t|did not|didn[\'’]t)';

// ---- location: a short phrase that already starts with in / at / on ("in the kitchen", "at the hospital")
const EN_PREP = 'in|inside|at|on|outside|near|nearby|by|under|over|above|below|around|across|along|between|beside|behind|next|close|through|from|to|towards?|back|upstairs|downstairs';
const MOTION = 'heading|going|walking|driving|travell?ing|commuting|returning|coming|leaving|riding|flying|running|jogging|cycling|biking|sailing';
const PT_PREP = 'em|na|no|nas|nos|numa|num|ao|à|aos|às|pra|para|de|da|do|das|dos|perto|dentro|fora|sobre|sob|entre|até';
const STARTS_PLACE = new RegExp(`^(${EN_PREP}|${MOTION}|on the way)\\b`, 'i');
const STARTS_PORTUGUESE = new RegExp(`^(${PT_PREP})(?=\\s|$)`, 'i'); // \b is unreliable with accents
const IS_MOTION = new RegExp(`^(${MOTION})$`, 'i');
// "in Ari's lap", "in a lunge", "in downward dog": how the Kin is held or placed, not where it is.
const SEATED_IN = /^in (?:front of\b|(?:\S+ ){1,3}?(?:chair|armchair|recliner|hammock|splits)\b)/i;
const HELD_POSE = /^in (?:(?!the\b)\S+ ){1,3}?(?:arms?|lap|embrace|hug|hold|lunge|plank|squat|splits?|crouch|cuddle|ball|handstand|headstand|(?:\S+ )?(?:pose|position|stance|stretch)|dog|cobra|warrior|lotus)\b/i;
const NO_PLACE = nothingSaid({
  extra: ['nowhere', 'somewhere( else)?', 'elsewhere', 'unclear', 'unsure', 'unchanged', '(the )?same', 'no (specific |particular )?(place|location)'],
  notWords: NOT_STATED_OR_UNSURE,
});
// "Not specified in the chat", "unknown location", "same place as before": no new place. (With nothing new, the card
// keeps the last known place: such a sentence must never replace it.)
const NO_PLACE_START = new RegExp(`^(unknown|unspecified|unclear|not (mentioned|specified|stated|known|described|clear|given|said)|no (specific |particular |clear )?(place|location|info)|${CHAT_SAYS_NOTHING}|(the )?same (place|location|room|spot)|still the same|as before)\\b`, 'i');
const MAX_LOCATION = 80;
const ING_PLACE = new Set(['building', 'wedding', 'meeting', 'landing', 'crossing', 'parking', 'clearing', 'gathering', 'evening', 'morning']);
const ROOM_WORD = 'rooms?|area|hall|lot|garage|pool|mall|centre|center|alley|lane|rink|deck|booth|station';
const PLACE_COMPOUND = new RegExp(`^(${ROOM_WORD})\\b`, 'i');
const ROOM_NAME = new RegExp(`^\\s*[a-z]+ing (?:${ROOM_WORD})\\b`, 'i');
// ", cooking dinner" (not ", Spring Street" and not ", living room")
const ACTIVITY_CLAUSE = new RegExp(`\\s*[,;]\\s*(?![a-z]+ing (?:${ROOM_WORD})\\b)[a-z]+ing\\b.*$`);
const WHILE_CLAUSE = new RegExp(`\\s+(while|as|and)\\s+(?![a-z]+ing (?:${ROOM_WORD})\\b)[a-z]+ing\\b.*$`, 'i');
// A label the Kin wrote into the value: "Location: in the kitchen".
const LABEL = /^(current\s+)?(location|place|where)\s*[:\-–—]\s*/i;
// "Bia is in the kitchen": a roleplay answer in the third person, with the Kin's own name.
const NAMED_PLACE_SUBJECT = new RegExp(`^(?:[A-Z][\\w'’-]*\\s+){1,2}(?:is|was)\\s+(?=(${EN_PREP}|${MOTION}|on the way)\\b)`, 'i');
// In a travel phrase, company may appear before the route ("walking with Isa to work").
const COMPANY_PERSON = "(?:you|me|him|her|them|us|\\p{Lu}[\\p{L}'’-]*(?:\\s+\\p{Lu}[\\p{L}'’-]*)*|(?:my|his|her|their|our|your)\\s+\\w+|the person|friends|family)";
const COMPANY = new RegExp(`\\s+(?:together\\s+)?with\\s+${COMPANY_PERSON}(?:(?:,\\s*|\\s+and\\s+)${COMPANY_PERSON})*(?=\\s|[,.;!?]|$)`, 'u');
const TRAVEL_ROUTE = /^\s+(?:to|towards?|from|via|through|along|into|onto)\s+/i;
const STARTS_TRAVEL = new RegExp(`^(?:${MOTION}|on the way)\\b`, 'i');
const DIRECTION = /^\s+(?:up|down|across|around|out of|back|home|away|upstairs|downstairs|outside|inside)\b/i;
// "leaving the office" is a departure; "leaving a message" is not.
const DEPARTING = /^leaving(?!.*\b(?:messages?|notes?|voicemails?|comments?|reviews?|tips?|marks?|traces?|space|room for)\b)/i;

/** A cleaned action supplies movement evidence when its travel verb is bare or followed by a route. */
function hasTravelMotion(action) {
  if (DEPARTING.test(action ?? '')) return true;
  const verb = STARTS_TRAVEL.exec(action ?? '');
  if (!verb) return false;
  const route = action.slice(verb[0].length);
  return !route || TRAVEL_ROUTE.test(route) || DIRECTION.test(route);
}

// A caller's location can follow a phone conversation without identifying the Kin's location.
const PHONE_CALL = /(?:^|\s+)(?:on the phone|on a (?:video |voice )?call)\s+with\b.*$/i;
const DEPARTED = /^(?:I\s+)?(?:have\s+)?(?:just\s+)?left\s+(?!(?:wing|bank|field|side)\b)/i;
const ARRIVAL_AFTER_DEPARTURE = /\band\s+(?:now\s+)?(?:I(?:['’]m| am)|am)\s+(?:now\s+)?(.+)$/i;
const NONCURRENT_PLACE = /^(?:about to|maybe|perhaps|possibly|not|no longer|if|I\s+(?:will|would|might|may|was|were)|(?:will|would|might|may)\s+(?:be|go|head)|was|were|(?:I['’]m\s+)?(?:planning|hoping) to)\b/i;

// "at the gym later", "at the beach, planned", "in her dream, on a beach": not where the Kin is.
const PLANNED_PLACE = /(?<!\b(?:for|until|before)\s)\b(?:later|tomorrow|soon|afterwards)$|,\s*(?:planned|imagined|imaginary|hypothetical)$/i;
const IMAGINED = '(?:a|an|the|my|her|his|their) (?:day)?(?:dreams?|nightmares?|imagination|memory|memories|fantasy)';
const IMAGINED_PLACE = new RegExp(`^in ${IMAGINED}(?=$|\\s*,|\\s+(?:of|about|where|on|at|in)\\b)|,\\s*in ${IMAGINED}$`, 'i');
const notHere = (place) => NONCURRENT_PLACE.test(place) || PLANNED_PLACE.test(place) || IMAGINED_PLACE.test(place)
  || (STARTS_TRAVEL.test(place) && scheduledAction(place));

// "just arrived at the airport", "moved to the balcony": the arrival goes and the place stays.
const ARRIVED = /^(?:(?:just|finally|now|already)\s+)*(?:arrived|moved|stepped|got)\s+(?:(to|into|onto)\s+(.+)|((?:at|in|on|inside|outside)\s+\S.*|(?:back\s+)?home|outside|upstairs|downstairs))$/i;
const SURFACE = /\b(?:balcony|porch|terrace|rooftop|roof|patio|deck|beach|street|bus|train|plane|sofa|couch)$/i;

function withoutArrival(place) {
  const arrival = ARRIVED.exec(place);
  if (!arrival) return place;
  const [, to, reached, whole] = arrival;
  if (whole) return whole;
  if (AT_PLACE.has(reached.toLowerCase())) return `at ${reached}`;
  return `${/^onto$/i.test(to) || SURFACE.test(reached) ? 'on' : 'in'} ${reached}`;
}

const PLACE_PARTS = /^(?:(?:in|inside|at|on)\s+)?(?:(the|a|an|my|her|his|their|our|your)\s+)?(.+?)(?:\s+at home)?$/i;
const OWNERS = new Set(['her', 'his', 'their', 'our', 'your']);

/** The same place in other words: "at the café" and "in the cafe", "the living room" and "her living room at home". */
export function samePlace(one, other) {
  const [a, b] = [one, other].map((place) => PLACE_PARTS.exec(trimEndPunctuation(String(place ?? '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
  if (!a || !b) return !a && !b;
  const owners = [a[1], b[1]];
  // "her room" and "his room", "my place" and "your place"
  const twoOwners = a[1] !== b[1] && (owners.every((owner) => OWNERS.has(owner)) || (owners.includes('my') && owners.includes('your')));
  return a[2] === b[2] && !twoOwners;
}

function withoutCompany(s) {
  const company = COMPANY.exec(s);
  if (!company) return s;
  const before = s.slice(0, company.index);
  if (!STARTS_TRAVEL.test(before)) return before;
  const after = s.slice(company.index + company[0].length);
  return TRAVEL_ROUTE.test(after) ? before + after : before;
}

// "in the living room watching TV": an activity right after the place. "at the painting class" and "a reading nook" stay.
// "at a gallery opening", "at a poetry reading": the word names an event, unless an object follows ("at the door opening
// a package") or somebody reads at a real place ("at the café reading").
const READING_SPOT = /^(?:table|desk|counter|window|door|bookstore|bookshop|stop|place|house|apartment)$/i;
function isEvent(verb, next, before) {
  if (!/^at$/i.test(before[0]) || /^(?:a|an|the|my|her|his|their|your|some)$/i.test(next ?? '')) return false;
  const last = before[before.length - 1].toLowerCase();
  return /^opening$/i.test(verb) || (/^reading$/i.test(verb) && ![COMMON_PLACE, AT_PLACE].some((places) => places.has(last)) && !READING_SPOT.test(last));
}
const BARE_ACTIVITY = /\s+([a-z]+ing)(?=$|\s+(?:a|an|the|my|her|his|their|your|some|with|on|at|to|for|dinner|breakfast|lunch|coffee|tea|tv|music|movies|clothes|dishes)\b).*$/i;
function withoutActivity(match, verb, offset, place) {
  const before = place.slice(0, offset).trim().split(/\s+/);
  if (isEvent(verb, place.slice(offset).trim().split(/\s+/)[1], before)) return match;
  const isPlace = before.length > 1 && !/^(?:a|an|the|my|her|his|their|your|our|in|at|on|and|,)$/i.test(before[before.length - 1]);
  return isPlace && ACTIVITIES.has(verb.toLowerCase()) ? '' : match;
}

/** The place alone: no label, brackets, subject, time words, clothes, activity or company around it. */
function placeOnly(text) {
  // "in the kitchen (cooking)": an activity in brackets goes; any other bracket becomes a comma clause.
  let s = text.replace(LABEL, '').replace(/\s*\(([^()]*)\)?/g, (m, inner) => ((/^\s*[a-z]+ing\b/.test(inner) && !ROOM_NAME.test(inner)) || !inner.trim() ? '' : `, ${inner.trim()}`));
  s = s.replace(NAMED_PLACE_SUBJECT, '');
  // "I'm in the kitchen right now", "She is at the hospital": the subject and the time words go.
  s = s.replace(/^((currently|right now|still|now)\s+)?((i|she|he|they|we)\s+(am|is|are|['’]?m)|i['’]m|she['’]s|he['’]s|they['’]re|we['’]re)\s+((currently|still|now|just)\s+)?/i, '')
    .replace(/^(currently|right now|still|now)\s+(?=(in|at|on|inside|outside|near)\b)/i, '')
    .replace(/[\s,]+(right now|at the moment|currently|now|still)$/i, '');
  return withoutCompany(s.replace(PHONE_CALL, '')).replace(CLOTHES_CLAUSE, '') // clothes do not belong here
    .replace(ACTIVITY_CLAUSE, '').replace(WHILE_CLAUSE, '').replace(BARE_ACTIVITY, withoutActivity)
    .replace(/[.;,!?\s]+$/, '');                                             // the clauses above may leave a comma behind
}

/**
 * A posture or activity first ("sitting on the sofa", "cooking in the kitchen") is dropped when a place
 * follows; with no place after it, there is no place (null). "living room", "waiting room", "parking lot" and "a
 * building" are places, not a posture with a place after it.
 */
function withoutLeadingPosture(s) {
  const lead = s.match(/^([a-z]+ing|seated|perched|sat|stood|lay)(?:\s+(.*))?$/i);
  if (!lead || ING_PLACE.has(lead[1].toLowerCase()) || PLACE_COMPOUND.test(lead[2] || '') || IS_MOTION.test(lead[1])) return s;
  const rest = (lead[2] || '').trim();
  if (STARTS_PLACE.test(rest) || STARTS_PORTUGUESE.test(rest)) return rest;
  // A capitalized proper name such as "Reading" or "Spring Hill" can also end in -ing.
  if (/^[A-Z]/.test(s) && !POSTURE_WORD.test(lead[1])) return s;
  return null;
}

/**
 * Cleans the Kin's location. Returns a string, null (nothing stated) or undefined (wrong type).
 * The Kin is asked for the place only, so the usual slips are repaired: markdown and quotes around it, a label, a
 * posture or activity in front of it ("sitting on the sofa in the living room"), a clause after it (", cooking dinner",
 * "while reading", "wearing a robe", "with Ari"), or a list instead of a text.
 */
export function cleanLocation(v) {
  const raw = rawText(v, 400);
  if (raw === null || raw === undefined) return raw;
  let place = placeOnly(raw);
  if (DEPARTED.test(place)) {
    const arrival = ARRIVAL_AFTER_DEPARTURE.exec(place);
    if (!arrival) {
      const from = place.replace(DEPARTED, '').trim();
      return clipWords('left ' + from, MAX_LOCATION);
    }
    if (!STARTS_PLACE.test(arrival[1])) return null;
    place = arrival[1];
  }
  if (notHere(place)) return null;
  const s = withoutLeadingPosture(withoutArrival(place));
  if (!s || HELD_POSE.test(s) || NO_PLACE.test(s) || NO_PLACE_START.test(s) || UNCHANGED.test(s.replace(/^(?:in|at|on|inside)\s+/i, ''))) return null;
  return clipWords(s, MAX_LOCATION);
}

// Common places written bare ("kitchen", "Living room"): they get "in the". A few get "at" ("at home", "at work").
const COMMON_PLACE = new Set([
  'kitchen', 'kitchenette', 'bedroom', 'bathroom', 'living', 'dining', 'lounge', 'hallway', 'hall', 'garden', 'backyard', 'yard',
  'garage', 'office', 'study', 'library', 'classroom', 'car', 'bus', 'train', 'park', 'cafe', 'café', 'restaurant', 'bar', 'pub',
  'shop', 'store', 'mall', 'gym', 'pool', 'beach', 'street', 'balcony', 'attic', 'basement', 'cellar', 'porch', 'room', 'shower',
  'bath', 'bathtub', 'studio', 'apartment', 'flat', 'house', 'hotel', 'hospital', 'station', 'airport', 'supermarket', 'market',
  'club', 'theater', 'theatre', 'cinema', 'laundry', 'closet', 'terrace', 'rooftop', 'patio', 'lobby', 'elevator', 'stairs',
  'staircase', 'guest', 'master', 'spare', 'kids', 'nursery', 'dressing', 'waiting', 'break', 'meeting', 'locker', 'changing', 'tv',
  'family', 'sitting', 'front', 'back', 'parking', 'swimming', 'shopping', 'bowling', 'building',
]);
const AT_PLACE = new Set(['home', 'work', 'school', 'college', 'university', 'uni', 'church', 'the office']);
// Portuguese place words, shown as written (the question asks for English; this only keeps "Cozinha" from "in Cozinha").
const PT_PLACE = new Set(['cozinha', 'sala', 'quarto', 'banheiro', 'varanda', 'jardim', 'escritório', 'carro', 'casa', 'garagem', 'quintal', 'corredor']);

const ON_IT = /^(?:the |a )?(?:balcony|porch|terrace|rooftop|roof|patio|deck|beach|sofa|couch|stairs|steps|dock|pier|swing|lawn|grass|floor|(?:park )?bench)$/i;

/** A place written bare gets its preposition: "kitchen" -> "in the kitchen", "home" -> "at home". */
function withPreposition(v, first) {
  if (STARTS_PLACE.test(v) || STARTS_PORTUGUESE.test(v) || PT_PLACE.has(first)) return v;
  if (AT_PLACE.has(v.toLowerCase())) return `at ${v}`;
  if (ON_IT.test(v)) return /^(?:the|a)\b/i.test(v) ? `on ${v}` : `on the ${v}`;
  if (/^bed$/i.test(v)) return 'in bed';
  if (COMMON_PLACE.has(first)) return `in the ${v}`;
  if (/^(the|a|an|my|our|his|her|their|your)\b/i.test(v) || /^[A-Z]/.test(v)) return `in ${v}`;
  return v;
}

/**
 * "in the kitchen" -> "In the kitchen." A bare noun phrase gets its preposition (articles and proper names "in", common
 * places "in the", "home" and "work" "at"); any other bare word, and anything Portuguese, is shown as written.
 */
export function describeLocation(value) {
  if (!value) return NOT_DESCRIBED.location;
  let v = value.trim();
  const first = v.split(/[\s,]+/)[0].toLowerCase();
  // "Kitchen" and "Living room" are common nouns written with a capital, not names: "in the kitchen", not "in Kitchen".
  if (COMMON_PLACE.has(first) || PT_PLACE.has(first)) v = v[0].toLowerCase() + v.slice(1);
  return toSentence(withPreposition(v, first));
}

// ---- pose and action
const NO_VALUE = nothingSaid({ notWords: NOT_STATED_OR_UNSURE });
const NO_ACTION = /^(nothing( in particular| special)?|doing nothing|idle|no (specific |particular )?(action|activity))$/i;
const PLAN_OR_PAST = /^(will|would|about to|planning to|plans? to|wants? to|wanted to|hoping to|used to|finished|stopped|was|were|had|just (finished|stopped))\b/i;
// "going to the store" is movement in progress; "going to read" is a plan. Future time words are plans too.
const PLANNED_VERBS = [
  'read', 'eat', 'drink', 'sleep', 'take', 'make', 'cook', 'watch', 'play', 'call', 'write', 'study', 'have', 'get', 'buy', 'try',
  'go', 'do', 'see', 'meet', 'visit', 'clean', 'wash', 'work', 'start', 'check', 'lie', 'sit', 'relax', 'rest', 'shower', 'bathe',
  'leave', 'head', 'text', 'ask', 'tell', 'order',
];
const FUTURE_WORD = /\b(later|tomorrow|soon|afterwards|next (week|time)|in a (bit|moment|while)|in \d+ (minutes?|hours?))\b/i;
// A state of mind is not an action. "Being hugged by Ari" is something that happens to the Kin.
const FEELING = /^(?:feeling|seeming|being(?!\s+(?:\p{L}+ly\s+)?(?:\p{L}{2,}ed|held|fed|led|driven|shown|taught|given|taken|woken|hit|bitten|sung|read)\b))\b/iu;
// A feeling is not an action: "happy", "a bit tired".
const FEELINGS = [
  'happy', 'sad', 'tired', 'sleepy', 'exhausted', 'bored', 'angry', 'mad', 'nervous', 'excited', 'anxious', 'calm', 'relaxed',
  'content', 'annoyed', 'upset', 'embarrassed', 'shy', 'flustered', 'curious', 'confused', 'worried', 'scared', 'afraid', 'hungry',
  'thirsty', 'lonely', 'jealous', 'in love', 'sick', 'comfortable', 'cozy', 'cosy', 'cold', 'warm', 'hot',
];
const FEELING_WORD = new RegExp(`^((very|so|a (bit|little)|quite|really|kind of|slightly|still)\\s+)?(${FEELINGS.join('|')})(\\s+and\\s+[a-z]+)?$`, 'i');
const SUBJECT = /^((currently|right now|now|just)\s+)?((i|she|he|they|we)\s+(am|is|are)|i['’]m|she['’]s|he['’]s|they['’]re|am|is|are)\s+((currently|right now|now|just)\s+)?/i;
const PLACE_ONLY_START = /^(in|at|inside|outside|near|nearby)\b/i;
const STATIONARY_POSES = [
  'sitting', 'seated', 'standing', 'lying', 'laying', 'leaning', 'kneeling', 'crouching', 'squatting', 'reclining',
  'resting', 'lounging', 'slouching', 'perched', 'curled', 'stretched',
];
const POSTURES = [...STATIONARY_POSES, 'walking', 'sleeping'];
const POSTURE_WORD = new RegExp(`\\b(${POSTURES.join('|')})\\b`, 'i');
const STARTS_STATIONARY = new RegExp(`^(?:${STATIONARY_POSES.join('|')})\\b`, 'i');
// Cannot be done lying down, and the second group not sitting either, unless the posture itself is in the bath.
const UPRIGHT = /^(?:cooking|baking|frying|grilling|(?:making|preparing|fixing) (?:\S+ ){0,2}(?:breakfast|lunch|dinner|food|coffee|tea)|washing|cleaning|tidying|ironing|gardening|shopping|getting dressed)\b/i;
const ON_THE_MOVE = /^(?:(?:taking|having) (?:a|an|her|his|my|their) (?:[a-z]+ ){0,2}(?:shower|bath)|showering|bathing|vacuuming|sweeping|mopping|(?:washing|doing) (?:the )?dishes|cooking)\b/i;
const IN_WATER = /\b(?:shower|bath|bathtub|tub|water)\b/i;
const LYING = /^(?:lying|laying|curled|reclining|stretched|snuggled|sprawled)\b/i;
const SITTING = /^(?:sitting|seated|perched|lounging|slouching)\b/i;
// Needs one's feet, so an older sitting or lying posture is over. Anything not listed keeps the posture.
const ON_YOUR_FEET = new RegExp('^(?:packing (?!.*\\b(?:lunch|bowl)\\b)|opening (?:the|a) (?:\\S+ )?(?:fridge|refrigerator|door|window|curtains?|closet|cupboard|oven)|closing (?:the|a) (?:door|window|curtains?)'
  + '|answering the door|decorating|hanging (?:up )?(?:the|a|her|his|my|their|some)|cleaning|tidying|dusting|scrubbing|loading|unloading|watering|setting (?:the|a) table|making (?:the|her|his|my|their) bed'
  + '|carrying|grabbing|fetching|looking for|searching for|moving (?:the|a|furniture)|browsing (?:the )?(?:shelves|racks|aisles|stalls)|shopping|working out|exercising|lifting|doing (?:the )?(?:laundry|dishes|yoga|squats|chores)'
  + '|trying on|getting ready|running (?!late|her|his|my|their|a )|wandering|exploring|serving|bartending|painting (?:the|a) (?:\\S+ )?(?:wall|room|fence)|playing (?:.* )?(?:basketball|tennis|football|soccer|volleyball)|cooking|baking)\\b', 'i');
// Done sitting or standing, not lying down.
const NOT_LYING = /^(?:playing (?:the )?(?:piano|drums|cello|violin)|driving|riding|sewing|(?:washing|brushing) (?:her|his|my|their) (?:hair|teeth)|typing at|working at (?:the|her|his|my|their) desk)\b/i;
const FURNITURE = /\b(table|bed|sofa|couch|desk|stove|sink|counter|bathtub|window|door)\b/i;
const WORK_SPOT = /\b(?:stove|sink|fridge|closet|wardrobe|dresser|ironing board)\b/i;
const LEISURE = /^(?:watching|reading|eating|playing|studying|scrolling|gaming|taking a (?:bath|nap))\b/i;
const WHILE_WALKING = /^(?:talking|chatting|holding|listening|looking|laughing|smiling|singing|humming|texting|whispering|admiring|drinking|sipping|eating (?:an? )?(?:ice cream|snack|apple)|carrying|walking|pushing|window|exploring|enjoying|calling|telling|teasing|thinking|kissing)\b/i;
const spot = (s) => FURNITURE.exec(s)?.[1].toLowerCase().replace('couch', 'sofa');

/** Whether an activity cannot be what somebody in this posture does. Words that are no -ing activity settle nothing. */
function leavesPosture(pose, action) {
  if (!/^(?:[a-z]+ly\s+)*[a-z]+ing\b/i.test(action)) return false;
  if (IN_WATER.test(pose)) return false;
  if (LYING.test(pose)) return ON_YOUR_FEET.test(action) || NOT_LYING.test(action);
  if (SITTING.test(pose)) return ON_YOUR_FEET.test(action);
  if (/^(?:walking|pacing)\b/i.test(pose)) return !WHILE_WALKING.test(action);
  return WORK_SPOT.test(pose) && LEISURE.test(action);
}
const AT_A_SPOT = /\b(?:at|on|in|by) (?:the|her|his|my|their|a) \w+$/i;
const twoSpots = (pose, action) => AT_A_SPOT.test(action) && Boolean(spot(pose) && spot(action)) && spot(pose) !== spot(action);

const isImpossible = (pose, action) => leavesPosture(pose, action) || twoSpots(pose, action) || !IN_WATER.test(pose)
  && (/^(?:taking a bath|bathing)\b/i.test(action) || (LYING.test(pose) && (UPRIGHT.test(action) || ON_THE_MOVE.test(action))) || (SITTING.test(pose) && ON_THE_MOVE.test(action)));
const isStationaryPose = (pose) => STARTS_STATIONARY.test(pose);

/** @type {Array<[string, RegExp]>} */
const POSTURE_KINDS = [
  ['stand', /^standing\b/i], ['sit', /^(?:sitting|seated|perched)\b/i], ['lie', /^(?:lying|laying)\b/i],
  ['kneel', /^kneeling\b/i], ['crouch', /^(?:crouching|squatting)\b/i], ['walk', /^(?:walking|pacing)\b/i],
];
const postureKind = (s) => POSTURE_KINDS.find(([, re]) => re.test(s))?.[0];
// Moving with the whole body, in any posture; "riding the bus" is done sitting.
const MOVING = /^(?:swimming|climbing|crawling|hiking|skating|skiing|surfing|sprinting|strolling|wandering|pacing|chasing|walking (?:the|her|his|my|their) dogs?|following .*\b(?:upstairs|downstairs|inside|outside|to|into|out)|riding .*\b(?:bike|bicycle|horse|motorcycle|motorbike|scooter|skateboard))\b/i;
const VEHICLE = /\b(bike|bicycle|horse|motorcycle|motorbike|scooter|saddle)\b/i;
// Done on one's feet, so "standing by the stove, dancing" is fine.
const ON_FEET = /^(?:dancing|jumping|skipping|twirling|getting (?:up|off|out of))\b(?!.*\b(?:seat|chair|place)\b)/i;
// A change of posture is over once a new posture is described.
const CHANGING_POSTURE = /^(?:getting (?:up|off|out of)|(?:standing|sitting|lying|laying|kneeling|crouching) (?:up|down))\b/i;

/** Whether a posture and an action seen at different times cannot be true together ("lying in bed", "swimming"). */
export function motionConflicts(pose, action) {
  const kind = postureKind(pose);
  const other = postureKind(action);
  if ((kind && other && kind !== other) || isImpossible(pose, action)) return true;
  const still = isStationaryPose(pose);
  if (still && hasTravelMotion(action)) return true;
  if ((still || kind === 'walk') && MOVING.test(action)) return !VEHICLE.test(pose);
  return still && kind !== 'stand' && ON_FEET.test(action);
}

export const isPostureChange = (action) => CHANGING_POSTURE.test(action);

/** The posture a Kin says it has left: "no longer sitting" -> "sitting", or null. */
export function endedPosture(v) {
  if (typeof v !== 'string') return null;
  const end = v.replace(/^[*\s]+|[*.!\s]+$/g, '').match(/^(?:(?:I['’]m|(?:I|she|he|they) (?:am|is|are))\s+)?(?:no longer|not|stopped)\s+([a-z]+)\b([^,;]*)$/i);
  return end && POSTURE_WORD.test(end[1]) && !/\b(?:but|and|still)\b/i.test(end[2]) ? end[1].toLowerCase() : null;
}
const MAX_DOING = 80;
// "not mentioned in the chat", "the chat does not say", "same as before": nothing new (the last known one stays).
const NO_VALUE_START = new RegExp(`^(unknown|unspecified|not (mentioned|specified|stated|known|described|clear|given|said)|${CHAT_SAYS_NOTHING}|(the )?same( as (before|earlier))?$|unchanged|as before)\\b`, 'i');
const DOING_LABEL = /^(pose|posture|position|action|activity|doing)\s*[:\-–—]\s*/i;
// "Bia is sitting on the bed": a roleplay answer in the third person, with the Kin's own name.
const NAME_SUBJECT = /^(?:[A-Z][\w'’-]*\s+){1,2}(?:is|was)\s+(?=[a-z]+ing\b|(?:seated|perched|curled|stretched)\b)|^[A-Z][\w'’-]*['’]s\s+(?=[a-z]+ing\b)/;

/** A "pose" that is really a place ("in the kitchen") and names no posture. */
export const isPlaceNotPose = (pose) => PLACE_ONLY_START.test(pose)
  && !HELD_POSE.test(pose) && !SEATED_IN.test(pose) && !POSTURE_WORD.test(pose);

// Common verbs a Kin writes in another form than "-ing": "sits on the sofa", "cook dinner", "drinks coffee".
const VERBS = new Set([
  'sit', 'stand', 'lie', 'lean', 'kneel', 'crouch', 'sleep', 'rest', 'nap', 'doze', 'lounge', 'curl', 'snuggle', 'cuddle', 'hug',
  'kiss', 'hold', 'read', 'write', 'type', 'text', 'call', 'cook', 'bake', 'eat', 'drink', 'sip', 'stir', 'chop', 'pour', 'prepare',
  'make', 'serve', 'set', 'wash', 'clean', 'tidy', 'fold', 'pack', 'brush', 'comb', 'dress', 'change', 'shower', 'bathe', 'watch',
  'look', 'stare', 'gaze', 'glance', 'smile', 'grin', 'laugh', 'giggle', 'blush', 'talk', 'chat', 'listen', 'wait', 'walk', 'run',
  'jog', 'drive', 'ride', 'play', 'work', 'study', 'draw', 'paint', 'knit', 'sew', 'sing', 'hum', 'dance', 'stretch', 'yawn',
  'relax', 'scroll', 'browse', 'shop', 'pick', 'carry', 'fix', 'adjust', 'check', 'open', 'close', 'think', 'wave', 'nod', 'sigh',
  'pace', 'tie', 'stroke', 'pet', 'feed',
]);
const ACTIVITIES = new Set([...VERBS].filter((verb) => verb !== 'set').map(ingOf));
const GOING_TO_VERB = new RegExp(`^going to (?:${[...new Set([...PLANNED_VERBS, ...VERBS])].join('|')})\\b`, 'i');

// In "packing for tomorrow's trip", the time describes the trip. In "packing tomorrow" it dates the action.
function scheduledAction(s) {
  const actionTime = s.replace(/\b(?:for|about|until|before)\s+(?:tomorrow|tonight|later|next (?:week|time))\b|\b(?:tomorrow|tonight)['’]s\b/gi, '');
  // "discussing the trip next week": the time belongs to the subject. "Meeting Ari tonight" is still to come.
  if (/^(?:discussing|planning|talking|chatting|arguing|thinking|dreaming|texting|asking)\b/i.test(actionTime)) return false;
  return FUTURE_WORD.test(actionTime) || /^(?:meeting|visiting|leaving|seeing|going|flying|moving|travell?ing|starting)\b.*\btonight\b/i.test(actionTime);
}

// Past forms only for postures ("sat on the sofa" is how many people say "sitting"); a past action may be over.
const PAST_POSTURE = { sat: 'sit', stood: 'stand', lay: 'lie', knelt: 'kneel', crouched: 'crouch', leaned: 'lean', leant: 'lean' };

/** "sits" -> "sit", "carries" -> "carry", "cook" -> "cook"; null for a word that is not one of VERBS. */
function verbBase(w) {
  const x = w.toLowerCase();
  if (VERBS.has(x)) return x;
  if (/ies$/.test(x) && VERBS.has(`${x.slice(0, -3)}y`)) return `${x.slice(0, -3)}y`;
  if (/es$/.test(x) && VERBS.has(x.slice(0, -2))) return x.slice(0, -2);
  if (/s$/.test(x) && VERBS.has(x.slice(0, -1))) return x.slice(0, -1);
  return null;
}

function ingOf(base) {
  if (/ie$/.test(base)) return `${base.slice(0, -2)}ying`; // lie -> lying
  if (/[^e]e$/.test(base)) return `${base.slice(0, -1)}ing`; // write -> writing
  if (/^[^aeiou]*[aeiou][bdgmnprt]$/.test(base)) return `${base}${base.slice(-1)}ing`; // sit -> sitting
  return `${base}ing`;
}

// "close to Ari", "work call", "dress shopping": the first word is no verb here.
const NOT_A_VERB = /^(?:close(?:$|\s+(?:to|by|behind|against|together|beside|enough))|open(?:$|\s+to)|[a-z]+\s+(?:calls?|shopping|meeting|party|class|practice|rehearsal|session|night|date|break|time|fitting|shift|lesson|cent(?:er|re))\b)/i;

/** "sits on the sofa" -> "sitting on the sofa", "cook dinner" -> "cooking dinner"; anything else as it is. */
function toIng(s, { posture = false } = {}) {
  const m = s.match(/^([A-Za-z]+)(?![-'’])(.*)$/);
  if (!m || NOT_A_VERB.test(s)) return s;
  const base = (posture && PAST_POSTURE[m[1].toLowerCase()]) || verbBase(m[1]);
  return base ? `${ingOf(base)}${m[2]}` : s;
}

/** "*smiles* cooking" -> "cooking": a *roleplay* aside goes, before anything trims the stars at the edges. */
function withoutAsides(v) {
  if (typeof v !== 'string') return v;
  const marked = [];
  const outside = v.replace(/(\*{1,2})([^*]+?)\1/g, (_, stars, words) => {
    marked.push(words.trim());
    return ' ';
  }).trim();
  if (!marked.length) return v;
  // A quoted reply is dialogue. Keep the narrated action beside it, but ignore a short aside before plain narration.
  const narration = outside.replace(/"[^"]*"|“[^”]*”|‘[^’]*’/g, '').trim();
  return /[\p{L}\p{N}]/u.test(narration) ? narration : marked.join(', ');
}

/** No label, brackets, subject ("I am", "Bia is"), clothes, or clause about someone else ("who is watching TV"). */
function doingOnly(text) {
  let s = text.replace(/\*/g, '').replace(DOING_LABEL, '')
    .replace(/\s*\(([^()]*)\)?/g, (m, inner) => (inner.trim() ? ` ${inner.trim()}` : ''));    // "reading (a novel)"
  let prev;
  do { prev = s; s = s.replace(/^((currently|right now|now|just|still|actually)\s+)+/i, '').replace(NAME_SUBJECT, '').replace(SUBJECT, ''); } while (s !== prev);
  return s.replace(CLOTHES_WORN, '')
    .replace(/,?\s+(who|whom|whose|which)\b.*$/i, '')                         // ", who is watching TV"
    .replace(/\s+that\s+(I|you|he|she|they|we|[A-Z][\w'’-]*)\s.*$/, '')     // "the glass that Ari dropped"
    .replace(/[.;,!?\s]+$/, '');
}

// "fell asleep", "drifted off to sleep": the Kin is asleep.
const FELL_ASLEEP = /^(?:(?:I|she|he|they)\s+)?(?:(?:has|have|just|finally|already|now)\s+)*(?:(?:fell|fallen)(?: (?:fast|sound|deeply))? asleep|(?:drifted|dozed|nodded) off(?: to sleep)?)\b/i;
const PRONOUN_VERB = /^(?:I|we|she|he|they)\s+([a-z]+)\b/i;

/** "I sip my tea" -> "sipping my tea", "she sits and reads" -> "sitting and reading". */
function withoutPronoun(s, options) {
  const verb = PRONOUN_VERB.exec(s);
  if (!verb || !(verbBase(verb[1]) || (options.posture && PAST_POSTURE[verb[1].toLowerCase()]))) return s;
  return s.replace(/^\S+\s+/, '').replace(/(\band\s+)([a-z]+)\b/i, (m, and, word) => (verbBase(word) ? and + ingOf(verbBase(word)) : m));
}

/** The shared repairs of a pose or an action, then the verb form ("sits" -> "sitting"). */
function cleanDoing(v, { posture }) {
  const raw = rawText(withoutAsides(v), 400);
  if (raw === null || raw === undefined) return raw;
  const s = doingOnly(raw);
  if (!s || NO_VALUE.test(s) || NO_VALUE_START.test(s) || NO_ACTION.test(s) || UNCHANGED.test(s)) return null;
  const ing = toIng(withoutPronoun(s.replace(FELL_ASLEEP, 'asleep'), { posture }), { posture });
  return /^[A-Z][a-z]*(ing|ed)\b/.test(ing) ? ing[0].toLowerCase() + ing.slice(1) : ing;  // "Reading a book" mid-sentence
}

// An activity after the posture belongs to the action:
// "leaning on the wall, arms crossed, looking at Ari" -> "leaning on the wall, arms crossed".
const POSE_ACTIVITY = /,\s*(([a-z]+ing)\b.*)$/;

/** The activity a Kin wrote inside its pose ("wrapped in the blanket, scrolling on her phone"), or null. */
export function activityInPose(v) {
  const [, activity, verb] = POSE_ACTIVITY.exec(cleanDoing(v, { posture: true }) || '') || [];
  return activity && !POSTURE_WORD.test(verb) ? activity : null;
}

/** The body position ("sitting on the sofa"). Returns string | null | undefined. */
export function cleanPose(v) {
  const s = cleanDoing(v, { posture: true });
  if (!s) return s;
  return clipWords(s.replace(POSE_ACTIVITY, (m, activity, verb) => (POSTURE_WORD.test(verb) ? m : '')), MAX_DOING);
}

// What the Kin says is not what it does (real test: "asking Ari to check whether Marina is in the kitchen").
// A speech clause after the action goes: "ordering pizza and asking Ariel to stop shouting" -> "ordering pizza".
const SPEECH_VERBS = [
  'asking', 'telling', 'saying', 'reminding', 'begging', 'urging', 'warning', 'assuring', 'promising', 'informing', 'instructing',
  'explaining', 'answering', 'replying', 'complaining', 'shouting', 'yelling', 'calling', 'whispering', 'arguing', 'pleading', 'insisting',
];
const SPEECH_CLAUSE = new RegExp(`\\s*(?:,|\\band\\b|\\bwhile\\b)\\s+(?:${SPEECH_VERBS.join('|')})\\b.*$`, 'i');
// An action that is only speech to someone becomes talking with them: "asking Ari to check …" -> "talking with Ari".
const SPEECH_TO = /^(?:asking|telling|reminding|begging|urging|warning|assuring|promising|informing|instructing|ordering|convincing|persuading)\s+((?:\S+\s+){0,2}?\S+?)\s+(?:to|that|whether|if|about|why|how|what|where|when|not)\b/i;
// "telling a story about her day", "ordering coffee to go": a thing, not the person spoken to.
const THING = /\b(?:story|stories|jokes?|questions?|secrets?|truth|lies?|tales?|food|coffee|tea|pizza|drinks?|dinner|lunch|breakfast|dessert|takeout|takeaway|news|time|price|details?)$/i;
const SPOKEN_TO = /^(?:you|him|her|them|us|everyone|everybody|someone|somebody|people|friends|mom|mum|dad)\b/i;
const RELATION = /^(?:a|an|the|my|her|his|their|our|your)\s/i;
const isPerson = (object, verb) => !THING.test(object)
  && (/^\p{Lu}/u.test(object) || SPOKEN_TO.test(object) || (RELATION.test(object) && !/^ordering/i.test(verb)));
const SPEECH_WORD = /^(to|that|whether|if|about|why|how|what|where|when|not|for|me|it|this)$/i;

function withoutSpeech(s) {
  const t = s.replace(SPEECH_CLAUSE, '');
  if (t !== s && t.trim()) return t.trim();
  const m = s.match(SPEECH_TO);
  if (m && !SPEECH_WORD.test(m[1].split(/\s+/)[0]) && isPerson(m[1], s)) return `talking with ${m[1].replace(/(?<=\S)\s+(?:all|everything|more|a (?:bit|little|lot))$/i, '')}`;
  return s;
}

// "I missed you", "Come here!", "Did you eat?" written as an action: the words of the Kin, not what it does.
const SPOKEN_START = /^(?:you(?! and I\b)|let['’]s|don['’]t|please|hey|hi|hello|oh|yes|yeah|okay|ok|sorry|thanks|thank you|(?:love|miss) you)(?=[\s,.!]|$)/i;
const FIRST_PERSON = /^(?:I|we)\s+(?:(?:just|still|currently|now|really)\s+)*([a-z]+)/i;
// "I missed you" and "I want you" are said; "I brew coffee" is done.
const SPOKEN_VERB = /^(?:love|miss|want|need|know|knew|hope|wish|guess|believe|mean|swear|promise|like|hate|thought|said|told|have|had|got|can|could|should|would|will|must|do|did|didn|don|won|never|always|missed|[a-z]{2,}ed)$/i;
const ACTION_WORD = /^(?:am|are|stopped|finished|no|asleep|awake|seated|perched|curled|stretched|in|on|at|[a-z]+ing)$/i;
const isActionWord = (word) => ACTION_WORD.test(word) || Boolean(verbBase(word) || PAST_POSTURE[word.toLowerCase()]);

// "\"Come here\", she whispers": dialogue with its speaker.
const SAYING = '(?:whisper|say|said|murmur|mutter|mumble|shout|yell|repl|answer|ask|tease|purr|breathe)[a-z]*';
const DIALOGUE = new RegExp(`^["“][^"“”]+["”],?\\s+(?:[\\p{L}'’]+\\s+){0,3}${SAYING}\\b|^(?:[\\p{L}'’]+\\s+){0,2}${SAYING}\\b[^"“]*["“]`, 'iu');

export function isSpeech(text) {
  if (text.includes('*')) return false; // roleplay beside dialogue is separated later
  const quoted = /^["“]([^"“”]+)["”][.!?]*$/.exec(text);
  const s = (quoted ? quoted[1] : text).replace(DOING_LABEL, '').trim();
  if ([DIALOGUE, SPOKEN_START, /\s.*\?$/].some((spoken) => spoken.test(s))) return true;
  const first = FIRST_PERSON.exec(s);
  if (first) return SPOKEN_VERB.test(first[1]) && !isActionWord(first[1]);
  const [word] = s.match(/^[\p{L}'’]+/u) || [''];
  return Boolean(quoted) && !/ing$/i.test(word) && (!isActionWord(word) || /\b(?:me|you)\b/i.test(s));
}

// Placeholders, idleness, plans, things already done and feelings: none of these is what the Kin is doing now.
const NOT_AN_ACTION = [NO_VALUE, NO_ACTION, PLAN_OR_PAST, GOING_TO_VERB, FEELING];
const isFeeling = (s) => FEELING_WORD.test(s.replace(/^being\s+/i, ''));

/** What the Kin is doing now ("drinking coffee"). Plans, speech, feelings and things already finished are not an action. */
export function cleanAction(v) {
  const doing = cleanDoing(v, { posture: false });
  if (doing === null || doing === undefined) return doing;
  const s = trimEndPunctuation(withoutSpeech(doing).replace(/\s+(while|as)\s+[a-z]+ing\b.*$/i, '')); // "… while humming a song"
  if (!s || scheduledAction(s) || isFeeling(s) || NOT_AN_ACTION.some((re) => re.test(s))) return null;
  return clipWords(s, MAX_DOING);
}

// ---- hair and makeup: one short phrase each ("long black hair in a ponytail", "red lipstick and eyeliner")
const NO_HAIR = 'No hair described in the recent chat.';
const NO_MAKEUP = 'No makeup described in the recent chat.';
const MAX_LOOK = 100;
// Saying "none" may mean "not mentioned"; only an explicit "no makeup" means a bare face.
const BARE_FACE = /^(no make-?up( at all)?|without (any )?make-?up|make-?up[- ]free|bare[- ]?faced?|a bare face|natural,? no make-?up|((i|she|he)\s*(['’]m|am|is|['’]s)\s+)?not wearing (any )?make-?up( at all| today)?)$/i;
// "washed off", "all makeup removed": the makeup itself is gone. "Lipstick wiped off" names one part, so it does not match.
const MAKEUP_GONE = /^(?:(?:all|her|his|my|their|the)\s+)*(?:make-?up\s+)?(?:(?:is|was|has been)\s+)?(?:(?:all|completely|now|just|freshly)\s+)*(?:removed|gone|(?:washed|wiped|taken|cleaned) off)(?:\s+(?:in|with|by|before|after|at|for|during)\b.*)?$/i;
// Hair written as an object ({"length":"long","color":"black","style":"ponytail"}): its words, in a natural order.
const HAIR_ORDER = ['length', 'color', 'colour', 'texture', 'type', 'style', 'state'];
// A list item that goes on the phrase before it: ["long black hair", "in a ponytail"] -> "long black hair in a ponytail".
const GOES_ON = /^(in|on|up|down|with|tied|pulled|swept|tucked|held|braided|loose|wet|messy|half)\b/i;
const LOOK_LABEL = /^(hair|hairstyle|make-?up)\s*[:\-–—]\s*/i;
// "Bia has long dark hair", "Bia is wearing red lipstick", "Bia's hair is up": the Kin's own name in front.
const NAME_HAS = /^(?:[A-Z][\w'’-]*\s+){1,2}(?:has|has got|is wearing|wears|is in)\s+|^[A-Z][\w'’-]*['’]s\s+(?:hair|make-?up)\s+(?:is|are)\s+/;

/** A text, a list of texts or an object as one text ("*runs fingers through her hair* long" -> "long"). */
function lookText(v, kind) {
  if (isPlainObject(v) || Array.isArray(v)) return lookFromParts(v, kind);
  if (typeof v === 'string') return v.replace(/\*([^*]+)\*/g, (_, content) =>
    /^(?:(?:I|she|he|they)\s+)?(?:runs?|running|brush(?:es|ing)?|touch(?:es|ing)?|adjust(?:s|ing)?|smil(?:es|ing)|laugh(?:s|ing)?|wink(?:s|ing)?|sigh(?:s|ing)?)\b/i.test(content.trim()) ? ' ' : content).trim();
  return undefined;
}

// Only makeup properties may become makeup text. A nested summary or dream stays out.
const MAKEUP_PARTS = new Set('lips eyes face cheeks brows eyebrows eyelashes lashes skin base foundation concealer blush bronzer highlighter powder contour mascara eyeliner eyeshadow lipstick lipgloss gloss liner color colour style finish look makeup'.split(' '));

/** An object or a list of texts as one phrase (hair keeps its words in order). undefined: not texts. */
function lookFromParts(v, kind) {
  if (isPlainObject(v)) {
    const parts = kind === 'hair' ? HAIR_ORDER : Object.keys(v).filter((key) => MAKEUP_PARTS.has(key.toLowerCase()));
    const words = parts.map((key) => v[key]).filter((x) => typeof x === 'string' && x.trim());
    if (!words.length) return kind === 'makeup' ? '' : undefined;
    return kind === 'hair' ? words.join(' ') : joinNatural(words);
  }
  if (v.some((x) => typeof x !== 'string')) return undefined;
  const items = v.map((x) => trimEndPunctuation(cleanString(x, MAX_LOOK))).filter(Boolean).slice(0, 4);
  if (kind !== 'hair') return joinNatural(items);
  if (items.every((x) => !/\s/.test(x))) return items.join(' ');                     // ["long","black","ponytail"]
  return items.reduce((all, x) => (!all ? x : `${all}${GOES_ON.test(x) ? ' ' : ', '}${x}`), '');
}

/** The phrase alone: no label, brackets, subject ("I have", "Bia has") or clause about someone else. */
function lookOnly(text) {
  return trimEndPunctuation(stripWrapping(cleanString(text, 400)).replace(/\*/g, ''))
    .replace(LOOK_LABEL, '')
    .replace(/^(?:hair|make-?up) (?:is|are)\s+/i, '')
    .replace(/\s*\(([^()]*)\)?/g, (m, inner) => (inner.trim() ? ` ${inner.trim()}` : ''))   // "(tied back)"
    .replace(NAME_HAS, '')
    .replace(/^(my|her|his|their) (hair|make-?up) (is|are)\s+/i, '')
    .replace(/^((i|she|he)\s+(have|has|['’]ve got|has got|am wearing|is wearing)|i['’]ve got|(she|he)['’]s got|i['’]m wearing|she['’]s wearing|he['’]s wearing|wearing)\s+/i, '')
    .replace(/,?\s+(who|whom|whose|which)\b.*$/i, '')                         // ", which she keeps adjusting"
    .replace(/\s+that\s+(I|you|he|she|they|we|[A-Z][\w'’-]*)\s.*$/, '')     // "that Ari loves"
    .replace(/[.;,!?\s]+$/, '');
}

/**
 * Hair or makeup: a text, a list of texts or an object, as one short phrase. Returns string | null | undefined (wrong
 * type). A *roleplay* aside, a label, a subject and "not mentioned" or "same as before" are repaired as for a pose.
 */
function lookPhrase(v, kind) {
  if (v === null || v === undefined) return null;
  const text = lookText(v, kind);
  if (text === undefined) return undefined;
  let s = lookOnly(text);
  if (!s || NO_VALUE.test(s) || NO_VALUE_START.test(s) || UNCHANGED.test(s) || /^none (mentioned|specified|described|stated)$/i.test(s)) return null;
  if (/^([A-Z][a-z]*[\s,]*)+$/.test(s) && /\s/.test(s)) s = s.toLowerCase();         // "Long Dark Hair, Loose"
  return clipWords(s, MAX_LOOK);
}

/** Hair: one phrase ("long black hair in a ponytail"). Returns string | null | undefined (wrong type). */
export const cleanHair = (v) => lookPhrase(v, 'hair');

/** Like cleanHair; an explicit bare face ("no makeup", "bare-faced") is 'no makeup'. */
export function cleanMakeup(v) {
  if (typeof v === 'string' && BARE_FACE.test(cleanString(v, 200).replace(/[.!\s]+$/, ''))) return 'no makeup';
  const s = lookPhrase(v, 'makeup');
  if (typeof s !== 'string') return s;
  // A completed removal describes the current result only when all makeup is gone or the remainder is explicit.
  const removal = /^(?:(?:I|she|he|they)\s+)?(?:just\s+)?(?:washed off|wiped off|removed|took off)\s+/i;
  if (removal.test(s)) {
    const rest = s.replace(removal, '');
    const remaining = rest.match(/[.;,]\s*(?:only\s+)?([^.;,]+?)\s+(?:remains?|is left)$/i);
    if (remaining) return remaining[1];
    if (/^(?:all (?:of )?)?(?:(?:my|her|his|their|the) )?make-?up$/i.test(rest)) return 'no makeup';
  }
  return BARE_FACE.test(s) || MAKEUP_GONE.test(s.replace(/^none\s*[,;:-]?\s*/i, '')) ? 'no makeup' : s;
}

/** "Long black hair in a ponytail." */
export const describeHair = (value) => (value ? toSentence(value) : NO_HAIR);
/** "Red lipstick and eyeliner." / "No makeup." */
export const describeMakeup = (value) => (value ? toSentence(value) : NO_MAKEUP);
