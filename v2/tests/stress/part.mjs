// What every part of the battery shares: its options, chance that can be repeated, and how it reports.
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** The folder of the app that is tested, unless `--app` names another one. */
export const APP = fileURLToPath(new URL('../../', import.meta.url));

const SHOWN = 8; // failures in full, unless a part says otherwise; the rest is only counted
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

const SEED_MAX = 2 ** 32 - 1;

/** The value of an option as it was typed, or an error that says why the part cannot use it. */
function valueOf(name, given, usual) {
  const refuse = (wanted) => { throw new Error(`--${name} ${given}: it must be ${wanted}`); };
  if (Array.isArray(usual)) return usual.includes(given) ? given : refuse(`one of ${usual.join(', ')}`);
  if (typeof usual !== 'number') return given;
  const least = name === 'seed' ? 0 : 1;
  const isUsable = /^\d+$/.test(given) && Number(given) >= least && Number(given) <= SEED_MAX;
  if (!isUsable) refuse(`a whole number from ${least} to ${SEED_MAX}`);
  return Number(given);
}

/**
 * Opens a part: its options from the command line, over the usual ones given here, and its report. A list holds the
 * choices, the usual one first, and an empty text must be given. An option that is not here is refused.
 * `note(seed, what)` tells of a failure. `finish(checked, more)` prints the result and sets the exit code: a number in
 * `checked` that is 0 means that the part checked nothing, and that is a failure too.
 */
export function openPart(usual, { shown = SHOWN } = {}) {
  const type = (value) => (typeof value === 'boolean' ? 'boolean' : 'string');
  const options = Object.fromEntries(Object.entries(usual).map(([name, value]) => [name, { type: type(value) }]));
  const { values } = parseArgs({ options });
  const all = Object.fromEntries(Object.entries(usual).map(([name, value]) => (
    [name, name in values ? valueOf(name, values[name], value) : [value].flat()[0]])));
  for (const [name, value] of Object.entries(all)) if (value === '') throw new Error(`--${name} is missing`);

  const script = basename(process.argv[1]);
  const again = Object.entries(values).filter(([name]) => !['seed', 'worlds'].includes(name)).map(([name, value]) => (value === true ? ` --${name}` : ` --${name} ${/\s/.test(value) ? `'${value}'` : value}`)).join('');
  let wrong = 0;
  return {
    ...all,
    note(seed, what) {
      wrong += 1;
      if (wrong > shown) return;
      const repeat = ('seed' in all ? ` --seed ${seed}` : '') + ('worlds' in all ? ' --worlds 1' : '') + again;
      console.log(`  WRONG ${what}`.slice(0, LINE));
      console.log(`        again: node v2/tests/stress/${script}${repeat}`);
    },
    finish(checked, more = {}) {
      const idle = Object.keys(checked).filter((name) => !(checked[name] > 0));
      if (idle.length) console.log(`  WRONG it checked nothing: no ${idle.join(', no ')}`);
      const numbers = Object.entries({ ...checked, ...more }).map(([name, value]) => `${value} ${name}`);
      console.log(`  ${script}${'seed' in all ? ` seed ${all.seed}` : ''}: ${numbers.join(', ')}, ${wrong + idle.length} wrong`);
      process.exitCode = wrong + idle.length ? 1 : 0;
    },
  };
}
