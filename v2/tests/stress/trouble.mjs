// The same trouble for two versions of the app, or for two worlds that differ in one thing: what goes wrong with a call depends on
// the start and the call alone. So a version that makes other calls beside it still meets the same.
import { FILES } from '../../src/core/saved.js';
import { chance } from './part.mjs';
import { DREAMING, topicOf } from './sleep-model.mjs';
import { failure } from './world.mjs';

const STATUSES = [403, 404, 429, 500, 502, 504];
export const FAILURES = [{ offline: true }, { timedOut: true }, ...STATUSES.map((status) => ({ status }))].map(failure);
const NOT_FOUND = 404;
const CHOICES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN];
const ALL_CHOICES = 'settings.json';

export const isOutfit = (question) => question.includes('What are you wearing');
export const isDream = (question) => topicOf(question) === DREAMING;

/** Chance that belongs to one call. */
export function chanceOf(...names) {
  let hash = 2166136261;
  for (const char of names.join('|')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return chance(hash);
}

export const SAME_ALONE = '{"same_outfit":"no"}'; // no answer when that was not asked, as with nothing saved
const WORN = ['a shirt', 'a robe'].map((upper) => ({ upper, lower: 'none', shoes: 'none', accessories: 'none' }));
const OUTFIT_REPLIES = [...WORN.flatMap((worn) => ['yes', 'no'].map((same) => JSON.stringify({ same_outfit: same, ...worn }))),
  SAME_ALONE, '{"same_outfit":"unknown","upper":"unknown"}', 'Clothes.', ''];
const outfitAnswer = (own, share) => (own.is(share) ? { fails: own.pick(FAILURES) }
  : { ms: own.below(40000), text: own.pick(OUTFIT_REPLIES), kill: own.is(0.02) ? own.pick(['before', 'after']) : undefined });

/**
 * What goes wrong in the starts of a world, the same for both versions. `n` is the number of the start. `hasPlace`: whether both have
 * place.json.
 */
export function openTrouble(seed, share, hasPlace = false) {
  const trouble = {
    n: 0,
    outfitAnswered: null, // what became of the last question about the outfit
    failed: null, // the failure of the clock's own question or of the list of Kins, when that was the last call
    isNotFound: false, // Kindroid answered 404, for the list of Kins or for a question
  };
  const pickFailure = (own) => {
    const fails = own.pick(FAILURES);
    if (fails.status === NOT_FOUND) trouble.isNotFound = true;
    return fails;
  };
  const callOf = (call, path, nth) => {
    if (path === FILES.PLACE && !hasPlace) return {}; // not in every version
    if (path === FILES.OUTFIT && call === 'write') return {}; // this version saves it more often, for its note
    const own = chanceOf(seed, trouble.n, call, CHOICES.includes(path) ? ALL_CHOICES : path, nth); // the three fail as the one did
    if (own.is(share)) return { fails: call === 'kins' ? pickFailure(own) : own.pick(FAILURES), lands: own.is(0.4) };
    return own.is(0.005) ? { kill: own.pick(['before', 'after']) } : {};
  };
  const answerOf = (nth) => {
    const own = chanceOf(seed, trouble.n, 'ask', nth);
    if (own.is(share)) return { fails: pickFailure(own), ms: own.below(10000) };
    return { ms: own.is(0.03) ? 90000 : own.below(60000), text: `reply ${trouble.n}`, kill: own.is(0.01) ? 'after' : undefined };
  };
  return Object.assign(trouble, {
    plan(call, path, nth) {
      const one = callOf(call, path, nth);
      trouble.failed = (call === 'kins' && one.fails) || null;
      return one;
    },
    onAsk(nth, question) {
      const about = isOutfit(question) || isDream(question); // the dream goes out in its place
      const answer = about ? outfitAnswer(chanceOf(seed, trouble.n, 'outfit'), share) : answerOf(nth);
      if (about) trouble.outfitAnswered = answer;
      trouble.failed = (!about && answer.fails) || null;
      return answer;
    },
  });
}
