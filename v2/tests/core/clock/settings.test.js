// The three files of the person's choices, and the settings they make together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { joined, readChosenKin, readInterval, readRun } from '../../../src/core/clock/settings.js';
import { DamagedFile } from '../../../src/core/saved.js';
import { at, next, state } from '../../helpers/clock.js';

test('no file gives the defaults', () => {
  assert.deepEqual(readRun(null), { v: 1, run: 'stopped', since: null, changedAt: null });
  assert.deepEqual(readInterval(null), { v: 1, intervalMin: 30, changedAt: null });
  assert.deepEqual(readChosenKin(null), { v: 1, kinId: null, since: null });
});

test('what was chosen is read back as it was saved', () => {
  for (const [readFile, saved] of [
    [readRun, { v: 1, run: 'paused', since: at('10:00'), changedAt: at('10:05') }],
    [readInterval, { v: 1, intervalMin: 45, changedAt: at('10:05') }],
    [readChosenKin, { v: 1, kinId: 'k1', since: at('10:00') }],
  ]) assert.deepEqual(readFile(JSON.stringify(saved)), saved);
});

test('a damaged file is said to be damaged, never read as empty', () => {
  const nothing = ['', 'x', 'null', '[]', '3', '{}', '{"v":2}'];
  for (const [readFile, texts] of [
    [readRun, ['{"v":1,"run":"on"}', '{"v":1,"since":"soon"}', '{"v":1,"changedAt":5}']],
    [readInterval, ['{"v":1,"intervalMin":20}', '{"v":1,"intervalMin":"30"}', '{"v":1,"changedAt":5}']],
    [readChosenKin, ['{"v":1,"kinId":7}', '{"v":1,"kinId":""}', '{"v":1,"since":"soon"}']],
  ]) for (const text of [...nothing, ...texts]) assert.throws(() => readFile(text), DamagedFile, `${readFile.name} ${text}`);
});

test('a file with fields missing opens with their defaults', () => {
  for (const readFile of [readRun, readInterval, readChosenKin]) assert.deepEqual(readFile('{"v":1}'), readFile(null));
});

test('together they are the settings, with the two times of each kind', () => {
  const run = { v: 1, run: 'running', since: at('10:00'), changedAt: at('10:20') };
  const interval = { v: 1, intervalMin: 15, changedAt: at('10:40') };
  const chosenKin = { v: 1, kinId: 'k1', since: at('10:10') };
  assert.deepEqual(joined({ run, interval, chosenKin }), {
    run: 'running', intervalMin: 15, kinId: 'k1', since: [at('10:00'), at('10:10')], changedAt: [at('10:20'), at('10:40')],
  });
});

test('an app that was never used sends nothing', () => {
  const settings = joined({ run: readRun(null), interval: readInterval(null), chosenKin: readChosenKin(null) });
  assert.deepEqual(settings, { run: 'stopped', intervalMin: 30, kinId: null, since: [null, null], changedAt: [null, null] });
  assert.equal(next(settings, state(), '10:05'), null);
});

test('running with no Kin chosen counts as stopped: Play was saved, and the Kin not yet', () => {
  const run = { v: 1, run: 'running', since: at('10:14'), changedAt: null };
  const settings = joined({ run, interval: readInterval(null), chosenKin: readChosenKin(null) });
  assert.equal(settings.run, 'stopped');
  assert.deepEqual(settings.since, [at('10:14'), null], 'the count is still the one of that Play');
  assert.equal(next(settings, state(), '10:15'), null);
  assert.equal(joined({ run: { ...run, run: 'paused' }, interval: readInterval(null), chosenKin: readChosenKin(null) }).run, 'paused');
});
