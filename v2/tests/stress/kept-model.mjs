// What place.json and outfit.json hold, and what a question says of it, written a second time from docs/modules/place.md and outfit.md.
// What an answer changes in them is in answers.mjs. It imports nothing of the app, not even a name of a file.
import { ONE_PIECE } from './answers.mjs';

const TIME = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;
const isText = (value) => typeof value === 'string' && value !== '';
const isTime = (value) => isText(value) && TIME.test(value) && !Number.isNaN(Date.parse(value));
const orNull = (isOne) => (value) => value === null || isOne(value);
const isStatus = (value) => ['confirmed', 'unconfirmed', 'changed'].includes(value);

/** Each file: its name, that of its copy, and the fields of what it holds of a Kin under `key`. */
export const KEPT = {
  place: {
    path: 'place.json', copy: 'place.damaged.json', key: 'places',
    fields: {
      place: orNull(isText), since: orNull(isTime), checkedAt: orNull(isTime), status: isStatus,
      action: orNull(isText), actionAt: orNull(isTime),
    },
  },
  outfit: {
    path: 'outfit.json', copy: 'outfit.damaged.json', key: 'outfits',
    fields: {
      ...Object.fromEntries(['upper', 'lower', 'shoes', 'accessories'].map((part) => [part, orNull(isText)])), since: isTime, checkedAt: isTime, status: isStatus,
    },
  },
};
/** How the last question about the outfit went. */
export const [READ, UNREADABLE, FAILED] = ['read', 'unreadable', 'failed'];

/** What a file holds, as { byKin, lastQuestion }: nothing of anybody without a file, and null when it is damaged. */
export function keptIn(text, topic) {
  if (text === null) return { byKin: {}, lastQuestion: {} };
  const { key, fields } = KEPT[topic];
  try {
    const { v, [key]: byKin = {}, lastQuestion = {} } = JSON.parse(text);
    const isWhole = (record) => Object.entries(fields).every(([name, isRight]) => isRight(record[name]));
    const isOne = Object.values(lastQuestion).every((last) => [READ, UNREADABLE, FAILED].includes(last));
    return v === 1 && isOne && Object.values(byKin).every(isWhole) ? { byKin, lastQuestion } : null;
  } catch { return null; }
}

/** A saved text as it stands in a question: on one line, and without the signs that would break the JSON in it. */
export const inQuestion = (text) => text.replace(/"/g, "'").replace(/[<>[\]{}\s\p{Cc}]+/gu, ' ').replace(/[ .]+$/, '').trim();
/** What the end of a saved text with odd signs leaves before the full stop is nobody's rule. */
export const tidied = (question) => question.replace(/ +\./g, '.');

const saysNone = (part) => /^\s*none\s*\.?\s*$/i.test(part);
/** An outfit in words: its parts, without those that say none, one piece or nothing. */
const inWords = ({ upper, lower, shoes, accessories }) => (
  [upper, lower, shoes, accessories].filter((part) => part !== null && !saysNone(part) && part !== ONE_PIECE).join(', ') || 'none');

/** What a question asks about, of what is saved of a Kin: null for nothing, also after a change that was not described. */
export function askedAbout(saved, topic) {
  const text = topic === 'place' ? saved?.place : saved && inWords(saved);
  return text && saved.status !== 'changed' ? inQuestion(text) : null;
}
