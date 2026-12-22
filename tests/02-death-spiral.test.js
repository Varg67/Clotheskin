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
    autoState: 'running',
    intervalS: 900,
    tz: 'UTC',
    theme: 'warm',
    stoppedAt: null,
    ...overrides,
  };
}

function makeStatus(entryOverrides = {}, kinId = 'kin-1') {
  return {
    v: 1,
    kins: {
      [kinId]: {
        name: 'Clara',
        reading: {
          location: 'In the living room.',
          doing: 'Sitting on the sofa, reading a book.',
          outfit: 'Wearing white cotton shirt and dark jeans.',
          at: '2026-11-21T09:00:00.000Z',
        },
        lastRunAt: '2026-11-21T09:00:00.000Z',
        retryAt: null,
        failures: 0,
        serverFailures: 0,
        errorKind: null,
        error: null,
        sleep: null,
        sleptOn: null,
        ...entryOverrides,
      },
    },
  };
}

function addMs(iso, ms) {
  return new Date(Date.parse(iso) + ms).toISOString();
}

// ================================================================
// Suite 1 — Retry Storms & Unbounded Failure Loops (main.js)
// ================================================================

describe('Suite 1 — Retry Storms & Unbounded Failure Loops', () => {
  it('baseline: non-404 storage read error fails safely without wiping saved status or settings', () => {
    const initialSettings = makeSettings({ intervalS: 3600 });
    const initialStatus = makeStatus();
    const h = createHarness({
      settings: initialSettings,
      status: initialStatus,
      defaultAsk: sceneJson(),
    });
    try {
      h.setFileGetError({ 'status.json': { status: 1, stderr: '500 Internal Server Error' } });
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      assert.equal(res.askedThisRun, false);
      assert.deepEqual(h.getSettings(), initialSettings);
      assert.deepEqual(h.getStatus(), initialStatus);
    } finally {
      h.cleanup();
    }
  });

  it('backs off exponentially on repeated unparseable answers instead of hammering every 15 min', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: true, text: 'I cannot output JSON right now, sorry!' },
    });
    try {
      let now = '2026-11-21T10:00:00.000Z';
      const delays = [];
      for (let i = 0; i < 4; i++) {
        const res = h.run({ event: SCHEDULE_EVENT, now });
        assert.equal(res.end.failed, true);
        const retryAt = res.statusDoc.kins['kin-1'].retryAt;
        const delayS = Math.round((Date.parse(retryAt) - Date.parse(now)) / 1000);
        delays.push(delayS);
        now = retryAt;
      }
      assert.ok(
        delays[1] > 900 && delays[3] > delays[0],
        `expected exponential backoff on consecutive parse failures, got delays=${JSON.stringify(delays)}s`
      );
    } finally {
      h.cleanup();
    }
  });

  it('does not collapse backoff when server errors alternate into an unparseable answer', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: false, stderr: '502 Bad Gateway', status: 1 },
    });
    try {
      let now = '2026-11-21T10:00:00.000Z';
      for (let i = 0; i < 3; i++) {
        const res = h.run({ event: SCHEDULE_EVENT, now });
        assert.equal(res.end.failed, true);
        now = res.statusDoc.kins['kin-1'].retryAt;
      }

      // 4th failure is unparseable HTML instead of a 502 error
      h.enqueueAsk({ ok: true, text: '<html><body>Gateway Timeout</body></html>' });
      const r4 = h.run({ event: SCHEDULE_EVENT, now });
      assert.equal(r4.end.failed, true);
      const delayS = Math.round((Date.parse(r4.statusDoc.kins['kin-1'].retryAt) - Date.parse(now)) / 1000);
      assert.ok(
        delayS >= 3600,
        `expected backoff to remain >= 3600s after 3 server errors + 1 parse failure, collapsed to ${delayS}s`
      );
    } finally {
      h.cleanup();
    }
  });

  it('triggers extended backoff or pauses automatic retries after 10 permanent 403 failures', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: false, stderr: '403 Forbidden: missing chat:read:2 grant', status: 1 },
    });
    try {
      let now = '2026-11-21T10:00:00.000Z';
      let lastRes = null;
      for (let i = 0; i < 10; i++) {
        lastRes = h.run({ event: SCHEDULE_EVENT, now });
        assert.equal(lastRes.end.failed, true);
        now = lastRes.statusDoc.kins['kin-1'].retryAt;
      }
      const prevNow = Date.parse(lastRes.statusDoc.kins['kin-1'].lastRunAt);
      const lastDelayS = Math.round((Date.parse(lastRes.statusDoc.kins['kin-1'].retryAt) - prevNow) / 1000);
      const autoStopped = lastRes.settings && lastRes.settings.autoState !== 'running';
      assert.ok(
        autoStopped || lastDelayS > 3600,
        `after 10 permanent 403 failures, expected circuit breaker (pause/stop or backoff > 3600s), got autoState=${lastRes.settings && lastRes.settings.autoState}, delay=${lastDelayS}s`
      );
    } finally {
      h.cleanup();
    }
  });

  it('backs off beyond flat 1800s during prolonged maintenance outages', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: false, stderr: 'Service in maintenance window', status: 1 },
    });
    try {
      let now = '2026-11-21T10:00:00.000Z';
      const delays = [];
      for (let i = 0; i < 4; i++) {
        const res = h.run({ event: SCHEDULE_EVENT, now });
        assert.equal(res.end.failed, true);
        const retryAt = res.statusDoc.kins['kin-1'].retryAt;
        delays.push(Math.round((Date.parse(retryAt) - Date.parse(now)) / 1000));
        now = retryAt;
      }
      assert.ok(
        delays[3] > 1800,
        `expected prolonged maintenance backoff > 1800s by failure 4, got delays=${JSON.stringify(delays)}s`
      );
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 2 — Poisoned Responses & State-Wipe Spirals (main.js)
// ================================================================

describe('Suite 2 — Poisoned Responses & State-Wipe Spirals', () => {
  it('rejects prose/error lines containing colons instead of wiping valid prior reading', () => {
    const poisonedSamples = [
      'Note: I cannot access chat right now.',
      'Error: 502 bad gateway',
    ];
    for (const sample of poisonedSamples) {
      const h = createHarness({
        settings: makeSettings({ intervalS: 900 }),
        status: makeStatus(),
        defaultAsk: { ok: true, text: sample },
      });
      try {
        const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
        assert.equal(
          res.end.failed,
          true,
          `poisoned response ${JSON.stringify(sample)} should fail parsing instead of succeeding with placeholder reading: ${JSON.stringify(res.statusDoc.kins['kin-1'].reading)}`
        );
        assert.equal(res.statusDoc.kins['kin-1'].reading.location, 'In the living room.');
      } finally {
        h.cleanup();
      }
    }
  });

  it('reports failure on corrupted settings.json instead of silently stopping as zombie state', () => {
    const h = createHarness({
      defaultAsk: sceneJson(),
    });
    try {
      h.setRawFile('settings.json', '{bad');
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(
        res.end.failed,
        true,
        `corrupted settings.json should fail loudly instead of silently returning ok="${res.end.message}"`
      );
    } finally {
      h.cleanup();
    }
  });

  it('fails safely on corrupted status.json instead of overwriting it with empty state', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: sceneJson({ location: 'in the kitchen' }),
    });
    try {
      h.setRawFile('status.json', '{bad');
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(
        res.end.failed,
        true,
        `corrupted status.json should fail safely instead of silently overwriting with new state`
      );
      assert.equal(h.getRawFile('status.json'), '{bad');
    } finally {
      h.cleanup();
    }
  });

  it('baseline: handles adversarial 500 KB payload without crashing and caps end summary at 500 chars', () => {
    const huge = 'velvet dress '.repeat(40000); // ~520 KB
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: sceneJson({
        location: huge,
        pose: huge,
        action: huge,
        outfit: huge,
        makeup: huge,
      }),
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.status, 0);
      assert.equal(res.end.failed, false);
      assert.ok(res.end.message.length <= 500, `end summary exceeded 500 chars: ${res.end.message.length}`);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: exits cleanly with code 1 when kin end command fails', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: sceneJson(),
    });
    try {
      h.setEndError('end endpoint unavailable\n');
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.status, 1);
      assert.match(res.stderr, /kin end failed/i);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 3 — Sleep-Lock & False-Positive Sleep Spirals (main.js)
// ================================================================

describe('Suite 3 — Sleep-Lock & False-Positive Sleep Spirals', () => {
  it('does not falsely pause sleep on "watching the sleeping cat" when sleeping=false', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: sceneJson({
        location: 'in the living room',
        pose: 'sitting on the armchair',
        action: 'watching the sleeping cat',
        sleeping: false,
      }),
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T20:00:00.000Z' });
      assert.equal(res.end.failed, false);
      assert.equal(
        res.statusDoc.kins['kin-1'].sleep,
        null,
        'explicit sleeping=false with "watching the sleeping cat" must not lock sleep pause'
      );
    } finally {
      h.cleanup();
    }
  });

  it('does not falsely re-lock sleep on "just woke up from napping" when sleeping=false', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: sceneJson({
        location: 'in the bedroom',
        pose: 'stretching on the bed',
        action: 'just woke up from napping',
        sleeping: false,
      }),
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T16:00:00.000Z' });
      assert.equal(res.end.failed, false);
      assert.equal(
        res.statusDoc.kins['kin-1'].sleep,
        null,
        'explicit sleeping=false with "just woke up from napping" must not trap Kin back into sleep'
      );
    } finally {
      h.cleanup();
    }
  });

  it('does not immediately re-lock sleep after op="wake" when doing rephrases while still asleep', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 1800, tz: 'UTC' }),
    });
    try {
      // T0: Kin falls asleep -> sleep armed
      h.enqueueAsk(sceneJson({
        location: 'in the bedroom',
        pose: 'sleeping in bed',
        action: '',
        sleeping: true,
        wake_at: '07:30',
      }));
      const r0 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:00:00.000Z' });
      assert.ok(r0.statusDoc.kins['kin-1'].sleep);

      // T1: User presses Resume scene (op: 'wake'); Kin replies still asleep with rephrased doing
      h.enqueueAsk(sceneJson({
        location: 'in the bedroom',
        pose: 'still sleeping peacefully in bed',
        action: '',
        sleeping: true,
        wake_at: '07:30',
      }));
      const r1 = h.run({ event: WAKE_ACTION, now: '2026-11-21T23:10:00.000Z' });
      assert.equal(r1.statusDoc.kins['kin-1'].sleep, null);

      // T2: Next scheduled tick returns the same rephrased doing -> must NOT re-enter sleep pause
      h.enqueueAsk(sceneJson({
        location: 'in the bedroom',
        pose: 'still sleeping peacefully in bed',
        action: '',
        sleeping: true,
        wake_at: '07:30',
      }));
      const r2 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:45:00.000Z' });
      assert.equal(
        r2.statusDoc.kins['kin-1'].sleep,
        null,
        'after op="wake", next tick with the same post-wake doing must not immediately re-lock sleep'
      );
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 4 — Multi-Kin Split-Brain / Detached Kin Loop
// ================================================================

describe('Suite 4 — Multi-Kin Split-Brain / Detached Kin Loop', () => {
  it('heals detached settings.kinId or avoids UI/backend split-brain with stale deleted-kin', async () => {
    const staleSettings = makeSettings({ kinId: 'deleted-kin', intervalS: 1800 });
    const staleStatus = makeStatus({
      reading: {
        location: 'At the old apartment.',
        doing: 'Packing boxes.',
        outfit: 'Old sweater.',
        at: '2026-11-20T12:00:00.000Z',
      },
      lastRunAt: '2026-11-20T12:00:00.000Z',
    }, 'deleted-kin');
    const roster = [
      { id: 'kin-2', name: 'Luna' },
      { id: 'kin-3', name: 'Milo' },
    ];

    const h = createHarness({
      kins: roster,
      settings: staleSettings,
      status: staleStatus,
      defaultAsk: sceneJson({ location: 'at the new cafe' }),
    });
    try {
      const res = h.run({
        event: { trigger: 'action', action: 'update_status', input: { kin: 'deleted-kin', op: 'read' } },
        now: '2026-11-21T12:00:00.000Z',
      });
      assert.equal(res.end.failed, false);
      const backendWroteTo = Object.keys(res.statusDoc.kins).find((k) => k !== 'deleted-kin');
      assert.equal(backendWroteTo, 'kin-2');

      const ui = await createScreenHarness({
        kins: roster,
        settings: res.settings,
        status: res.statusDoc,
      });
      const uiText = ui.getText();
      const healedSettings = res.settings.kinId === 'kin-2';
      const uiShowsUpdatedKin = uiText.includes('Luna') && uiText.includes('At the new cafe.');
      assert.ok(
        healedSettings || uiShowsUpdatedKin,
        `split-brain detected: backend updated kin-2 ("Luna"), but settings.kinId remained "${res.settings.kinId}" and UI still displays "${uiText.slice(0, 120)}"`
      );
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 5 — Panel UI (screen/app.js) Permanent Lockups & Boot Races
// ================================================================

describe('Suite 5 — Panel UI (screen/app.js) Permanent Lockups & Boot Races', () => {
  it('does not permanently freeze UI renders if pointerdown fires on #auto-ruler without change', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      settings: makeSettings({ intervalS: 1800 }),
      status: makeStatus({
        reading: {
          location: 'In the living room.',
          doing: 'Reading.',
          outfit: 'Jeans.',
          at: '2026-11-21T09:50:00.000Z',
        },
      }),
    });
    const slider = ui.findById('auto-ruler');
    assert.ok(slider, 'expected #auto-ruler slider to exist');

    // Simulate user starting a drag and cancelling/releasing outside without firing change
    slider.dispatchEvent('pointerdown');

    // Background status.json updates while panel refreshes every 60s
    ui.files['status.json'] = JSON.stringify(makeStatus({
      reading: {
        location: 'At the coffee shop.',
        doing: 'Drinking espresso.',
        outfit: 'Leather jacket.',
        at: '2026-11-21T10:01:00.000Z',
      },
    }));
    await ui.runIntervals();

    assert.ok(
      ui.getText().includes('At the coffee shop.'),
      `UI stayed permanently frozen after pointerdown without change: ${ui.getText().slice(0, 180)}`
    );
  });

  it('does not leave Update status permanently stuck busy on overlapping status.json reads', async () => {
    let pendingStatusReads = 0;
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      settings: makeSettings({ intervalS: 1800 }),
      status: makeStatus(),
      onPostMessage(msg, { deliverMessage }) {
        if (msg.kin === 'action') {
          deliverMessage({ kin: 'action', ok: true, summary: 'Done.' });
          return true;
        }
        if (msg.kin === 'files.read' && msg.path === 'status.json' && pendingStatusReads > 0) {
          // Intentionally hold status.json read open so the 60s refresh overlaps it
          return true;
        }
        return false;
      },
    });

    const updateBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status')
    )[0];
    assert.ok(updateBtn, 'expected Update status button');

    // Hold status.json read replies so triggerUpdate awaits requestFile('status.json')
    pendingStatusReads = 1;
    updateBtn.dispatchEvent('click');
    await ui.flush();

    // 60s polling interval fires while triggerUpdate is still awaiting status.json
    // overwriting readCallbacks['status.json'] in screen/app.js
    await ui.runIntervals();

    // Now host delivers a single status.json reply (only newest callback receives it)
    pendingStatusReads = 0;
    ui.deliverMessage({
      kin: 'files.read',
      path: 'status.json',
      body: JSON.stringify(makeStatus({
        reading: {
          location: 'At the park.',
          doing: 'Walking.',
          outfit: 'Coat.',
          at: '2026-11-21T10:00:00.000Z',
        },
      })),
    });
    await ui.flush();

    // Verify UI is no longer stuck busy
    const stillReading = ui.getText().includes('Reading scene…');
    assert.equal(
      stillReading,
      false,
      'overlapping requestFile("status.json") orphaned triggerUpdate callback and left UI permanently stuck in "Reading scene…"'
    );
  });

  it('BUG-08: does not overwrite saved settings.json with defaults when kins reply arrives first', async () => {
    const saved = makeSettings({ kinId: 'kin-1', autoState: 'running', intervalS: 7200 });
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      syncKinsReply: true,
      settings: saved,
      status: makeStatus(),
    });
    const finalSettings = JSON.parse(ui.files['settings.json']);
    assert.equal(
      finalSettings.autoState,
      'running',
      `expected autoState="running" to survive boot, got "${finalSettings.autoState}" (writes=${JSON.stringify(ui.writes)})`
    );
    assert.equal(
      finalSettings.intervalS,
      7200,
      `expected intervalS=7200 to survive boot, got ${finalSettings.intervalS}`
    );
  });
});
