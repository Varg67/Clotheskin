// What a picture of the look shows (kin picture's scene) and who may be in it. The run's alone: the screen only needs
// the picture's record (picture.js).
import { NOT_DESCRIBED } from './constants.js';
import { capitalizeFirst, cleanString, isPlainFact, joinNatural, oneLine } from './text.js';
import { ME, PICTURE_MAX_WITH } from './picture.js';

/** "A sentence is enough; long input is condensed": the scene is kept short on purpose. */
const SCENE_MAX = 600;
/** The aspect of the picture: a look is a standing figure, so portrait. */
export const PICTURE_ASPECT = 'portrait';

/**
 * Who goes in the picture with the Kin: `asked` is what the screen sent (["me", "<kin id>"]), `attached` the program's
 * Kins. Only the person and other attached Kins, each once, at most PICTURE_MAX_WITH; anything else is left out.
 * @param {unknown} asked
 * @param {{ id: string, name: string }[]} attached
 * @param {string} kinId the Kin of the picture
 * @returns {{ id: string, name: string|null }[]} `id` as kin picture --with takes it; `name` null for the person
 */
export function pictureCompanions(asked, attached, kinId) {
  if (!Array.isArray(asked)) return [];
  const out = [];
  for (const id of asked) {
    if (out.length >= PICTURE_MAX_WITH || typeof id !== 'string' || id === kinId || out.some((c) => c.id === id)) continue;
    if (id === ME) { out.push({ id: ME, name: null }); continue; }
    const kin = attached.find((k) => k.id === id);
    if (kin) out.push({ id: kin.id, name: cleanString(kin.name, 60) || 'another Kin' });
  }
  return out;
}

/** "At a café by the river." -> "at a café by the river"; a sentence that says nothing (or is not prose) -> null. */
function phrase(sentence, field) {
  if (typeof sentence !== 'string' || !sentence.trim() || sentence === NOT_DESCRIBED[field] || !isPlainFact(sentence)) return null;
  const s = cleanString(sentence, 300).replace(/[.!?…\s]+$/, '');
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

/**
 * The scene for kin picture, from the card's sentences: the place, the pose and action, the outfit. Not the hair or
 * the makeup: the guide asks not to describe the Kin's face, hair, body or style (the app adds them, and words can
 * fight them). Each person is called by name, which the guide turns into their place in the picture (left to right:
 * the Kin, then each companion). The person's name is `myName` (optional, from the screen); without it, "the person".
 * Null when there is no outfit to show.
 * @param {{ name: string|null, reading: { location?: string, doing?: string, outfit?: string }|null,
 *   companions?: { id: string, name: string|null }[], myName?: string|null }} scene
 */
export function pictureScene({ name, reading, companions = [], myName = null }) {
  const outfit = reading && phrase(reading.outfit, 'outfit');
  if (!outfit) return null;
  const kin = cleanString(name, 60).replace(/^[-\s]+/, '') || 'The Kin'; // never read as an option of kin picture
  const place = phrase(reading.location, 'location');
  const rest = [phrase(reading.doing, 'doing'), outfit].filter(Boolean);
  const main = `${kin}${place ? ` ${place}` : ''}, ${rest.join(', ')}.`;
  const person = cleanString(myName, 40) || 'the person';
  const others = companions.map((c) => (c.id === ME ? person : c.name || 'another Kin'));
  const along = others.length ? ` ${capitalizeFirst(joinNatural(others))} ${others.length > 1 ? 'are' : 'is'} with ${kin}.` : '';
  return oneLine(`${main}${along}`, SCENE_MAX);
}
