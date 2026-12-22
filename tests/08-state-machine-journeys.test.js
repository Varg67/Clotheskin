'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, createScreenHarness, sceneJson } = require('./helpers/runner');

const SCHEDULE_EVENT = { trigger: 'schedule' };
const READ_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'read' } };
const WAKE_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'wake' } };

function makeSettings(overrides = {}) {
  return {
    v: 1,
    kinId: 'kin-1',
    autoState: 'stopped',
    intervalS: 1800,
    tz: 'UTC',
    theme: 'warm',
    stoppedAt: null,
    ...overrides,
  };
}

// ================================================================
// Suite 1 — Full Auto-State & Sleep Lifecycle (main.js)
// ================================================================

describe('Suite 1 — Full Auto-State & Sleep Lifecycle', () => {
  it('baseline: stopped -> running -> sleeping -> paused -> running(sleeping) -> stopped -> running clears sleep', () => {
    const h = createHarness({
      settings: makeSettings({ autoState: 'stopped' }),
      defaultAsk: sceneJson({ location: 'in the bedroom', pose: 'sleeping', action: 'resting', sleeping: true, wake_at: '07:30' }),
    });
    try {
      // stopped: schedule skips
      const r0 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T22:00:00.000Z' });
      assert.equal(r0.askedThisRun, false);
      assert.match(r0.end.message, /stopped/i);

      // running: Kin falls asleep -> sleep armed until 07:30Z
      h.setSettings(makeSettings({ autoState: 'running' }));
      const r1 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:00:00.000Z' });
      assert.equal(r1.askedThisRun, true);
      assert.ok(r1.statusDoc.kins['kin-1'].sleep);

      // paused: schedule skips due to pause
      h.setSettings(makeSettings({ autoState: 'paused' }));
      const r2 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T00:00:00.000Z' });
      assert.equal(r2.askedThisRun, false);
      assert.match(r2.end.message, /paused/i);

      // running again: still sleeping
      h.setSettings(makeSettings({ autoState: 'running' }));
      const r3 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T01:00:00.000Z' });
      assert.equal(r3.askedThisRun, false);
      assert.match(r3.end.message, /sleeping/i);

      // stopped (sets stoppedAt) -> running: afterStop clears old sleep
      h.setSettings(makeSettings({ autoState: 'running', stoppedAt: '2026-11-22T01:30:00.000Z' }));
      h.enqueueAsk(sceneJson({ location: 'in the kitchen', pose: 'standing', action: 'brewing tea', sleeping: false }));
      const r4 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T02:00:00.000Z' });
      assert.equal(r4.askedThisRun, true);
      assert.equal(r4.statusDoc.kins['kin-1'].sleep, null);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: error -> recovery + sleep -> manual wake -> awake -> new sleep cycle', () => {
    const h = createHarness({
      settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
    });
    try {
      // error
      h.enqueueAsk({ ok: false, stderr: '502 Bad Gateway', status: 1 });
      const rErr = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T22:00:00.000Z' });
      assert.equal(rErr.end.failed, true);
      assert.equal(rErr.statusDoc.kins['kin-1'].failures, 1);

      // recovery straight into sleep
      h.enqueueAsk(sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '07:30' }));
      const rSleep = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T22:30:00.000Z' });
      assert.equal(rSleep.end.failed, false);
      assert.equal(rSleep.statusDoc.kins['kin-1'].failures, 0);
      assert.ok(rSleep.statusDoc.kins['kin-1'].sleep);

      // manual wake (becomes awake)
      h.enqueueAsk(sceneJson({ pose: 'sitting', action: 'reading', sleeping: false }));
      const rWake = h.run({ event: WAKE_ACTION, now: '2026-11-21T22:45:00.000Z' });
      assert.equal(rWake.statusDoc.kins['kin-1'].sleep, null);
      assert.equal(rWake.statusDoc.kins['kin-1'].sleptOn, null);

      // new sleep later arms cleanly again
      h.enqueueAsk(sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '07:30' }));
      const rSleep2 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:30:00.000Z' });
      assert.ok(rSleep2.statusDoc.kins['kin-1'].sleep);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 2 — Multi-Kin Isolation & Panel Journeys
// ================================================================

describe('Suite 2 — Multi-Kin Isolation & Panel Journeys', () => {
  it('baseline: switching between 3 Kins isolates sleep banner, error banner, snapshot, and clears notice', async () => {
    const kins = [
      { id: 'k-clara', name: 'Clara' },
      { id: 'k-luna', name: 'Luna' },
      { id: 'k-milo', name: 'Milo' },
    ];
    const status = {
      v: 1,
      kins: {
        'k-clara': {
          name: 'Clara',
          reading: { location: 'In the bedroom.', doing: 'Sleeping.', outfit: 'Silk pajamas.', at: '2026-11-21T23:00:00.000Z' },
          lastRunAt: '2026-11-21T23:00:00.000Z',
          retryAt: null, failures: 0, serverFailures: 0, errorKind: null, error: null,
          sleep: { wakeAt: '2026-11-22T07:30:00.000Z', until: '2026-11-22T07:30:00.000Z', label: '07:30' },
          sleptOn: '11111111',
        },
        'k-luna': {
          name: 'Luna',
          reading: { location: 'At the cafe.', doing: 'Waiting.', outfit: 'Trench coat.', at: '2026-11-21T22:00:00.000Z' },
          lastRunAt: '2026-11-21T22:30:00.000Z',
          retryAt: '2026-11-21T23:30:00.000Z', failures: 2, serverFailures: 2, errorKind: 'server', error: '502 Luna timeout',
          sleep: null, sleptOn: null,
        },
        'k-milo': {
          name: 'Milo',
          reading: { location: 'At the gym.', doing: 'Lifting weights.', outfit: 'Grey tank top.', at: '2026-11-21T23:00:00.000Z' },
          lastRunAt: '2026-11-21T23:00:00.000Z',
          retryAt: null, failures: 0, serverFailures: 0, errorKind: null, error: null,
          sleep: null, sleptOn: null,
        },
      },
    };

    const ui = await createScreenHarness({
      nowIso: '2026-11-21T23:10:00.000Z',
      kins,
      settings: makeSettings({ kinId: 'k-clara', autoState: 'running' }),
      status,
    });

    // Clara: sleeping only
    assert.ok(ui.getText().includes('In the bedroom.'));
    assert.ok(ui.getText().includes('Sleeping in scene'));
    assert.equal(ui.getText().includes('502 Luna timeout'), false);

    // Switch to Luna: error only
    ui.root.findAll((el) => el.getAttribute('aria-label') === 'Switch Kin')[0].dispatchEvent('click');
    await ui.flush();
    ui.findByClass('profile-pick').find((b) => b.textContent.includes('Luna')).dispatchEvent('click');
    await ui.flush();
    assert.ok(ui.getText().includes('At the cafe.'));
    assert.ok(ui.getText().includes('502 Luna timeout'));
    assert.equal(ui.getText().includes('Sleeping in scene'), false);

    // Switch to Milo: clean awake scene
    ui.root.findAll((el) => el.getAttribute('aria-label') === 'Switch Kin')[0].dispatchEvent('click');
    await ui.flush();
    ui.findByClass('profile-pick').find((b) => b.textContent.includes('Milo')).dispatchEvent('click');
    await ui.flush();
    assert.ok(ui.getText().includes('At the gym.'));
    assert.equal(ui.getText().includes('Sleeping in scene'), false);
    assert.equal(ui.getText().includes('502 Luna timeout'), false);
  });

  it('baseline: current Kin from host selects kin-2 when kinId is null and preserves saved kin-1 otherwise', async () => {
    const kins = [{ id: 'kin-1', name: 'Clara' }, { id: 'kin-2', name: 'Luna' }];

    const uiNew = await createScreenHarness({
      kins,
      currentKinId: 'kin-2',
      settings: makeSettings({ kinId: null }),
      status: { v: 1, kins: {} },
    });
    assert.ok(uiNew.getText().includes('Luna'));
    assert.equal(JSON.parse(uiNew.files['settings.json']).kinId, 'kin-2');

    const uiExisting = await createScreenHarness({
      kins,
      currentKinId: 'kin-2',
      settings: makeSettings({ kinId: 'kin-1' }),
      status: { v: 1, kins: {} },
    });
    assert.ok(uiExisting.getText().includes('Clara'));
    assert.equal(JSON.parse(uiExisting.files['settings.json']).kinId, 'kin-1');
  });

  it('baseline: automation button disabled states track stopped/running/paused and Stop persists stoppedAt', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T15:00:00.000Z',
      settings: makeSettings({ autoState: 'stopped' }),
      status: { v: 1, kins: {} },
    });

    const getBtn = (label) => ui.root.findAll((el) => el.tagName === 'BUTTON' && el.textContent.trim() === label)[0];

    // stopped
    assert.equal(getBtn('Start').getAttribute('disabled'), null);
    assert.ok(getBtn('Pause').getAttribute('disabled') !== null);
    assert.ok(getBtn('Stop').getAttribute('disabled') !== null);

    // start -> running
    getBtn('Start').dispatchEvent('click');
    await ui.flush();
    assert.ok(getBtn('Start').getAttribute('disabled') !== null);
    assert.equal(getBtn('Pause').getAttribute('disabled'), null);
    assert.equal(getBtn('Stop').getAttribute('disabled'), null);

    // pause -> paused
    getBtn('Pause').dispatchEvent('click');
    await ui.flush();
    assert.equal(getBtn('Resume').getAttribute('disabled'), null);
    assert.ok(getBtn('Pause').getAttribute('disabled') !== null);
    assert.equal(getBtn('Stop').getAttribute('disabled'), null);

    // stop -> stopped + ISO stoppedAt persisted
    getBtn('Stop').dispatchEvent('click');
    await ui.flush();
    const saved = JSON.parse(ui.files['settings.json']);
    assert.equal(saved.autoState, 'stopped');
    assert.equal(saved.stoppedAt, '2026-11-21T15:00:00.000Z');
  });
});

// ================================================================
// Suite 3 — Live Notice & Time Formatting Regressions (BUG-50, BUG-51, BUG-52)
// ================================================================

describe('Suite 3 — Live Notice & Time Formatting Regressions', () => {
  it('BUG-50: failed settings write shows Dismiss (not Try again) and subsequent successful Start clears banner', async () => {
    let failWrite = true;
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T15:00:00.000Z',
      settings: makeSettings({ autoState: 'stopped' }),
      status: { v: 1, kins: {} },
      onPostMessage(msg, { deliverMessage, files, writes }) {
        if (msg.kin === 'files.write' && msg.path === 'settings.json') {
          if (failWrite) {
            deliverMessage({ kin: 'files.write', path: msg.path, ok: false });
          } else {
            files[msg.path] = msg.body;
            writes.push({ path: msg.path, body: msg.body });
            deliverMessage({ kin: 'files.write', path: msg.path, ok: true });
          }
          return true;
        }
        return false;
      },
    });

    const getBtn = (label) => ui.root.findAll((el) => el.tagName === 'BUTTON' && el.textContent.trim() === label)[0];

    // First Start fails -> rolls back to Stopped with settings notice + Dismiss button
    getBtn('Start').dispatchEvent('click');
    await ui.flush();
    assert.ok(ui.getText().includes('Could not save settings. Please try again.'));
    assert.ok(ui.findByClass('auto-state')[0].textContent.includes('Stopped'));
    assert.ok(getBtn('Dismiss'));
    assert.equal(getBtn('Try again'), undefined);

    // Dismiss button hides banner without triggering an action
    getBtn('Dismiss').dispatchEvent('click');
    await ui.flush();
    assert.equal(ui.getText().includes('Could not save settings. Please try again.'), false);
    assert.equal(ui.posted.filter((m) => m.kin === 'action').length, 0);

    // Fail again, then retry Start successfully -> banner clears automatically
    getBtn('Start').dispatchEvent('click');
    await ui.flush();
    assert.ok(ui.getText().includes('Could not save settings. Please try again.'));

    failWrite = false;
    getBtn('Start').dispatchEvent('click');
    await ui.flush();
    assert.equal(ui.getText().includes('Could not save settings. Please try again.'), false);
    assert.ok(ui.findByClass('auto-state')[0].textContent.includes('Running'));
    assert.equal(JSON.parse(ui.files['settings.json']).autoState, 'running');
  });

  it('BUG-51: shows due-on-next-schedule notice instead of a past timestamp when nextMs <= now', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-22T04:20:00.000Z',
      settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
      status: {
        v: 1,
        kins: {
          'kin-1': {
            name: 'Clara',
            reading: { location: 'In the bedroom.', doing: 'Awake.', outfit: 'Pajamas.', at: '2026-11-22T02:20:00.000Z' },
            lastRunAt: '2026-11-22T02:20:00.000Z',
            retryAt: null,
            failures: 0,
            serverFailures: 0,
            errorKind: null,
            error: null,
            sleep: null,
            sleptOn: null,
          },
        },
      },
    });

    assert.ok(ui.getText().includes('Due on the next 15-minute schedule.'));
    assert.equal(ui.getText().includes('Next automatic check around'), false);
  });

  it('BUG-52: formatTime uses a 2-digit hour with leading zero', async () => {
    const nowLocal = new Date(2026, 10, 21, 9, 20, 0).toISOString();
    const ui = await createScreenHarness({
      nowIso: nowLocal,
      settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
      status: {
        v: 1,
        kins: {
          'kin-1': {
            name: 'Clara',
            reading: { location: 'In the kitchen.', doing: 'Drinking coffee.', outfit: 'Sweater.', at: nowLocal },
            lastRunAt: nowLocal,
            retryAt: null,
            failures: 0,
            serverFailures: 0,
            errorKind: null,
            error: null,
            sleep: null,
            sleptOn: null,
          },
        },
      },
    });

    const text = ui.getText();
    assert.ok(text.includes('Next automatic check around 09:50'), `Expected leading zero 09:50 in: ${text}`);
    assert.equal(/Next automatic check around 9:50/.test(text), false);
  });
});
