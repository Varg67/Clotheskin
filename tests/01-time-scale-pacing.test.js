'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, createScreenHarness, sceneJson } = require('./helpers/runner');

const INTERVAL_STEPS = [900, 1800, 2700, 3600, 5400, 7200, 10800, 14400];
const SCHEDULE_EVENT = { trigger: 'schedule' };
const READ_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'read' } };
const WAKE_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'wake' } };

function makeSettings(overrides = {}) {
  return {
    v: 1,
    kinId: 'kin-1',
    autoState: 'running',
    intervalS: 1800,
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
          at: '2026-11-21T00:00:00.000Z',
        },
        lastRunAt: '2026-11-21T00:00:00.000Z',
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
// Suite 1 — 24-Hour Cron Cadence & Interval Steps
// ================================================================

describe('Suite 1 — 24-Hour Cron Cadence & Interval Steps', () => {
  const expectedRuns24h = {
    900: 96,
    1800: 48,
    2700: 32,
    3600: 24,
    5400: 16,
    7200: 12,
    10800: 8,
    14400: 6,
  };

  for (const intervalS of INTERVAL_STEPS) {
    it(`24h cron simulation (96 ticks) runs exactly ${expectedRuns24h[intervalS]}x for intervalS=${intervalS}s`, () => {
      const h = createHarness({
        settings: makeSettings({ intervalS }),
        defaultAsk: sceneJson(),
      });
      try {
        const startMs = Date.parse('2026-11-21T00:00:00.000Z');
        const runTimes = [];
        for (let i = 0; i < 96; i++) {
          const nowIso = new Date(startMs + i * 900 * 1000).toISOString();
          const res = h.run({ event: SCHEDULE_EVENT, now: nowIso });
          assert.equal(res.status, 0, `tick ${i} exited ${res.status}: ${res.stderr}`);
          assert.equal(res.end.failed, false, `tick ${i} failed: ${res.end.message}`);
          if (res.askedThisRun) runTimes.push(startMs + i * 900 * 1000);
        }

        assert.equal(runTimes.length, expectedRuns24h[intervalS]);
        for (let j = 1; j < runTimes.length; j++) {
          const gapS = (runTimes[j] - runTimes[j - 1]) / 1000;
          assert.ok(gapS >= intervalS, `gap ${gapS}s < intervalS ${intervalS}s at run ${j}`);
        }
      } finally {
        h.cleanup();
      }
    });
  }

  it('respects 90-second early tolerance in isDue (due - 90s runs, due - 91s skips)', () => {
    const lastRunAt = '2026-11-21T10:00:00.000Z';
    const dueMs = Date.parse(lastRunAt) + 1800 * 1000; // 10:30:00Z

    const hEarly = createHarness({
      settings: makeSettings({ intervalS: 1800 }),
      status: makeStatus({ lastRunAt }),
      defaultAsk: sceneJson(),
    });
    const hTooEarly = createHarness({
      settings: makeSettings({ intervalS: 1800 }),
      status: makeStatus({ lastRunAt }),
      defaultAsk: sceneJson(),
    });
    try {
      const rSkip = hTooEarly.run({
        event: SCHEDULE_EVENT,
        now: new Date(dueMs - 91 * 1000).toISOString(),
      });
      assert.equal(rSkip.askedThisRun, false);
      assert.match(rSkip.end.message, /Nothing due yet/i);

      const rRun = hEarly.run({
        event: SCHEDULE_EVENT,
        now: new Date(dueMs - 90 * 1000).toISOString(),
      });
      assert.equal(rRun.askedThisRun, true);
      assert.equal(rRun.end.failed, false);
    } finally {
      hEarly.cleanup();
      hTooEarly.cleanup();
    }
  });

  it('remains stable under alternating +/-45s cron jitter over 12 hours (intervalS=1800)', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 1800 }),
      defaultAsk: sceneJson(),
    });
    try {
      const startMs = Date.parse('2026-11-21T00:00:00.000Z');
      const runTimes = [];
      for (let i = 0; i < 48; i++) {
        const jitterMs = (i % 2 === 0 ? 45 : -45) * 1000;
        const nowMs = startMs + i * 900 * 1000 + jitterMs;
        const res = h.run({ event: SCHEDULE_EVENT, now: new Date(nowMs).toISOString() });
        assert.equal(res.status, 0);
        assert.equal(res.end.failed, false);
        if (res.askedThisRun) runTimes.push(nowMs);
      }

      assert.equal(runTimes.length, 24, `expected 24 runs over 12h with +/-45s jitter, got ${runTimes.length}`);
      for (let j = 1; j < runTimes.length; j++) {
        const gapS = (runTimes[j] - runTimes[j - 1]) / 1000;
        assert.ok(gapS >= 1800 - 90, `gap ${gapS}s violated tolerance`);
      }
    } finally {
      h.cleanup();
    }
  });

  it('snaps numeric intervals, midpoints, bounds, and invalid strings properly', () => {
    const cases = [
      { input: 100, expected: 900 },
      { input: 1349, expected: 900 },
      { input: 1351, expected: 1800 },
      { input: 2250, expected: 1800 }, // tie keeps earlier step
      { input: 2251, expected: 2700 },
      { input: 5000, expected: 5400 },
      { input: 99999, expected: 14400 },
      { input: undefined, expected: 1800 },
      { input: 'invalid', expected: 1800 },
    ];

    for (const { input, expected } of cases) {
      const h = createHarness({
        settings: makeSettings({ intervalS: input, kinId: null }),
        defaultAsk: sceneJson(),
      });
      try {
        // Trigger a settings persist by running with kinId: null
        const res = h.run({ event: READ_ACTION, now: '2026-11-21T12:00:00.000Z' });
        assert.equal(res.status, 0);
        assert.equal(res.settings.intervalS, expected, `intervalS=${String(input)} should snap to ${expected}`);
      } finally {
        h.cleanup();
      }
    }
  });

  it('defaults intervalS to 1800 when intervalS is null or empty string', () => {
    for (const input of [null, '']) {
      const h = createHarness({
        settings: makeSettings({ intervalS: input, kinId: null }),
        defaultAsk: sceneJson(),
      });
      try {
        const res = h.run({ event: READ_ACTION, now: '2026-11-21T12:00:00.000Z' });
        assert.equal(res.status, 0);
        assert.equal(
          res.settings.intervalS,
          1800,
          `intervalS=${JSON.stringify(input)} should default to 1800s, got ${res.settings.intervalS}s`
        );
      } finally {
        h.cleanup();
      }
    }
  });
});

// ================================================================
// Suite 2 — Auto-State Pacing Controls & stoppedAt Semantics
// ================================================================

describe('Suite 2 — Auto-State Pacing Controls & stoppedAt Semantics', () => {
  it('skips schedule ticks without asking when autoState is stopped or paused', () => {
    for (const autoState of ['stopped', 'paused']) {
      const h = createHarness({
        settings: makeSettings({ autoState }),
        defaultAsk: sceneJson(),
      });
      try {
        const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T12:00:00.000Z' });
        assert.equal(res.status, 0);
        assert.equal(res.end.failed, false);
        assert.equal(res.askedThisRun, false);
        assert.match(res.end.message, new RegExp(autoState, 'i'));
      } finally {
        h.cleanup();
      }
    }
  });

  it('manual read action bypasses autoState (stopped/paused) and isDue cooldown', () => {
    for (const autoState of ['stopped', 'paused', 'running']) {
      const h = createHarness({
        settings: makeSettings({ autoState, intervalS: 14400 }),
        status: makeStatus({ lastRunAt: '2026-11-21T11:59:00.000Z' }),
        defaultAsk: sceneJson({ location: 'in the kitchen' }),
      });
      try {
        const res = h.run({ event: READ_ACTION, now: '2026-11-21T12:00:00.000Z' });
        assert.equal(res.status, 0);
        assert.equal(res.end.failed, false);
        assert.equal(res.askedThisRun, true, `manual read should bypass autoState=${autoState} and cooldown`);
        assert.equal(res.statusDoc.kins['kin-1'].reading.location, 'In the kitchen.');
      } finally {
        h.cleanup();
      }
    }
  });

  it('clears stale sleep/retryAt/failures after stop when lastRunAt <= stoppedAt while keeping interval spacing', () => {
    const h = createHarness({
      settings: makeSettings({
        autoState: 'running',
        intervalS: 1800,
        stoppedAt: '2026-11-21T10:10:00.000Z',
      }),
      status: makeStatus({
        lastRunAt: '2026-11-21T10:00:00.000Z',
        retryAt: '2026-11-21T15:00:00.000Z',
        failures: 3,
        serverFailures: 3,
        errorKind: 'server',
        error: 'old error',
        sleep: {
          wakeAt: '2026-11-21T18:00:00.000Z',
          until: '2026-11-21T18:00:00.000Z',
          label: '18:00',
        },
        sleptOn: 'deadbeef',
      }),
      defaultAsk: sceneJson(),
    });
    try {
      // Before lastRunAt + intervalS (10:30Z): still skipped, but NOT because of sleep
      const rEarly = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:20:00.000Z' });
      assert.equal(rEarly.askedThisRun, false);
      assert.match(rEarly.end.message, /Nothing due yet/i);

      // At lastRunAt + intervalS (10:30Z): runs even though old sleep/retryAt were much later
      const rDue = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:30:00.000Z' });
      assert.equal(rDue.askedThisRun, true);
      assert.equal(rDue.end.failed, false);
      assert.equal(rDue.statusDoc.kins['kin-1'].sleep, null);
      assert.equal(rDue.statusDoc.kins['kin-1'].failures, 0);
    } finally {
      h.cleanup();
    }
  });

  it('keeps sleep/retryAt/failures active when lastRunAt > stoppedAt', () => {
    const h = createHarness({
      settings: makeSettings({
        autoState: 'running',
        intervalS: 1800,
        stoppedAt: '2026-11-21T09:00:00.000Z',
      }),
      status: makeStatus({
        lastRunAt: '2026-11-21T10:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-21T18:00:00.000Z',
          until: '2026-11-21T18:00:00.000Z',
          label: '18:00',
        },
      }),
      defaultAsk: sceneJson(),
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T12:00:00.000Z' });
      assert.equal(res.askedThisRun, false);
      assert.match(res.end.message, /sleeping in scene/i);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 3 — Sleep Pause, Wake Time-Scale & Continuity
// ================================================================

describe('Suite 3 — Sleep Pause, Wake Time-Scale & Continuity', () => {
  it('pauses schedule ticks until wake_at in UTC and resumes at wake time', () => {
    const h = createHarness({
      settings: makeSettings({ tz: 'UTC', intervalS: 1800 }),
      defaultAsk: sceneJson({
        location: 'in the bedroom',
        pose: 'lying under the blanket',
        action: 'sleeping peacefully',
        sleeping: true,
        wake_at: '07:30',
      }),
    });
    try {
      const rSleep = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:00:00.000Z' });
      assert.equal(rSleep.askedThisRun, true);
      assert.equal(rSleep.statusDoc.kins['kin-1'].sleep.until, '2026-11-22T07:30:00.000Z');
      assert.equal(rSleep.statusDoc.kins['kin-1'].sleep.label, '07:30');

      for (const t of ['2026-11-22T00:00:00.000Z', '2026-11-22T03:00:00.000Z', '2026-11-22T07:00:00.000Z']) {
        const rSkip = h.run({ event: SCHEDULE_EVENT, now: t });
        assert.equal(rSkip.askedThisRun, false, `expected skip at ${t}`);
        assert.match(rSkip.end.message, /sleeping in scene/i);
      }

      h.enqueueAsk(sceneJson({
        location: 'in the bedroom',
        pose: 'stretching in bed',
        action: 'waking up',
        sleeping: false,
      }));
      const rWake = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T07:30:00.000Z' });
      assert.equal(rWake.askedThisRun, true);
      assert.equal(rWake.statusDoc.kins['kin-1'].sleep, null);
    } finally {
      h.cleanup();
    }
  });

  it('clamps far wake_at (14h away) to 12h max and near wake_at (20m away) to 30m min', () => {
    const hFar = createHarness({
      settings: makeSettings({ tz: 'UTC' }),
      defaultAsk: sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '10:00' }),
    });
    const hNear = createHarness({
      settings: makeSettings({ tz: 'UTC' }),
      defaultAsk: sceneJson({ pose: 'napping', sleeping: true, wake_at: '14:20' }),
    });
    try {
      const rFar = hFar.run({ event: SCHEDULE_EVENT, now: '2026-11-21T20:00:00.000Z' });
      assert.equal(rFar.statusDoc.kins['kin-1'].sleep.until, '2026-11-22T08:00:00.000Z');

      const rNear = hNear.run({ event: SCHEDULE_EVENT, now: '2026-11-21T14:00:00.000Z' });
      assert.equal(rNear.statusDoc.kins['kin-1'].sleep.until, '2026-11-21T14:30:00.000Z');
    } finally {
      hFar.cleanup();
      hNear.cleanup();
    }
  });

  it('clamps short 15-minute nap to 30m min instead of rolling +1 day to 12h max', () => {
    const h = createHarness({
      settings: makeSettings({ tz: 'UTC' }),
      defaultAsk: sceneJson({ pose: 'napping on the sofa', sleeping: true, wake_at: '14:15' }),
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T14:00:00.000Z' });
      assert.equal(
        res.statusDoc.kins['kin-1'].sleep.until,
        '2026-11-21T14:30:00.000Z',
        `15m nap should clamp to 30m (14:30Z), got ${res.statusDoc.kins['kin-1'].sleep.until}`
      );
    } finally {
      h.cleanup();
    }
  });

  it('handles malformed or missing wake_at cleanly (defaults to 07:30; 99:99 clamps to 23:59)', () => {
    for (const wakeAt of ['', 'morning', '7am']) {
      const h = createHarness({
        settings: makeSettings({ tz: 'UTC' }),
        defaultAsk: sceneJson({ pose: 'sleeping', sleeping: true, wake_at: wakeAt }),
      });
      try {
        const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:00:00.000Z' });
        assert.equal(res.statusDoc.kins['kin-1'].sleep.label, '07:30', `wake_at=${JSON.stringify(wakeAt)}`);
        assert.equal(res.statusDoc.kins['kin-1'].sleep.until, '2026-11-22T07:30:00.000Z');
      } finally {
        h.cleanup();
      }
    }

    const hClamp = createHarness({
      settings: makeSettings({ tz: 'UTC' }),
      defaultAsk: sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '99:99' }),
    });
    try {
      const res = hClamp.run({ event: SCHEDULE_EVENT, now: '2026-11-21T20:00:00.000Z' });
      assert.equal(res.statusDoc.kins['kin-1'].sleep.label, '23:59');
      assert.equal(res.statusDoc.kins['kin-1'].sleep.until, '2026-11-21T23:59:00.000Z');
    } finally {
      hClamp.cleanup();
    }
  });

  it('aligns wake_at with settings.tz = America/Sao_Paulo (UTC-3)', () => {
    const h = createHarness({
      settings: makeSettings({ tz: 'America/Sao_Paulo' }),
      defaultAsk: sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '07:30' }),
    });
    try {
      // 2026-11-22T02:00:00Z is 2026-11-21 23:00 BRT; 07:30 BRT next morning is 2026-11-22T10:30:00Z
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T02:00:00.000Z' });
      assert.equal(
        res.statusDoc.kins['kin-1'].sleep.until,
        '2026-11-22T10:30:00.000Z',
        `expected 07:30 BRT (10:30Z), got ${res.statusDoc.kins['kin-1'].sleep.until}`
      );
    } finally {
      h.cleanup();
    }
  });

  it('aligns wake_at with settings.tz = Asia/Tokyo (UTC+9)', () => {
    const h = createHarness({
      settings: makeSettings({ tz: 'Asia/Tokyo' }),
      defaultAsk: sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '07:30' }),
    });
    try {
      // 2026-11-21T14:00:00Z is 2026-11-21 23:00 JST; 07:30 JST next morning is 2026-11-21T22:30:00Z
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T14:00:00.000Z' });
      assert.equal(
        res.statusDoc.kins['kin-1'].sleep.until,
        '2026-11-21T22:30:00.000Z',
        `expected 07:30 JST (22:30Z), got ${res.statusDoc.kins['kin-1'].sleep.until}`
      );
    } finally {
      h.cleanup();
    }
  });

  it('does not trigger a 15-min polling storm after expired sleep when Kin is still sleeping', () => {
    const h = createHarness({
      settings: makeSettings({ tz: 'UTC', intervalS: 7200 }),
      status: makeStatus({
        lastRunAt: '2026-11-21T23:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: '07:30',
        },
        sleptOn: 'deadbeef',
      }),
      defaultAsk: sceneJson({ pose: 'still sleeping', sleeping: true, wake_at: '09:00' }),
    });
    try {
      const r0730 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T07:30:00.000Z' });
      assert.equal(r0730.askedThisRun, true);

      const r0745 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T07:45:00.000Z' });
      const r0800 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T08:00:00.000Z' });
      const r0815 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T08:15:00.000Z' });

      const extraAsks = [r0745, r0800, r0815].filter((r) => r.askedThisRun).length;
      assert.equal(
        extraAsks,
        0,
        `expected 0 polling retries within 45m of expired sleep (intervalS=7200), got ${extraAsks}; sleep.until stayed ${r0730.statusDoc.kins['kin-1'].sleep && r0730.statusDoc.kins['kin-1'].sleep.until}`
      );
    } finally {
      h.cleanup();
    }
  });

  it('manual op="wake" clears sleep and deduplicates identical sleeping doing until Kin wakes', () => {
    const sleepAnswer = sceneJson({
      location: 'in the bedroom',
      pose: 'sleeping in bed',
      action: 'resting',
      sleeping: true,
      wake_at: '07:30',
    });
    const h = createHarness({
      settings: makeSettings({ tz: 'UTC', intervalS: 1800 }),
      defaultAsk: sleepAnswer,
    });
    try {
      // Initial sleep sets pause
      const r1 = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:00:00.000Z' });
      assert.ok(r1.statusDoc.kins['kin-1'].sleep);
      const savedMark = r1.statusDoc.kins['kin-1'].sleptOn;
      assert.ok(savedMark);

      // Manual wake while Kin is still sleeping clears sleep, keeps sleptOn
      const rWake = h.run({ event: WAKE_ACTION, now: '2026-11-21T23:10:00.000Z' });
      assert.equal(rWake.statusDoc.kins['kin-1'].sleep, null);
      assert.equal(rWake.statusDoc.kins['kin-1'].sleptOn, savedMark);

      // Next scheduled tick with identical doing does NOT re-pause
      const rNext = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T23:45:00.000Z' });
      assert.equal(rNext.askedThisRun, true);
      assert.equal(rNext.statusDoc.kins['kin-1'].sleep, null);

      // Kin wakes up -> sleptOn clears
      h.enqueueAsk(sceneJson({
        location: 'in the kitchen',
        pose: 'standing by the counter',
        action: 'making coffee',
        sleeping: false,
      }));
      const rAwake = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T00:15:00.000Z' });
      assert.equal(rAwake.statusDoc.kins['kin-1'].sleptOn, null);

      // Later sleep with the exact same doing re-arms sleep pause
      const rReSleep = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T00:45:00.000Z' });
      assert.ok(rReSleep.statusDoc.kins['kin-1'].sleep);
      assert.equal(rReSleep.statusDoc.kins['kin-1'].sleptOn, savedMark);
    } finally {
      h.cleanup();
    }
  });

  it('manual op="read" during sleep keeps pause if still sleeping, clears on time-skip awake', () => {
    const h = createHarness({
      settings: makeSettings({ tz: 'UTC', intervalS: 1800 }),
      status: makeStatus({
        lastRunAt: '2026-11-21T23:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: '07:30',
        },
        sleptOn: '11223344',
      }),
      defaultAsk: sceneJson({ pose: 'sleeping', sleeping: true, wake_at: '08:00' }),
    });
    try {
      const rStill = h.run({ event: READ_ACTION, now: '2026-11-22T01:00:00.000Z' });
      assert.equal(rStill.askedThisRun, true);
      assert.equal(rStill.statusDoc.kins['kin-1'].sleep.until, '2026-11-22T07:30:00.000Z');

      h.enqueueAsk(sceneJson({
        location: 'at the beach',
        pose: 'walking along the shore',
        action: 'smiling at the sunrise',
        sleeping: false,
      }));
      const rSkip = h.run({ event: READ_ACTION, now: '2026-11-22T01:10:00.000Z' });
      assert.equal(rSkip.askedThisRun, true);
      assert.equal(rSkip.statusDoc.kins['kin-1'].sleep, null);
      assert.equal(rSkip.statusDoc.kins['kin-1'].sleptOn, null);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 4 — Error Backoff & Recovery Pacing
// ================================================================

describe('Suite 4 — Error Backoff & Recovery Pacing', () => {
  it('backs off server errors 15m -> 30m -> 60m -> 60m on fast intervalS=900 and resets on success', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: false, stderr: '502 Bad Gateway', status: 1 },
    });
    try {
      let now = '2026-11-21T10:00:00.000Z';
      const r1 = h.run({ event: SCHEDULE_EVENT, now });
      assert.equal(r1.end.failed, true);
      assert.equal(r1.statusDoc.kins['kin-1'].failures, 1);
      assert.equal(r1.statusDoc.kins['kin-1'].retryAt, addMs(now, 900 * 1000));

      now = addMs(now, 900 * 1000);
      const r2 = h.run({ event: SCHEDULE_EVENT, now });
      assert.equal(r2.statusDoc.kins['kin-1'].failures, 2);
      assert.equal(r2.statusDoc.kins['kin-1'].retryAt, addMs(now, 1800 * 1000));

      // Before retryAt (+15m) should skip
      const rSkip = h.run({ event: SCHEDULE_EVENT, now: addMs(now, 900 * 1000) });
      assert.equal(rSkip.askedThisRun, false);

      now = addMs(now, 1800 * 1000);
      const r3 = h.run({ event: SCHEDULE_EVENT, now });
      assert.equal(r3.statusDoc.kins['kin-1'].failures, 3);
      assert.equal(r3.statusDoc.kins['kin-1'].retryAt, addMs(now, 3600 * 1000));

      now = addMs(now, 3600 * 1000);
      const r4 = h.run({ event: SCHEDULE_EVENT, now });
      assert.equal(r4.statusDoc.kins['kin-1'].failures, 4);
      assert.equal(r4.statusDoc.kins['kin-1'].retryAt, addMs(now, 3600 * 1000)); // capped at 60m

      h.enqueueAsk(sceneJson());
      now = addMs(now, 3600 * 1000);
      const rOk = h.run({ event: SCHEDULE_EVENT, now });
      assert.equal(rOk.end.failed, false);
      assert.equal(rOk.statusDoc.kins['kin-1'].failures, 0);
      assert.equal(rOk.statusDoc.kins['kin-1'].serverFailures, 0);
      assert.equal(rOk.statusDoc.kins['kin-1'].retryAt, null);
      assert.equal(rOk.statusDoc.kins['kin-1'].error, null);
    } finally {
      h.cleanup();
    }
  });

  it('uses max(retryAt, sleep.until) when an error occurs during sleep', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      status: makeStatus({
        lastRunAt: '2026-11-21T23:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: '07:30',
        },
        retryAt: '2026-11-22T01:00:00.000Z',
      }),
      defaultAsk: sceneJson(),
    });
    try {
      // Past retryAt (01:00Z), still before sleep.until (07:30Z) -> must skip
      const rSkip = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T02:00:00.000Z' });
      assert.equal(rSkip.askedThisRun, false);
      assert.match(rSkip.end.message, /sleeping in scene/i);

      // Now retryAt > sleep.until -> must skip until retryAt
      h.setStatus(makeStatus({
        lastRunAt: '2026-11-21T23:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: '07:30',
        },
        retryAt: '2026-11-22T09:00:00.000Z',
      }));
      const rSkipRetry = h.run({ event: SCHEDULE_EVENT, now: '2026-11-22T08:00:00.000Z' });
      assert.equal(rSkipRetry.askedThisRun, false);
    } finally {
      h.cleanup();
    }
  });

  it('does not accelerate retries below intervalS=14400 (4h) on server, maintenance, or answer errors', () => {
    const errorCases = [
      { name: 'server', response: { ok: false, stderr: '500 Internal Server Error', status: 1 } },
      { name: 'maintenance', response: { ok: false, stderr: 'Service in maintenance window', status: 1 } },
      { name: 'answer', response: { ok: true, text: 'Sorry I cannot output JSON right now.' } },
    ];

    for (const ec of errorCases) {
      const h = createHarness({
        settings: makeSettings({ intervalS: 14400 }),
        defaultAsk: ec.response,
      });
      try {
        const now = '2026-11-21T10:00:00.000Z';
        const res = h.run({ event: SCHEDULE_EVENT, now });
        assert.equal(res.end.failed, true);
        const retryAtMs = Date.parse(res.statusDoc.kins['kin-1'].retryAt);
        const delayS = (retryAtMs - Date.parse(now)) / 1000;
        assert.ok(
          delayS >= 14400,
          `${ec.name} error scheduled retry in ${delayS}s (< intervalS 14400s)`
        );
      } finally {
        h.cleanup();
      }
    }
  });
});

// ================================================================
// Suite 5 — Roleplay Scene Pacing Transitions
// ================================================================

describe('Suite 5 — Roleplay Scene Pacing Transitions', () => {
  it('tracks rapid scene transitions across consecutive 15-minute ticks', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
    });
    try {
      const scenes = [
        { at: '2026-11-21T18:00:00.000Z', location: 'in the bedroom', pose: 'standing by the mirror', action: 'getting dressed', outfit: 'red evening dress' },
        { at: '2026-11-21T18:15:00.000Z', location: 'in a taxi', pose: 'sitting by the window', action: 'looking at city lights', outfit: 'red evening dress, black coat' },
        { at: '2026-11-21T18:30:00.000Z', location: 'at the restaurant', pose: 'sitting at a corner table', action: 'reading the menu', outfit: 'red evening dress' },
      ];
      h.enqueueAsk(...scenes.map((s) => sceneJson(s)));

      for (const s of scenes) {
        const res = h.run({ event: SCHEDULE_EVENT, now: s.at });
        assert.equal(res.askedThisRun, true);
        const r = res.statusDoc.kins['kin-1'].reading;
        assert.equal(r.at, s.at);
        assert.ok(r.location.toLowerCase().includes(s.location.replace(/^in |^at /, '').trim()));
      }
    } finally {
      h.cleanup();
    }
  });

  it('respects slow steady scene interval without duplicate polling', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 7200 }),
      defaultAsk: sceneJson({ location: 'at the library', pose: 'sitting at a desk', action: 'studying' }),
    });
    try {
      const startMs = Date.parse('2026-11-21T09:00:00.000Z');
      let asks = 0;
      for (let i = 0; i < 17; i++) {
        // 4 hours inclusive: 09:00 .. 13:00
        const now = new Date(startMs + i * 900 * 1000).toISOString();
        const res = h.run({ event: SCHEDULE_EVENT, now });
        if (res.askedThisRun) asks++;
      }
      assert.equal(asks, 3, `expected asks at 09:00, 11:00, 13:00 only, got ${asks}`);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 6 — Panel UI (screen/app.js) Pacing Display
// ================================================================

describe('Suite 6 — Panel UI (screen/app.js) Pacing Display', () => {
  it('renders correct labels for all INTERVAL_STEPS (15 min .. 4 hours)', async () => {
    const labels = [
      [900, 'Every 15 min'],
      [1800, 'Every 30 min'],
      [2700, 'Every 45 min'],
      [3600, 'Every 1 hour'],
      [5400, 'Every 1.5 hours'],
      [7200, 'Every 2 hours'],
      [10800, 'Every 3 hours'],
      [14400, 'Every 4 hours'],
    ];

    for (const [intervalS, expected] of labels) {
      const ui = await createScreenHarness({
        settings: makeSettings({ intervalS }),
        status: makeStatus(),
      });
      const text = ui.getText();
      assert.ok(text.includes(expected), `expected UI to include "${expected}", got: ${text}`);
    }
  });

  it('renders stopped, paused, running next check time, and active sleep banner', async () => {
    const uiStopped = await createScreenHarness({
      settings: makeSettings({ autoState: 'stopped' }),
      status: makeStatus(),
    });
    assert.ok(uiStopped.getText().includes('Stopped. Press Start to update automatically.'));

    const uiPaused = await createScreenHarness({
      settings: makeSettings({ autoState: 'paused' }),
      status: makeStatus(),
    });
    assert.ok(uiPaused.getText().includes('Paused. Nothing is asked until you press Resume.'));

    const lastRunAt = '2026-11-21T14:00:00.000Z';
    const nextIso = '2026-11-21T14:30:00.000Z';
    const uiRunning = await createScreenHarness({
      nowIso: '2026-11-21T14:10:00.000Z',
      settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
      status: makeStatus({ lastRunAt }),
    });
    assert.ok(uiRunning.getText().includes(`Next automatic check around ${uiRunning.formatExpectedTime(nextIso)}.`));

    const uiSleep = await createScreenHarness({
      nowIso: '2026-11-21T23:30:00.000Z',
      settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
      status: makeStatus({
        lastRunAt: '2026-11-21T23:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: '07:30',
        },
      }),
    });
    assert.ok(uiSleep.getText().includes('Paused in scene while sleeping (until 07:30).'));
    assert.ok(uiSleep.getText().includes('Sleeping in scene — automatic updates paused until 07:30'));
  });

  it('renders formatRelative accurately for just now, minutes, hours, and days', async () => {
    const nowIso = '2026-11-25T12:00:00.000Z';
    const cases = [
      { at: '2026-11-25T11:59:30.000Z', expected: 'just now' },
      { at: '2026-11-25T11:45:00.000Z', expected: '15 min ago' },
      { at: '2026-11-25T11:00:00.000Z', expected: '1 hour ago' },
      { at: '2026-11-25T09:00:00.000Z', expected: '3 hours ago' },
      { at: '2026-11-24T12:00:00.000Z', expected: '1 day ago' },
      { at: '2026-11-22T12:00:00.000Z', expected: '3 days ago' },
    ];

    for (const c of cases) {
      const ui = await createScreenHarness({
        nowIso,
        settings: makeSettings(),
        status: makeStatus({
          lastRunAt: c.at,
          reading: {
            location: 'In the living room.',
            doing: 'Sitting.',
            outfit: 'Jeans.',
            at: c.at,
          },
        }),
      });
      assert.ok(ui.getText().includes(c.expected), `expected "${c.expected}" in UI text for at=${c.at}`);
    }
  });

  it('displays retryAt instead of lastRunAt + intervalS when backoff is active', async () => {
    const lastRunAt = '2026-11-21T14:00:00.000Z';
    const retryAt = '2026-11-21T15:00:00.000Z';
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T14:10:00.000Z',
      settings: makeSettings({ autoState: 'running', intervalS: 900 }),
      status: makeStatus({
        lastRunAt,
        retryAt,
        failures: 3,
        errorKind: 'server',
        error: '502 Bad Gateway',
      }),
    });
    const expectedTime = ui.formatExpectedTime(retryAt);
    const text = ui.getText();
    assert.ok(
      text.includes(`Next automatic check around ${expectedTime}.`),
      `expected UI to show retryAt (${expectedTime}), got: ${text}`
    );
  });

  it('does not keep showing expired sleep banner after sleep.until has passed', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-22T09:00:00.000Z',
      settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
      status: makeStatus({
        lastRunAt: '2026-11-21T23:00:00.000Z',
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: '07:30',
        },
      }),
    });
    const text = ui.getText();
    assert.ok(
      !text.includes('Paused in scene while sleeping'),
      `UI should not show expired sleep status line after 07:30Z (now is 09:00Z): ${text}`
    );
  });
});
