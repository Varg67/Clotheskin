// Taking notes back: once a choice is off, or the app was stopped, the Kin does not keep what the app told it.
// Each test is one way this could go wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProgram } from '../run/program.js';
import { createKin } from '../run/kin.js';
import { ACTION, normalizeEntry, readStatus } from '../src/core/state.js';
import { mergeConcurrent } from '../src/core/transitions.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const ON = { autoState: 'running', kinId: 'k1', intervalS: 14400, tellLook: true, tellDream: true };
const LOOK = { location: 'in the kitchen', action: 'cooking', topwear: ['a purple shirt'], hair: 'a long braid', makeup: 'red lipstick' };
const KEYS = ['look-outfit', 'look-hair', 'look-makeup'];
const ALL = [...KEYS, 'dream'].map((key) => `k1 ${key}`);
const IDLE = ['get settings.json', 'get status.json'];
const TWO = [{ id: 'k1', name: 'Isa' }, { id: 'k2', name: 'Bia' }];

const tick = (k, opts = {}) => runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0, ...opts });
const press = (k, op = 'read', id = 'k1') => runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: id, op } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const calls = (k) => k.calls.map((c) => (typeof c[1] === 'string' ? c.slice(0, 2).join(' ') : c[0]));
const stop = (k) => k.settings({ autoState: 'stopped', stoppedAt: k.clock().toISOString() });
const fail = (message) => () => { throw new Error(message); };

/** A Kin that was told its look, and its dream too with `dream`. */
async function told({ dream = true, ...options } = {}) {
  const k = fakeKindroid({ settings: ON, ...options });
  k.answers.reading.push(JSON.stringify(LOOK));
  k.answers.dream.push('{"dream":"A silver whale","remembered":"most"}');
  await press(k);
  k.advance(1);
  if (dream) {
    const status = k.status();
    status.kins.k1.sleep = { until: k.clock().toISOString(), wakeAt: k.clock().toISOString() };
    k.files.set('status.json', JSON.stringify(status));
    await press(k, 'wake');
    k.advance(1);
  }
  assert.equal(k.tells().length, dream ? 4 : 3);
  k.calls.length = 0;
  return k;
}

test('both choices off: every living note is taken back once, and then a start costs what an idle start costs', async () => {
  const k = await told();
  k.settings({ tellLook: false, tellDream: false });
  assert.equal((await tick(k)).ok, true);
  assert.deepEqual(k.takenBack(), ALL);
  assert.equal(k.puts(), 1);
  assert.deepEqual([k.entry().told, k.entry().notes], [{}, undefined]);
  assert.equal(k.entry().dream.dream, 'A silver whale', 'the card keeps its dream');
  k.calls.length = 0;
  await tick(k);
  assert.deepEqual(calls(k), IDLE);
});

test('each choice takes back only its own notes', async () => {
  const look = await told();
  look.settings({ tellLook: false });
  await tick(look);
  assert.deepEqual(look.takenBack(), ALL.slice(0, 3));
  assert.deepEqual(Object.keys(look.entry().notes), ['dream']);
  const dream = await told();
  dream.settings({ tellDream: false });
  await tick(dream);
  assert.deepEqual(dream.takenBack(), ['k1 dream']);
  assert.deepEqual(Object.keys(dream.entry().told), ['outfit', 'hair', 'makeup']);
});

test('with both choices on nothing is taken back, also while paused', async () => {
  for (const autoState of ['running', 'paused']) {
    const k = await told();
    k.settings({ autoState });
    await tick(k);
    assert.deepEqual(calls(k), IDLE, autoState);
  }
});

test('Stop takes the notes back in the start that erases the record, with one save', async () => {
  const k = await told();
  stop(k);
  k.advance(10);
  await tick(k);
  assert.deepEqual(k.takenBack(), ALL);
  assert.deepEqual([k.puts(), k.entry().told, k.entry().dream, k.entry().notes], [1, {}, null, undefined]);
});

test('Stop while Kindroid refuses: the record of what was told is erased, and the notes are still taken back later', async () => {
  const k = await told();
  stop(k);
  k.advance(10);
  k.onTakeBack = fail('kin: 500 PRIVATE purple shirt');
  const lines = [];
  assert.equal((await tick(k, { log: (line) => lines.push(line) })).ok, true);
  assert.deepEqual([k.entry().told, k.entry().dream, Object.keys(k.entry().notes).length], [{}, null, 4]);
  assert.doesNotMatch(lines.join('\n'), /PRIVATE|purple|k1/);
  k.onTakeBack = () => {};
  k.calls.length = 0;
  k.advance(15);
  await tick(k);
  assert.deepEqual(k.takenBack().sort(), [...ALL].sort());
});

test('a look asked for with Update status after Stop stays: the person wants it', async () => {
  const k = fakeKindroid({ settings: { ...ON, autoState: 'stopped', stoppedAt: '2026-11-20T00:00:00Z' } });
  k.answers.reading.push(JSON.stringify(LOOK));
  await press(k);
  k.advance(15);
  await tick(k);
  assert.deepEqual([k.tells().length, k.takenBack()], [3, []]);
});

test('a note told by a run that was going on when Stop was pressed is taken back too', async () => {
  const k = fakeKindroid({ settings: ON });
  k.answers.reading.push(() => { k.advance(1); stop(k); return JSON.stringify(LOOK); });
  await tick(k);
  assert.equal(k.tells().length, 3);
  k.advance(10);
  await tick(k);
  assert.deepEqual(k.takenBack(), ALL.slice(0, 3));
});

test('a Kin that is no longer selected loses its notes too, and one that refuses (detached) does not hold up the other', async () => {
  const k = await told({ dream: false, kins: TWO });
  await press(k, 'read', 'k2');
  k.kins.splice(0, 1);
  k.settings({ kinId: null, tellLook: false });
  k.calls.length = 0;
  k.onTakeBack = ({ kin }) => { if (kin === 'k1') throw new Error('kin: 403 not attached'); };
  await tick(k);
  assert.deepEqual(k.takenBack(), ['k1 look-outfit', 'k1 look-hair', ...KEYS.map((key) => `k2 ${key}`)]);
  assert.deepEqual([Object.keys(k.entry('k1').notes).length, k.entry('k2').notes], [3, undefined]);
  k.calls.length = 0;
  k.advance(12 * 60 + 3);
  await tick(k);
  assert.deepEqual(calls(k), IDLE, 'an ended note is not tried for ever');
});

test('Update status with sharing off takes the notes back before the reading, and tells nothing', async () => {
  const k = await told();
  k.settings({ tellLook: false, tellDream: false });
  const result = await press(k);
  assert.deepEqual(result, { ok: true, message: 'Status updated.' });
  assert.deepEqual(k.takenBack(), ALL);
  assert.ok(calls(k).lastIndexOf('take back') < calls(k).indexOf('ask reading'));
  assert.equal(k.tells().length, 0);
  assert.deepEqual([k.entry().told, k.entry().notes], [{}, undefined], 'the reading does not bring the record back');
});

test('off and on again before a start changes nothing; after a start the look is told again', async () => {
  const k = await told({ dream: false });
  k.settings({ tellLook: false });
  k.settings({ tellLook: true });
  await press(k);
  assert.deepEqual([k.takenBack(), k.tells()], [[], []]);
  k.settings({ tellLook: false });
  await tick(k);
  k.settings({ tellLook: true });
  k.advance(1);
  await press(k);
  assert.deepEqual(k.tells().map(([, , o]) => o.key), KEYS);
});

test('the choice is reread before each call: turned on again halfway, the rest stays', async () => {
  const k = await told({ dream: false });
  k.settings({ tellLook: false });
  k.onTakeBack = () => k.settings({ tellLook: true });
  await tick(k);
  assert.deepEqual(k.takenBack(), ['k1 look-outfit']);
  assert.deepEqual(Object.keys(k.entry().notes), ['look-hair', 'look-makeup']);
});

test('settings that cannot be read take nothing back and change nothing', async () => {
  for (const raw of ['{', '[]', '{"v":2,"tellLook":false}', null]) {
    const k = await told();
    if (raw === null) k.unreadable = 'settings.json';
    else k.files.set('settings.json', raw);
    assert.equal((await tick(k)).ok, false);
    assert.deepEqual([k.takenBack(), k.puts()], [[], 0]);
  }
  const k = await told();
  k.settings({ tellLook: false, tellDream: false });
  k.onTakeBack = () => k.files.set('settings.json', '{');
  await tick(k);
  assert.deepEqual([k.takenBack().length, Object.keys(k.entry().notes).length], [1, 3], 'unreadable halfway');
});

test('a throttled call ends the round, keeps what worked and lets the reading go on', async () => {
  const k = await told();
  k.settings({ tellLook: false, tellDream: false });
  k.onTakeBack = ({ key }) => { if (key !== 'look-outfit') throw new Error('kin: 429 busy'); };
  k.advance(300);
  assert.deepEqual(await tick(k), { ok: true, message: 'Status updated.' });
  assert.deepEqual(k.takenBack(), ALL.slice(0, 2));
  assert.deepEqual(k.asks(), ['reading']);
  assert.deepEqual(Object.keys(k.entry().notes), ['look-hair', 'look-makeup', 'dream']);
  k.onTakeBack = () => {};
  k.calls.length = 0;
  await tick(k);
  assert.deepEqual(k.takenBack().sort(), ALL.slice(1).sort());
});

test('time: a call never gets more than 15 seconds, and a short run keeps its time for the reading', async () => {
  const k = await told();
  k.settings({ tellLook: false, tellDream: false });
  k.advance(300);
  await tick(k, { budgetMs: 25500 });
  assert.deepEqual([k.takenBack(), k.asks()], [[], ['reading']]);
  k.calls.length = 0;
  await tick(k);
  const limits = k.calls.filter(([verb]) => verb === 'take back').map(([, { timeoutMs }]) => timeoutMs);
  assert.equal(limits.length, 4);
  assert.ok(limits.every((ms) => ms > 0 && ms <= 15000), String(limits));
});

test('the record cannot be saved: the reading still runs, and the notes are taken back again', async () => {
  const k = await told({ dream: false });
  k.settings({ tellLook: false });
  k.advance(300);
  const { put } = k.kin;
  k.kin.put = async () => { k.kin.put = put; throw new Error('500'); };
  assert.deepEqual(await tick(k), { ok: true, message: 'Status updated.' });
  assert.equal(Object.keys(k.entry().notes).length, 3);
  k.calls.length = 0;
  await tick(k);
  assert.deepEqual(k.takenBack().sort(), ALL.slice(0, 3).sort());
});

test('a refused note was never told; one that timed out may have arrived and is taken back', async () => {
  for (const [message, expected] of [['kin: 403 refused', []], ['timeout', ['k1 look-outfit']]]) {
    const k = fakeKindroid({ settings: { ...ON, tellDream: false } });
    k.answers.reading.push(JSON.stringify(LOOK));
    k.kin.tell = fail(message);
    await press(k);
    assert.deepEqual(k.entry().told, {});
    k.settings({ tellLook: false });
    await tick(k);
    assert.deepEqual(k.takenBack(), expected);
  }
});

for (const [broken, starts] of [[['look-outfit'], 1], [['look-outfit', 'look-hair'], 2], [['look-hair', 'look-makeup'], 3]]) {
  test(`${broken.join(' and ')} always fail: the other notes are gone after ${starts} start(s)`, async () => {
    const k = await told();
    k.settings({ tellLook: false, tellDream: false });
    k.onTakeBack = ({ key }) => { if (broken.includes(key)) throw new Error('kin: 500'); };
    for (let i = 0; i < starts; i += 1) { await tick(k); k.advance(15); }
    assert.deepEqual(Object.keys(k.entry().notes), broken);
  });
}

test('a note that always times out does not keep the others, or another Kin, from their turn', async () => {
  const k = await told({ kins: [{ id: 'k1', name: 'Isa' }, { id: 'k2', name: 'Bia' }] });
  await press(k, 'read', 'k2');
  k.settings({ tellLook: false, tellDream: false });
  k.onTakeBack = ({ kin, key }) => { if (kin === 'k1' && key === 'look-outfit') throw new Error('timeout'); };
  for (let i = 0; i < 8; i += 1) { await tick(k); k.advance(15); }
  assert.deepEqual([Object.keys(k.entry('k1').notes), k.entry('k2').notes], [['look-outfit'], undefined]);
});

test('a tell answered with 502 may have arrived: it is taken back, and the look is told again when it would have been', async () => {
  const times = [];
  for (const message of ['kin: 403 refused', 'kin: 502 bad gateway']) {
    const k = fakeKindroid({ settings: { ...ON, intervalS: 900 } });
    k.answers.reading.push(JSON.stringify(LOOK));
    const { tell } = k.kin;
    const tried = [];
    k.kin.tell = async (_fact, { key }) => { tried.push([key, k.clock().toISOString()]); if (tried.length < 3) throw new Error(message); };
    for (let i = 0; i < 12; i += 1) { await tick(k); k.advance(15); }
    times.push(tried);
    k.kin.tell = tell;
  }
  assert.ok(times[0].length > 3);
  assert.deepEqual(times[1], times[0]);

  const k = fakeKindroid({ settings: ON });
  k.answers.reading.push(JSON.stringify(LOOK));
  k.kin.tell = fail('kin: 502 bad gateway');
  await press(k);
  assert.deepEqual([k.entry().told, Object.keys(k.entry().notes)], [{}, ['look-outfit']]);
  k.settings({ tellLook: false });
  await tick(k);
  assert.deepEqual(k.takenBack(), ['k1 look-outfit']);
});

test('the kin command: exit 75 is a call that may have been carried out, except for a 429', async () => {
  const bin = join(mkdtempSync(join(tmpdir(), 'clotheskin-75-')), 'kin.mjs');
  for (const [stderr, code, expected] of [['kin: 502 bad gateway', 75, true], ['kin: could not reach the platform (ECONNRESET)', 75, true],
    ['kin: 429 slow down', 75, false], ['kin: 403 refused', 1, false]]) {
    writeFileSync(bin, `console.error(${JSON.stringify(stderr)}); process.exitCode = ${code};`);
    await assert.rejects(createKin({ bin }).tell('x', { kin: 'k1' }), (err) => 'unanswered' in err && err.unanswered === expected, stderr);
  }
});

test('an older status file: a look it recorded is taken back, a dream it cannot prove was told is not', async () => {
  const at = '2026-11-21T00:30:00.000Z';
  const old = (when) => JSON.stringify({ v: 1, diagnosticsVersion: 1, runVersion: '0.6.6', kins: { k1: {
    lastRunAt: at, told: { outfit: { mark: 'abcd1234', at: when } }, dream: { dream: 'A silver whale', remembered: 'most', at } } } });
  for (const settings of [{ tellLook: false, tellDream: false }, { autoState: 'stopped', stoppedAt: '2026-11-21T00:50:00.000Z' }]) {
    const k = fakeKindroid({ settings: { ...ON, ...settings } });
    k.files.set('status.json', old(at));
    await tick(k);
    assert.deepEqual(k.takenBack(), ['k1 look-outfit']);
    assert.equal(k.status().v, 1);
  }
  const k = fakeKindroid({ settings: { ...ON, tellLook: false } });
  k.files.set('status.json', old('2026-11-20T12:00:00.000Z'));
  await tick(k);
  assert.deepEqual(k.takenBack(), [], 'ended by itself');
  assert.deepEqual(normalizeEntry({ notes: { dream: 'soon', 'look-hat': at, 'look-hair': 7 } }).notes, undefined);
  assert.equal(readStatus('{"kins":{"k1":{"notes":["x"]}}}').kins.k1.notes, undefined);
});

test('a host clock that was a day ahead: the notes are still known after it is corrected, and Stop takes them back', async () => {
  for (const change of [{ tellLook: false }, { autoState: 'stopped', stoppedAt: '2026-11-21T01:05:00.000Z' }]) {
    const k = await told({ dream: false, now: '2026-11-22T01:00:00Z' });
    k.at('2026-11-21T01:00:00Z');
    if (change.stoppedAt) k.at('2026-11-21T01:10:00Z');
    else { k.answers.reading.splice(0, 9, '{"location":"in the hall"}'); await tick(k); }
    k.settings(change);
    await tick(k);
    assert.deepEqual(k.takenBack(), ALL.slice(0, 3));
  }
});

test('two runs at once: a note taken back meanwhile does not return, and a note told meanwhile is not lost', () => {
  const t1 = '2026-11-20T10:00:00.000Z';
  const t2 = '2026-11-20T10:15:00.000Z';
  const mark = 'abcd1234';
  const start = normalizeEntry({ lastRunAt: t1, told: { hair: { mark, at: t1 } } });
  const next = { ...start, lastRunAt: t2, told: { ...start.told, outfit: { mark, at: t2 } }, notes: { ...start.notes, 'look-outfit': t2 } };
  const { entry } = mergeConcurrent({ current: normalizeEntry({ lastRunAt: t1 }), start, next });
  assert.deepEqual([entry.notes, Object.keys(entry.told)], [{ 'look-outfit': t2 }, ['outfit']]);
  const later = normalizeEntry({ lastRunAt: '2026-11-20T10:16:00.000Z' });
  assert.deepEqual(mergeConcurrent({ current: later, start, next }).entry.notes, { 'look-outfit': t2 }, 'also when the other entry wins');
});

test('the real entry: stopped, it sends each living note with --ttl 0 and no text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clotheskin-back-'));
  mkdirSync(join(dir, 'files'));
  const now = Date.now();
  const at = new Date(now - 60000).toISOString();
  writeFileSync(join(dir, 'files', 'settings.json'), JSON.stringify({ ...ON, autoState: 'stopped', stoppedAt: new Date(now).toISOString() }));
  writeFileSync(join(dir, 'files', 'status.json'), JSON.stringify({ v: 1, diagnosticsVersion: 1, kins: { k1: { lastRunAt: at, notes: { 'look-hair': at, dream: at } } } }));
  const r = spawnSync(process.execPath, ['main.js'], { cwd: fileURLToPath(new URL('..', import.meta.url)), input: '{"trigger":"schedule"}', encoding: 'utf8',
    env: { ...process.env, KIN_BIN: fileURLToPath(new URL('./support/fake-kin-cli.mjs', import.meta.url)), FAKE_DIR: dir } });
  assert.equal(r.status, 0, r.stderr);
  const sent = readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(sent.filter(([verb]) => verb === 'tell'), ['look-hair', 'dream'].map((key) => ['tell', '--kin', 'k1', '--key', key, '--ttl', '0']));
  assert.equal(JSON.parse(readFileSync(join(dir, 'files', 'status.json'), 'utf8')).kins.k1.notes, undefined);
});
