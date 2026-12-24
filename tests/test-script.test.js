import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENARIOS, CARDS, expected, STEPS, IN_CHARACTER_ERROR } from '../scripts/real-kin-scenarios.mjs';
import { renderScript } from '../scripts/build-test-script.mjs';
import { runProgram } from '../run/program.js';
import { ACTION, readSettings, readStatus } from '../src/core/state.js';
import { automationStatus } from '../src/screen/texts.js';
import { fakeKindroid } from './support/fake-kindroid.js';

test('the real-Kin test script is generated from the code and is up to date (npm run build)', () => {
  assert.equal(readFileSync(new URL('../docs/real-kin-test-script.md', import.meta.url), 'utf8'), renderScript());
});

test('every scenario has a valid ideal answer and its checks; plans, finished actions and hypotheticals are covered', () => {
  assert.ok(SCENARIOS.length >= 14);
  assert.equal(new Set(SCENARIOS.map((s) => s.id)).size, SCENARIOS.length);
  for (const s of SCENARIOS) {
    assert.doesNotThrow(() => expected(s), s.id);
    assert.ok(s.say && s.kinSays && s.checks.length && s.ifWrong, s.id);
  }
  const byId = Object.fromEntries(SCENARIOS.map((s) => [s.id, expected(s)]));
  assert.equal(byId.S1.outfit, 'Wearing a leather jacket, a white shirt and blue jeans.');
  assert.equal(byId.S2.outfit, 'Wearing a white shirt and blue jeans.', 'the taken-off jacket is gone');
  assert.equal(byId.S3.location, 'In the living room.', 'a plan does not move the Kin');
  assert.equal(byId.S3.doing, 'Sitting on the sofa.', 'a plan is not an action');
  assert.equal(byId.S5a.location, 'On the bus to the hospital.');
  assert.equal(byId.S8.outfit, 'Wearing a leather jacket, a perfumed white shirt and blue jeans.');
  assert.equal(byId.S13.location, 'No location described in the recent chat.');
  assert.deepEqual([byId.S14.hair, byId.S14.makeup], ['Long black hair in a ponytail.', 'Red lipstick.']);
  assert.equal(byId.S1.hair, null, 'no hair described: no Hair row on the card');
});

test('the steps cover the night, the automation with the panel closed, Pause/Stop and the failures', () => {
  assert.deepEqual(STEPS.map((f) => f.id), ['N1', 'A1', 'A2', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7']);
  for (const f of STEPS) assert.ok(f.title && f.provoke && f.expectText && f.checks.length && f.record, f.id);
});

test('the error the script quotes for an answer in character is the one the run really stores', async () => {
  const k = fakeKindroid({ settings: { autoState: 'stopped', kinId: 'k1' } });
  k.answers.reading.push('*giggles* Not today!');
  await runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1' } }, kin: k.kin, clock: k.clock });
  assert.equal(k.entry().error, IN_CHARACTER_ERROR);
  assert.match(readFileSync(new URL('../docs/real-kin-test-script.md', import.meta.url), 'utf8'), /answer could not be read: The answer is not valid JSON\. Nothing was changed\./);
});

test('the steps played in order through the run, with Start on, give the cards the script shows, and then the night of N1', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' }, now: '2026-11-20T19:00:00-03:00' });
  const press = async (answer, op = 'read') => {
    k.answers.reading = [answer];
    k.advance(5);
    const result = await runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op } }, kin: k.kin, clock: k.clock });
    assert.equal(result.ok, true, result.message);
    return k.entry();
  };
  const accessories = 'Wearing a white shirt and blue jeans, with round glasses, a silver necklace and a brown backpack.';
  const outfits = {
    S4: 'Wearing a white shirt and blue jeans.', S9: accessories, S13: accessories, S15: accessories,
    S16a: 'Wearing a grey T-shirt and cotton shorts, with round glasses, a silver necklace and a brown bag.', S16b: 'Wearing a grey T-shirt and cotton shorts.',
  };
  for (const s of SCENARIOS) {
    const { reading, sleep } = await press(s.answer);
    const { location, doing, outfit, hair, makeup } = reading;
    assert.deepEqual({ location, doing, outfit, hair, makeup }, CARDS[s.id], s.id);
    if (outfits[s.id]) assert.equal(outfit, outfits[s.id], s.id);
    assert.equal(sleep, null, `${s.id} starts no night`);
  }
  assert.doesNotMatch(JSON.stringify(CARDS), /described in the recent chat/, 'the card keeps what was read before');

  k.answers.sleep = ['{"sleeping":true,"wake_at":"07:30"}'];
  k.answers.dream = ['{"dream":"I was flying","remembered":"most"}'];
  const night = await press('{"location":"in the bedroom","pose":"lying in bed","action":"saying goodnight","asleep":true}');
  assert.equal(night.reading.doing, 'Lying in bed, sleeping.');
  const line = automationStatus(readStatus(k.files.get('status.json')).kins.k1, { settings: readSettings(k.files.get('settings.json')), now: k.clock() });
  assert.match(line.text, /^Asleep until /);
  assert.equal(line.wakeNow, true);
  assert.equal((await press('', 'wake')).dream.dream, 'I was flying');
});

test('F1 comes before the Allow is given, once, and the day and night section stays short', () => {
  const doc = renderScript();
  assert.equal(doc.split('### F1.').length, 2);
  assert.ok(doc.indexOf('### F1.') < doc.indexOf('### S1.'));
  const section = doc.split('## Um dia e uma noite')[1].split('\n## ')[0];
  assert.ok(section.trim().split('\n').filter(Boolean).length <= 10);
});
