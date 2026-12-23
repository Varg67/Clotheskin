import test from 'node:test';
import assert from 'node:assert/strict';
import { isIso } from '../../src/core/saved.js';

test('a saved time is one that compares as text: four digits for the year, UTC, as toISOString() writes it', () => {
  for (const good of ['2026-12-22T10:15:00.000Z', '0001-01-01T00:00:00.000Z', '9999-12-31T23:59:59.999Z']) assert.equal(isIso(good), true, good);
  for (const bad of ['+010000-01-01T00:00:00.000Z', '+275760-09-13T00:00:00.000Z', '-000001-01-01T00:00:00.000Z', '2026-12-22', '2026-02-30T00:00:00.000Z',
    '2026-12-22T10:15:00Z', '2026-12-22T10:15:00.000+00:00', '', null, 5]) assert.equal(isIso(bad), false, String(bad));
});
