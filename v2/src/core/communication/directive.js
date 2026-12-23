// The directive: what a question tells the Kin about itself, because it may arrive in the middle of a scene. Its words are
// the owner's: a change needs a new approval.
import { YES_OR_NO } from '../field.js';
import { plainLine } from './ask.js';

const DIRECTIVE = 'DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.';
const MANNER = 'Be factual, concise and consistent with the scene and your routine. English only.';

/** The weekday and the time where the person is, or nothing without a known time zone. */
function timeSentence(now, tz) {
  if (!tz) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const { weekday, hour, minute } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `It is ${weekday}, ${hour}:${minute}.`;
  } catch {
    return '';
  }
}

/**
 * A question with the directive before it, for closedPrompt. What is not known is left out.
 * @param {{ topic: string, saved: string|null, lines: string[], still: string, fields: Record<string, string[]|'text'> }} question
 *   `saved` is what the app knows of the topic. With it the Kin is asked whether it is still so: `still` says how to
 *   answer, in the field `same_<topic>`
 * @param {{ name?: string|null, tz: string|null, now: Date }} who the Kin's name and the person's time zone
 */
export function directed({ topic, saved, lines, still, fields }, { name, tz, now }) {
  const called = plainLine(String(name ?? ''));
  const who = called ? `You are ${called}. ${MANNER}` : MANNER;
  const time = timeSentence(now, tz);
  if (saved === null) return { title: DIRECTIVE, lines: [who, time, ...lines].filter(Boolean), fields };
  const known = `Your saved ${topic}: ${saved.replace(/[.\s]+$/, '')}.`;
  return { title: DIRECTIVE, lines: [who, `${time} ${known}`, ...lines, still], fields: { [`same_${topic}`]: YES_OR_NO, ...fields } };
}
