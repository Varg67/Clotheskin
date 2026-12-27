// The directive: what a question tells the Kin about itself, because it may arrive in the middle of a scene. Its words are
// the owner's: a change needs a new approval.
import { STILL_SAME } from '../field.js';
import { wallClock } from '../time.js';
import { plainLine } from './ask.js';

const DIRECTIVE = 'DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.';
const MANNER = 'Be factual, concise and consistent with the scene and your routine. English only.';

/** The weekday and the time where the person is, or nothing without a known time zone. */
function timeSentence(now, tz) {
  const shown = wallClock(tz)?.(now);
  return shown ? `It is ${shown.weekday}, ${shown.time}.` : '';
}

/**
 * A question with the directive before it, for closedPrompt. What is not known is left out.
 * @param {{ topic?: string, saved?: string|null, known?: (string|null)[], lines: string[], still?: string,
 *   fields: Record<string, string[]|'text'> }} question
 *   `saved` is what the app knows of the `topic`. With it the Kin is asked whether it is still so: `still` says how to
 *   answer, in the field `same_<topic>`. `known`: whole sentences about what else is known, that ask for no such answer
 * @param {{ name?: string|null, tz: string|null, now: Date }} who the Kin's name and the person's time zone
 */
export function directed({ topic, saved = null, known = [], lines, still = '', fields }, { name, tz, now }) {
  const called = plainLine(String(name ?? ''));
  const who = called ? `You are ${called}. ${MANNER}` : MANNER;
  const hasSaved = saved !== null;
  const savedSentence = hasSaved ? `Your saved ${topic}: ${saved.replace(/[.\s]+$/, '')}.` : '';
  const facts = [timeSentence(now, tz), savedSentence, ...known].filter(Boolean).join(' ');
  return {
    title: DIRECTIVE,
    lines: [who, facts, ...lines, hasSaved ? still : ''].filter(Boolean),
    fields: { ...(hasSaved && { [`same_${topic}`]: STILL_SAME }), ...fields },
  };
}
