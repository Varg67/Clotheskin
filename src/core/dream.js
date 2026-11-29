// The dream as the run keeps it and the screen shows it, and the fingerprint the night keeps of a sentence. Shared by
// the run and the screen; reading the Kin's answers is sleep.js's, the run's alone.
import { toSentence } from './text.js';

export const DREAM_TTL_HOURS = 24; // the Kin is told its dream for a day (kin tell --ttl), and the screen shows it as long
export const REMEMBERED = ['all', 'most', 'some', 'little', 'nothing'];
const REMEMBERED_TEXT = { all: 'Remembers all of it.', most: 'Remembers most of it.', some: 'Remembers some of it.', little: 'Remembers little of it.', nothing: 'Remembers nothing of it.' };

/** @typedef {{ ok?: true, dream: string|null, remembered: string }} Dream */

/**
 * A short fingerprint of a sentence (FNV-1a, hex). The sleep cycle remembers which "asleep" sentence it already asked
 * about without writing the sentence itself (nothing about the scene is stored).
 */
export function sentenceMark(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text ?? '')) { h ^= ch.codePointAt(0) ?? 0; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/**
 * The dream as shown on the card: "Flying over the sea with my sister. Remembers most of it."
 * @param {Partial<Dream>} [d]
 */
export function describeDream({ dream, remembered } = {}) {
  if (!dream) return 'No dream remembered.';
  return `${toSentence(dream)} ${REMEMBERED_TEXT[remembered] || ''}`.trim();
}
