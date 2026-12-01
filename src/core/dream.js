// Shared dream vocabulary and presentation. The panel can render a saved dream without loading the answer parser.
import { toSentence } from './text.js';

export const DREAM_TTL_HOURS = 24; // Storage, display and the optional Kindroid memory note use the same lifetime.
export const REMEMBERED = ['all', 'most', 'some', 'little', 'nothing'];
const REMEMBERED_TEXT = {
  all: 'Remembers all of it.',
  most: 'Remembers most of it.',
  some: 'Remembers some of it.',
  little: 'Remembers little of it.',
  nothing: 'Remembers nothing of it.',
};

/** @typedef {{ ok?: true, dream: string|null, remembered: string }} Dream */

/**
 * Returns the text shared by the panel and an explicitly authorized action result.
 * @param {Partial<Dream>} [saved]
 * @returns {string}
 */
export function describeDream({ dream, remembered } = {}) {
  if (!dream) return 'No dream remembered.';
  return `${toSentence(dream)} ${REMEMBERED_TEXT[remembered] || ''}`.trim();
}
