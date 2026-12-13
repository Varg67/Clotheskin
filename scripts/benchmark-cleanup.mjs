// Compare cleanup against a checked-out base with an identical saved status and clock.
// Usage: node scripts/benchmark-cleanup.mjs <baseline-directory> [candidate-directory]
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const baseline = process.argv[2];
if (!baseline) throw new Error('Pass the baseline directory as the first argument.');
async function load(directory) {
  const core = (file) => import(pathToFileURL(resolve(directory, 'src/core', file)).href);
  const state = await core('state.js');
  // Older baselines kept cleanup in the shared state module.
  return state.forgetOld ? state : { ...state, forgetOld: (await core('transitions.js')).forgetOld };
}
const [before, after] = await Promise.all([load(baseline), load(process.argv[3] || '.')]);
const records = 96;
const samples = 25;
const callsPerSample = 240;
const timestamp = '2026-11-20T12:00:00.000Z';
const now = new Date(timestamp);
const entry = {
  name: 'Synthetic Kin',
  lastRunAt: timestamp,
  reading: {
    at: timestamp,
    location: 'In the kitchen.',
    doing: 'Standing, making coffee.',
    outfit: 'Wearing a green sweater and jeans.',
    hair: 'Hair in a bun.',
    seen: { location: timestamp, doing: timestamp, outfit: timestamp, hair: timestamp },
  },
};
const status = before.normalizeStatus({
  diagnosticsVersion: 1,
  kins: Object.fromEntries(Array.from({ length: records }, (_, index) => [`kin-${index}`, entry])),
});
const settings = before.normalizeSettings({ autoState: 'running', kinId: 'kin-0', stoppedAt: null });
const cases = [before, after].map((app) => ({ invoke: () => app.forgetOld(status, settings, now), times: /** @type {number[]} */ ([]) }));
assert.deepEqual(cases[1].invoke(), cases[0].invoke());
assert.equal(cases[0].invoke().changed, false);

function measure(invoke, calls) {
  const start = performance.now();
  let total = 0;
  for (let index = 0; index < calls; index += 1) total += Number(invoke().changed);
  const elapsed = performance.now() - start;
  assert.equal(total, 0);
  return elapsed * 1000 / calls;
}

for (const item of cases) measure(item.invoke, callsPerSample);
for (let sample = 0; sample < samples; sample += 1) {
  // Alternate the pair to reduce sensitivity to load drift and the JIT warmup order.
  for (const index of [sample % 2, 1 - sample % 2]) {
    const { invoke, times } = cases[index];
    times.push(measure(invoke, callsPerSample));
  }
}

function summary(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const round = (value) => Number(value.toFixed(2));
  const at = (fraction) => sorted[Math.ceil(sorted.length * fraction) - 1];
  return { median: round(at(0.5)), p95: round(at(0.95)), samples: times.map(round) };
}

console.log(JSON.stringify({
  node: process.version,
  platform: process.platform,
  records,
  statusBytes: Buffer.byteLength(JSON.stringify(status)),
  samples,
  callsPerSample,
  unit: 'microseconds per cleanup',
  before: summary(cases[0].times),
  after: summary(cases[1].times),
}, null, 2));
