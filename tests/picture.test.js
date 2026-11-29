// The picture of the look (kin picture, grant kin:picture): what-if scenarios. A picture is made only when the person
// presses the button, it shows the outfit on the card, alone or with the person and the app's other Kins, and only
// the last one is kept. Each test is one way this could go wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { ACTION, normalizeEntry, normalizeSettings, mergeConcurrent } from '../src/core/state.js';
import { normalizePicture, pendingJob, isPicturePath, PICTURE_GIVE_UP_MINUTES } from '../src/core/picture.js';
import { pictureScene, pictureCompanions } from '../src/core/picture-scene.js';
import { NOT_DESCRIBED } from '../src/core/constants.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const KINS = [{ id: 'k1', name: 'Isa' }, { id: 'k2', name: 'Bea' }, { id: 'k3', name: 'Ari' }];
const SETTINGS = { autoState: 'stopped', kinId: 'k1', tz: 'America/Sao_Paulo' };
const READ = { location: 'in the kitchen', pose: 'standing by the stove', action: 'cooking', topwear: ['a purple shirt'], bottomwear: ['jeans'], hair: 'a ponytail' };
const act = (k, input) => runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1', ...input } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const tick = (k) => runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const pictures = (k) => k.calls.filter((c) => c[0] === 'picture');

async function readKin(settings = {}) {
  const k = fakeKindroid({ kins: KINS, settings: { ...SETTINGS, ...settings } });
  k.answers.reading.push(JSON.stringify(READ));
  await act(k, { op: 'read' });
  return k;
}

const READING = { location: 'In the kitchen.', doing: 'Standing by the stove, cooking.', outfit: 'Wearing a purple shirt and jeans.', hair: 'A ponytail.' };

test('the scene: place, pose and action, outfit; never the hair or makeup (the app adds them)', () => {
  assert.equal(pictureScene({ name: 'Isa', reading: READING }), 'Isa in the kitchen, standing by the stove, cooking, wearing a purple shirt and jeans.');
  assert.equal(pictureScene({ name: 'Isa', reading: { ...READING, location: NOT_DESCRIBED.location, doing: NOT_DESCRIBED.doing } }), 'Isa, wearing a purple shirt and jeans.');
  assert.equal(pictureScene({ name: 'Isa', reading: { ...READING, outfit: NOT_DESCRIBED.outfit } }), null, 'no outfit, no picture of the look');
  assert.equal(pictureScene({ name: 'Isa', reading: null }), null);
  assert.equal(pictureScene({ name: 'Isa', reading: { ...READING, outfit: '{"topwear":["x"]}' } }), null, 'never data as a scene');
  assert.match(pictureScene({ name: '--kin evil', reading: READING }) || '', /^kin evil in the kitchen/, 'never read as an option');
});

test('the scene names each person in it, which places them; the person is "The person" without a name', () => {
  const both = [{ id: 'me', name: null }, { id: 'k2', name: 'Bea' }];
  assert.equal(pictureScene({ name: 'Isa', reading: READING, companions: both }), 'Isa in the kitchen, standing by the stove, cooking, wearing a purple shirt and jeans. The person and Bea are with Isa.');
  assert.match(pictureScene({ name: 'Isa', reading: READING, companions: both, myName: ' Sam ' }) || '', /\. Sam and Bea are with Isa\.$/);
  assert.match(pictureScene({ name: 'Isa', reading: READING, companions: [both[1]] }) || '', /\. Bea is with Isa\.$/);
});

test('who may be in it: the person and the app\'s other Kins, each once, two at most; nothing else', () => {
  assert.deepEqual(pictureCompanions(['me', 'k2', 'k3'], KINS, 'k1').map((c) => c.id), ['me', 'k2'], 'three people in all at most');
  assert.deepEqual(pictureCompanions(['k1', 'k9', 'me', 'me', 7, null], KINS, 'k1').map((c) => c.id), ['me'], 'not the Kin itself, not a stranger, not twice');
  assert.deepEqual(pictureCompanions('me', KINS, 'k1'), []);
  assert.deepEqual(pictureCompanions(['k3'], KINS, 'k1'), [{ id: 'k3', name: 'Ari' }]);
});

test('the record in status.json: anything damaged is dropped; only safe paths and jobs', () => {
  assert.equal(normalizePicture(null), null);
  assert.equal(normalizePicture({ path: 'media/a.jpg' }), null, 'no time, no record');
  assert.equal(normalizePicture({ path: '../settings.json', at: '2026-11-20T10:00:00Z' }), null);
  assert.equal(normalizePicture({ path: '/etc/passwd.jpg', at: '2026-11-20T10:00:00Z' }), null);
  assert.equal(normalizePicture({ job: 'a b', at: '2026-11-20T10:00:00Z' }), null);
  assert.deepEqual(normalizePicture({ path: 'media/a.jpg', at: '2026-11-20T10:00:00Z', people: 9 }),
    { path: 'media/a.jpg', job: null, at: '2026-11-20T10:00:00.000Z', madeAt: '2026-11-20T10:00:00.000Z', people: 2, error: null });
  assert.equal(normalizeEntry({}).picture, null);
  assert.equal(isPicturePath('media/mock.jpg'), true);
  assert.equal(isPicturePath('job1'), false, 'a job is not a path');
  assert.equal(normalizeSettings({ pictureName: '  Sam  ' }).pictureName, 'Sam');
  assert.equal(normalizeSettings({ pictureName: 5 }).pictureName, null);
});

test('1. the button: the picture is started, its job kept, then waited for; the card shows it', async () => {
  const k = await readKin();
  k.calls.length = 0;
  const r = await act(k, { op: 'picture', with: ['me', 'k2'] });
  assert.deepEqual(r, { ok: true, message: 'Picture made.' });
  const [[, scene, opts]] = pictures(k);
  assert.match(scene, /^Isa in the kitchen, standing by the stove, cooking, wearing a purple shirt and jeans\. The person and Bea are with Isa\.$/);
  assert.deepEqual(opts, { kin: 'k1', with: ['me', 'k2'], aspect: 'portrait', timeoutMs: 30000 });
  assert.equal(k.calls.find((c) => c[0] === 'media')[2].wait, true);
  const p = k.entry().picture;
  assert.equal(p.path, 'media/pic1.jpg');
  assert.equal(p.job, null);
  assert.equal(p.people, 2);
  assert.ok(!k.calls.some((c) => c[0] === 'ask'), 'the Kin is not asked anything for a picture');
});

test('2. a picture never touches the reading, its errors or its schedule', async () => {
  const k = await readKin({ autoState: 'running' });
  const before = k.entry();
  k.pictureFails = true;
  const r = await act(k, { op: 'picture' });
  assert.deepEqual(r, { ok: false, message: 'Kindroid could not make the picture.' });
  const after = k.entry();
  assert.equal(after.picture.error, 'Kindroid could not make the picture (access denied).');
  for (const key of ['reading', 'lastRunAt', 'failures', 'serverFailures', 'errorKind', 'retryAt']) assert.deepEqual(after[key], before[key], key);
});

test('3. no outfit on the card: nothing is asked of Kindroid', async () => {
  const k = fakeKindroid({ kins: KINS, settings: SETTINGS });
  const r = await act(k, { op: 'picture' });
  assert.deepEqual(r, { ok: false, message: 'There is no outfit on the card yet: press Update status first.' });
  assert.equal(pictures(k).length, 0);
});

test('4. still being made when the run must end: kept as a job; the next start (even stopped) looks once and shows it', async () => {
  const k = await readKin();
  k.mediaGives = null;
  const r = await act(k, { op: 'picture' });
  assert.deepEqual(r, { ok: true, message: 'The picture is still being made: it shows on the screen when it is ready.' });
  assert.equal(k.entry().picture.job, 'job1');
  k.mediaGives = 'media/pic1.jpg';
  k.advance(15);
  k.calls.length = 0;
  const t = await tick(k);
  assert.equal(t.message, 'Automatic update is stopped.');
  assert.deepEqual(k.calls.find((c) => c[0] === 'media').slice(1), ['job1', { timeoutMs: 15000 }], 'looked once, not waited for');
  assert.equal(k.entry().picture.path, 'media/pic1.jpg');
  assert.equal(k.entry().picture.job, null);
  k.calls.length = 0;
  await tick(k);
  assert.deepEqual(k.calls.map((c) => c[0]), ['get', 'get'], 'nothing more to follow: a start costs what it did');
});

test('5. pressing again while it is being made follows that picture instead of paying for another', async () => {
  const k = await readKin();
  k.mediaGives = null;
  await act(k, { op: 'picture' });
  k.mediaGives = 'media/pic1.jpg';
  const r = await act(k, { op: 'picture' });
  assert.equal(r.message, 'Picture made.');
  assert.equal(pictures(k).length, 1);
});

test('6. a new picture replaces the last one, which is removed from the program\'s folder', async () => {
  const k = await readKin();
  await act(k, { op: 'picture' });
  k.pictureStarts = 'job2';
  k.mediaGives = 'media/pic2.jpg';
  await act(k, { op: 'picture' });
  assert.equal(k.entry().picture.path, 'media/pic2.jpg');
  assert.deepEqual(k.calls.filter((c) => c[0] === 'rm').map((c) => c[1]), ['media/pic1.jpg']);
  assert.ok(!k.files.has('media/pic1.jpg'));
});

test('7. Delete picture removes the file and the record, even for a Kin no longer attached', async () => {
  const k = await readKin();
  await act(k, { op: 'picture' });
  k.kins = [];
  const r = await act(k, { op: 'forget-picture' });
  assert.deepEqual(r, { ok: true, message: 'Picture deleted.' });
  assert.equal(k.entry().picture, null);
  assert.ok(!k.files.has('media/pic1.jpg'));
});

test('8. a picture never made is given up after a while, and a failed one says so', async () => {
  const k = await readKin();
  k.mediaGives = null;
  await act(k, { op: 'picture' });
  k.advance(PICTURE_GIVE_UP_MINUTES + 1);
  k.calls.length = 0;
  await tick(k);
  assert.ok(!k.calls.some((c) => c[0] === 'media'), 'not followed any more');
  assert.equal(k.entry().picture.job, null);
  assert.equal(k.entry().picture.error, 'The picture took too long and was given up.');
  const k2 = await readKin();
  k2.mediaGives = null;
  await act(k2, { op: 'picture' });
  k2.mediaGives = new Error('kin media failed: content not allowed');
  await tick(k2);
  assert.equal(k2.entry().picture.error, 'Kindroid could not make the picture (service request failed).');
});

test('9. made at once (KIN_MOCK prints a path): kept without kin media', async () => {
  const k = await readKin();
  k.pictureStarts = 'media/mock.jpg';
  const r = await act(k, { op: 'picture' });
  assert.equal(r.message, 'Picture made.');
  assert.equal(k.entry().picture.path, 'media/mock.jpg');
  assert.ok(!k.calls.some((c) => c[0] === 'media'));
});

test('10. a path that is not a picture in the program\'s folder is never kept', async () => {
  const k = await readKin();
  k.mediaGives = '../settings.json';
  const r = await act(k, { op: 'picture' });
  assert.equal(r.ok, false);
  assert.equal(k.entry().picture.path, null);
});

test('11. a reading after a picture keeps it; two runs at once keep the newer picture', async () => {
  const k = await readKin({ autoState: 'running', intervalS: 900 });
  await act(k, { op: 'picture' });
  k.advance(20);
  k.answers.reading.push(JSON.stringify(READ));
  await tick(k);
  assert.equal(k.entry().picture.path, 'media/pic1.jpg');
  const old = normalizeEntry({ lastRunAt: '2026-11-20T10:00:00Z' });
  const theirs = normalizeEntry({ lastRunAt: '2026-11-20T10:05:00Z', picture: { path: 'media/a.jpg', at: '2026-11-20T10:04:00Z' } });
  const ours = normalizeEntry({ lastRunAt: '2026-11-20T10:06:00Z' });
  assert.equal(mergeConcurrent({ current: theirs, start: old, next: ours }).entry.picture?.path, 'media/a.jpg');
});

test('pendingJob: only a job younger than the give-up time', () => {
  const at = '2026-11-20T10:00:00.000Z';
  assert.equal(pendingJob({ job: 'j', at }, new Date('2026-11-20T10:10:00Z')), 'j');
  assert.equal(pendingJob({ job: 'j', at }, new Date('2026-11-20T11:00:00Z')), null);
  assert.equal(pendingJob(null, new Date()), null);
});
