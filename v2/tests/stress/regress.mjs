// The same days in this version and in an older one: every send, its time, the record and the end of every start must be
// the same. A difference is right only when the clock was changed on purpose.
//   node v2/tests/stress/regress.mjs --against <git revision>
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { EVERY, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { createWorld, failure, loadApp } from './world.mjs';

const part = openPart({ worlds: 250, against: '' });
if (!part.against) throw new Error('say which version to compare with: --against <git revision>');

/** The app as it was at a git revision, in a folder of its own. */
function checkOut(revision) {
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-stress-'));
  const archive = execFileSync('git', ['archive', revision, 'v2'], { cwd: join(APP, '..'), maxBuffer: 1e8 });
  execFileSync('tar', ['-x', '-C', folder], { input: archive });
  return folder;
}

const FIRST = Date.parse('2026-06-01T00:00:00Z');
const QUARTERS = 3 * 96;
const FAILURES = [{ offline: true }, { timedOut: true }, ...[403, 429, 500, 502, 504].map((status) => ({ status }))].map(failure);
const PRESSES = [(model, random, t) => model.play(t), (model, random, t) => model.play(t), (model) => model.pause(),
  (model) => model.stop(),
  (model, random, t) => model.slide(random.pick(EVERY), t), (model, random, t) => model.choose(random.pick(['k1', 'k2']), t)];

/** Chance that belongs to one call, so that a version that makes other calls beside it still meets the same trouble. */
function chanceOf(...names) {
  let hash = 2166136261;
  for (const char of names.join('|')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return chance(hash);
}

/** Three days of one version, as a line for every start. */
async function live(app, seed) {
  const random = chance(seed);
  const from = FIRST + random.below(100 * 96) * QUARTER;
  const share = random.next() * 0.25;
  const world = createWorld(app, { t: from });
  const model = new Model();
  model.play(from);
  let n = 0;
  world.plan = (call, path, nth) => {
    if (path === FILES.PLACE) return {}; // not in every version
    const own = chanceOf(seed, n, call, path, nth);
    if (own.is(share)) return { fails: own.pick(FAILURES), lands: own.is(0.4) };
    return own.is(0.005) ? { kill: own.pick(['before', 'after']) } : {};
  };
  world.onAsk = (nth) => {
    const own = chanceOf(seed, n, 'ask', nth);
    if (own.is(share)) return { fails: own.pick(FAILURES), ms: own.below(10000) };
    return { ms: own.is(0.03) ? 90000 : own.below(60000), text: `reply ${n}`, kill: own.is(0.01) ? 'after' : undefined };
  };
  const lines = [];
  for (n = 0; n < QUARTERS; n += 1) {
    const slot = from + (n + 1) * QUARTER;
    if (random.is(0.12)) random.pick(PRESSES)(model, random, slot - 1 - random.below(QUARTER - START_DELAY_MS));
    world.save(model.file());
    if (random.is(0.02)) world.files.set(FILES.STATE, '{');
    world.t = quarterOf(slot) + random.below(START_DELAY_MS + 1);
    if (random.is(0.03)) continue;
    const before = world.asks.length;
    const end = await world.start();
    const sent = world.asks.slice(before).map(({ kinId, at, timeoutMs }) => [kinId, iso(at), timeoutMs]);
    const state = world.files.get(FILES.STATE)?.replace(/"version":"[^"]*",/, '') ?? null;
    lines.push(JSON.stringify([iso(slot), end, sent, state]));
  }
  return { lines, asks: world.asks.length };
}

const folder = checkOut(part.against);
try {
  const [now, then] = [await loadApp(part.app), await loadApp(join(folder, 'v2'))];
  const totals = { starts: 0, questions: 0 };
  for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
    const [a, b] = [await live(now, seed), await live(then, seed)];
    const i = a.lines.findIndex((line, n) => line !== b.lines[n]);
    if (i >= 0) part.note(seed, `the first difference\n    now  ${a.lines[i].slice(0, 400)}\n    then ${b.lines[i].slice(0, 400)}`);
    totals.starts += a.lines.length;
    totals.questions += a.asks;
  }
  part.finish({ worlds: part.worlds, ...totals });
} finally {
  rmSync(folder, { recursive: true, force: true });
}
