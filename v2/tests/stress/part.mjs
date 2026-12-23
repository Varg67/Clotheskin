// What every part of the battery shares: its options, chance that can be repeated, and how it reports.
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** The folder of the app that is tested, unless `--app` names another one. */
export const APP = fileURLToPath(new URL('../../', import.meta.url));

const SHOWN = 8; // failures in full; the rest is only counted
const LINE = 900;

/** Chance from a seed (mulberry32): the same seed gives the same days. */
export function chance(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n) => Math.floor(next() * n);
  return { next, below, pick: (list) => list[below(list.length)], is: (share) => next() < share };
}

export const iso = (ms) => new Date(ms).toISOString();

/**
 * Opens a part: its options from the command line, over the ones given here, and its report.
 * `note(seed, what)` tells of a failure, `finish(numbers)` prints the result and sets the exit code.
 */
export function openPart(defaults = {}) {
  const all = { app: APP, seed: 1, ...defaults };
  const options = Object.fromEntries(Object.entries(all).map(([name, value]) => [name, { type: typeof value === 'boolean' ? 'boolean' : 'string' }]));
  const { values } = parseArgs({ options });
  for (const [name, value] of Object.entries(values)) all[name] = typeof all[name] === 'number' ? Number(value) : value;
  const script = basename(process.argv[1]);
  const again = Object.entries(values).filter(([name]) => !['seed', 'worlds'].includes(name)).map(([name, value]) => (value === true ? ` --${name}` : ` --${name} ${value}`)).join('');
  let wrong = 0;
  return {
    ...all,
    note(seed, what) {
      wrong += 1;
      if (wrong > SHOWN) return;
      const repeat = 'worlds' in all ? ` --worlds 1${again}` : again;
      console.log(`  WRONG ${what}`.slice(0, LINE));
      console.log(`        again: node v2/tests/stress/${script} --seed ${seed}${repeat}`);
    },
    finish(numbers) {
      console.log(`  ${script} seed ${all.seed}: ${Object.entries(numbers).map(([name, value]) => `${value} ${name}`).join(', ')}, ${wrong} wrong`);
      process.exitCode = wrong ? 1 : 0;
    },
  };
}
