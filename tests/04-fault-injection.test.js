'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const { createHarness, createScreenHarness, sceneJson } = require('./helpers/runner');

const SCHEDULE_EVENT = { trigger: 'schedule' };
const READ_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'read' } };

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
          doing: 'Sitting on the sofa.',
          outfit: 'Wearing white shirt.',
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

function listClotheskinTempFiles() {
  return fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('clotheskin-') && f.endsWith('.json'));
}

// ================================================================
// Suite 1 — Storage Read & Write Fault Injection (main.js)
// ================================================================

describe('Suite 1 — Storage Read & Write Fault Injection', () => {
  it('baseline: files get settings.json 500 fails safely without touching settings or status', () => {
    const initialSettings = makeSettings();
    const initialStatus = makeStatus();
    const h = createHarness({
      settings: initialSettings,
      status: initialStatus,
      defaultAsk: sceneJson(),
    });
    try {
      h.setFileGetError({ 'settings.json': { status: 1, stderr: '500 Internal Server Error' } });
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      assert.equal(res.askedThisRun, false);
      assert.deepEqual(h.getSettings(), initialSettings);
      assert.deepEqual(h.getStatus(), initialStatus);
    } finally {
      h.cleanup();
    }
  });

  it('does not treat a 500 error containing "404" in trace text as missing status.json', () => {
    const initialStatus = {
      v: 1,
      kins: {
        'kin-1': makeStatus().kins['kin-1'],
        'kin-2': {
          ...makeStatus({}, 'kin-2').kins['kin-2'],
          name: 'Luna',
          reading: {
            location: 'At the library.',
            doing: 'Reading.',
            outfit: 'Cardigan.',
            at: '2026-11-21T08:00:00.000Z',
          },
        },
      },
    };
    const h = createHarness({
      kins: [{ id: 'kin-1', name: 'Clara' }, { id: 'kin-2', name: 'Luna' }],
      settings: makeSettings({ kinId: 'kin-1' }),
      status: initialStatus,
      defaultAsk: sceneJson({ location: 'in the park' }),
    });
    try {
      h.setFileGetError({
        'status.json': { status: 1, stderr: '500 Internal Server Error (trace 404)' },
      });
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(
        res.end.failed,
        true,
        `500 error mentioning trace 404 was misclassified as 404 Not Found and proceeded: "${res.end.message}"`
      );
      const saved = h.getStatus();
      assert.ok(saved.kins['kin-2'], 'kin-2 must not be wiped by false-positive 404 regex');
    } finally {
      h.cleanup();
    }
  });

  it('baseline: files get status.json failure inside saveKinEntry preserves prior status', () => {
    const initialStatus = makeStatus();
    const h = createHarness({
      settings: makeSettings(),
      status: initialStatus,
      defaultAsk: sceneJson({ location: 'at the beach' }),
    });
    try {
      // Initial read (call 0) succeeds; second read inside saveKinEntry (call 1) fails
      h.setFileGetError({
        'status.json': { status: 1, stderr: '500 Storage Timeout', afterCalls: 1 },
      });
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      assert.match(res.end.message, /status\.json/i);
      assert.deepEqual(h.getStatus(), initialStatus);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: files put status.json 500 preserves prior status and leaks zero tmp files', () => {
    const initialStatus = makeStatus();
    const beforeTmp = new Set(listClotheskinTempFiles());
    const h = createHarness({
      settings: makeSettings(),
      status: initialStatus,
      defaultAsk: sceneJson({ location: 'at the museum' }),
    });
    try {
      h.setFilePutError({ 'status.json': { status: 1, stderr: '500 Disk Full' } });
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      assert.deepEqual(h.getStatus(), initialStatus);
      const leaked = listClotheskinTempFiles().filter((f) => !beforeTmp.has(f));
      assert.deepEqual(leaked, [], `leaked temp files in os.tmpdir(): ${leaked.join(', ')}`);
    } finally {
      h.cleanup();
    }
  });

  it('reports persistence failure when both askKin (502) and saveKinEntry (500) fail', () => {
    const h = createHarness({
      settings: makeSettings(),
      status: makeStatus(),
      defaultAsk: { ok: false, stderr: '502 Bad Gateway', status: 1 },
    });
    try {
      h.setFilePutError({ 'status.json': { status: 1, stderr: '500 Write Failed' } });
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      assert.match(
        res.end.message,
        /save|persist|status\.json|write/i,
        `expected end.message to report that backoff/error state could not be saved, got: "${res.end.message}"`
      );
    } finally {
      h.cleanup();
    }
  });

  it('baseline: files put settings.json 500 on first run is non-fatal and leaks zero tmp files', () => {
    const beforeTmp = new Set(listClotheskinTempFiles());
    const h = createHarness({
      settings: makeSettings({ kinId: null }),
      defaultAsk: sceneJson({ location: 'at the bakery' }),
    });
    try {
      h.setFilePutError({ 'settings.json': { status: 1, stderr: '500 Settings Write Denied' } });
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      assert.equal(res.askedThisRun, true);
      assert.equal(res.statusDoc.kins['kin-1'].reading.location, 'At the bakery.');
      const leaked = listClotheskinTempFiles().filter((f) => !beforeTmp.has(f));
      assert.deepEqual(leaked, [], `leaked temp files in os.tmpdir(): ${leaked.join(', ')}`);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: concurrent write to kin-2 during kin-1 ask is preserved by saveKinEntry re-read', () => {
    const initialStatus = makeStatus();
    const concurrentStatus = {
      v: 1,
      kins: {
        ...initialStatus.kins,
        'kin-2': {
          name: 'Luna',
          reading: {
            location: 'In the studio.',
            doing: 'Painting.',
            outfit: 'Apron.',
            at: '2026-11-21T10:00:05.000Z',
          },
          lastRunAt: '2026-11-21T10:00:05.000Z',
          retryAt: null,
          failures: 0,
          serverFailures: 0,
          errorKind: null,
          error: null,
          sleep: null,
          sleptOn: null,
        },
      },
    };
    const h = createHarness({
      settings: makeSettings({ kinId: 'kin-1' }),
      status: initialStatus,
      defaultAsk: {
        ok: true,
        text: sceneJson({ location: 'in the garden' }),
        writeFileDuringAsk: { path: 'status.json', body: concurrentStatus },
      },
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      assert.equal(res.statusDoc.kins['kin-1'].reading.location, 'In the garden.');
      assert.equal(res.statusDoc.kins['kin-2'].reading.location, 'In the studio.');
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 2 — kin kins Roster & Discovery Fault Injection (main.js)
// ================================================================

describe('Suite 2 — kin kins Roster & Discovery Fault Injection', () => {
  it('does not permanently poison settings.kinId="default" on transient kin kins failure', () => {
    const h = createHarness({
      kins: [{ id: 'kin-1', name: 'Clara' }, { id: 'kin-2', name: 'Luna' }],
      settings: makeSettings({ kinId: null }),
      defaultAsk: sceneJson(),
    });
    try {
      // Run 1: kin kins fails transiently while settings.kinId is null
      h.setKinsError('500 Roster Unavailable\n');
      const r1 = h.run({
        event: { trigger: 'action', action: 'update_status', input: { op: 'read' } },
        now: '2026-11-21T10:00:00.000Z',
      });
      assert.equal(r1.end.failed, false);

      // Run 2: kin kins recovers with two real Kins
      h.setKinsError(null);
      const r2 = h.run({
        event: { trigger: 'action', action: 'update_status', input: { op: 'read' } },
        now: '2026-11-21T10:30:00.000Z',
      });
      assert.equal(r2.end.failed, false);
      assert.notEqual(
        r2.settings.kinId,
        'default',
        'transient kin kins failure permanently poisoned settings.kinId="default"'
      );
    } finally {
      h.cleanup();
    }
  });

  it('baseline: preserves existing Kin name and id when kin kins fails transiently', () => {
    const h = createHarness({
      settings: makeSettings({ kinId: 'kin-2' }),
      status: makeStatus({ name: 'Luna' }, 'kin-2'),
      defaultAsk: sceneJson({ location: 'at the rooftop' }),
    });
    try {
      h.setKinsError('503 Service Unavailable\n');
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      assert.equal(res.newCalls[0].kinId, 'kin-2');
      assert.equal(res.statusDoc.kins['kin-2'].name, 'Luna');
    } finally {
      h.cleanup();
    }
  });

  it('baseline: parses messy kin kins output cleanly (blank lines, tabs, multi-word names, missing name)', () => {
    const h = createHarness({
      settings: makeSettings({ kinId: 'k-multi' }),
      defaultAsk: sceneJson(),
    });
    try {
      fs.writeFileSync(
        `${h.dir}/kins.json`,
        JSON.stringify([
          { id: '', name: '' },
          { id: 'k-multi', name: 'Clara   da   Silva' },
          { id: 'k-solo', name: '' },
        ]),
        'utf8'
      );
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      assert.equal(res.statusDoc.kins['k-multi'].name, 'Clara da Silva');
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 3 — kin ask Process, Signal & Output Fault Injection
// ================================================================

describe('Suite 3 — kin ask Process, Signal & Output Fault Injection', () => {
  it('baseline: handles kin ask timeout (ETIMEDOUT, status=null) cleanly', () => {
    const h = createHarness({
      settings: makeSettings(),
      status: makeStatus(),
      defaultAsk: { ok: false, status: null, stderr: '', error: 'spawnSync ETIMEDOUT' },
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      const entry = res.statusDoc.kins['kin-1'];
      assert.equal(entry.errorKind, 'server');
      assert.equal(entry.failures, 1);
      assert.equal(entry.serverFailures, 1);
      assert.ok(entry.retryAt);
      assert.match(entry.error, /ETIMEDOUT/i);
      assert.equal(entry.reading.location, 'In the living room.');
    } finally {
      h.cleanup();
    }
  });

  it('baseline: handles kin ask killed by signal (SIGKILL, status=null, empty stderr)', () => {
    const h = createHarness({
      settings: makeSettings(),
      status: makeStatus(),
      defaultAsk: { ok: false, status: null, stderr: '', signal: 'SIGKILL' },
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      const entry = res.statusDoc.kins['kin-1'];
      assert.equal(entry.errorKind, 'server');
      assert.match(entry.error, /SIGKILL/);
      assert.equal(entry.reading.location, 'In the living room.');
    } finally {
      h.cleanup();
    }
  });

  it('baseline: handles kin ask exit 1 with empty stderr', () => {
    const h = createHarness({
      settings: makeSettings(),
      status: makeStatus(),
      defaultAsk: { ok: false, status: 1, stderr: '' },
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      const entry = res.statusDoc.kins['kin-1'];
      assert.match(entry.error, /exit 1/i);
      assert.equal(entry.reading.location, 'In the living room.');
    } finally {
      h.cleanup();
    }
  });

  it('baseline: handles kin ask exit 0 with whitespace-only stdout as answer error', () => {
    const h = createHarness({
      settings: makeSettings(),
      status: makeStatus(),
      defaultAsk: { ok: true, text: '   \n\t  ' },
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, true);
      const entry = res.statusDoc.kins['kin-1'];
      assert.equal(entry.errorKind, 'answer');
      assert.equal(entry.reading.location, 'In the living room.');
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 4 — Panel UI (screen/app.js) Bridge & Timeout Faults
// ================================================================

describe('Suite 4 — Panel UI (screen/app.js) Bridge & Timeout Faults', () => {
  it('surfaces error or reverts state when files.write settings.json returns ok=false', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      settings: makeSettings({ autoState: 'stopped', intervalS: 1800 }),
      status: makeStatus(),
      onPostMessage(msg, { deliverMessage }) {
        if (msg.kin === 'files.write' && msg.path === 'settings.json') {
          deliverMessage({ kin: 'files.write', path: 'settings.json', ok: false });
          return true;
        }
        return false;
      },
    });

    const startBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Start'
    )[0];
    assert.ok(startBtn, 'expected Start button');
    startBtn.dispatchEvent('click');
    await ui.flush();

    const text = ui.getText();
    const revertedToStopped = text.includes('Stopped. Press Start to update automatically.');
    const showsSaveError = /could not save|save failed|error|failed/i.test(text);
    assert.ok(
      revertedToStopped || showsSaveError,
      `files.write ok=false was silently ignored; UI still claims Running with no error: ${text.slice(0, 220)}`
    );
  });

  it('baseline: clears busy state and shows timeout notice when action never responds', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      settings: makeSettings(),
      status: makeStatus(),
      onPostMessage(msg) {
        if (msg.kin === 'action') return true; // never replies
        return false;
      },
    });

    const updateBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status')
    )[0];
    updateBtn.dispatchEvent('click');
    await ui.flush();
    assert.ok(ui.getText().includes('Reading scene…'));

    await ui.runTimeouts();
    assert.equal(ui.getText().includes('Reading scene…'), false);
    assert.ok(ui.getText().includes('Timed out waiting for Kindroid to finish the run.'));
  });

  it('baseline: clears busy state and shows fallback notice on action ok=false with empty summary', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      settings: makeSettings(),
      status: makeStatus(),
      onPostMessage(msg, { deliverMessage }) {
        if (msg.kin === 'action') {
          deliverMessage({ kin: 'action', ok: false, summary: '' });
          return true;
        }
        return false;
      },
    });

    const updateBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status')
    )[0];
    updateBtn.dispatchEvent('click');
    await ui.flush();
    assert.equal(ui.getText().includes('Reading scene…'), false);
    assert.ok(ui.getText().includes('Could not update right now'));
  });

  it('baseline: survives unanswered files.read retries during boot without crashing', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      onPostMessage(msg) {
        if (msg.kin === 'files.read') return true; // never replies
        return false;
      },
    });

    for (let i = 0; i < 9; i++) {
      await ui.runIntervals();
    }
    assert.ok(ui.getText().includes('Scene snapshot'));
    assert.ok(ui.getText().includes('Update status'));
  });

  it('baseline: survives corrupted JSON returned by host for settings.json and status.json', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      settings: '{broken',
      status: '{broken',
    });
    assert.ok(ui.getText().includes('Scene snapshot'));
    assert.ok(ui.getText().includes('Update status'));
  });

  it('baseline: standalone mode shows message and never gets stuck busy on Update status', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      standalone: true,
    });
    const updateBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status')
    )[0];
    updateBtn.dispatchEvent('click');
    await ui.flush();
    assert.equal(ui.getText().includes('Reading scene…'), false);
    assert.ok(ui.getText().includes('Open Clotheskin inside Kindroid Apps to update from your Kin.'));
  });

  it('baseline: boots and renders cleanly even when window.parent.postMessage throws SecurityError', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T10:00:00.000Z',
      throwOnPostMessage: true,
    });
    assert.ok(ui.getText().includes('Scene snapshot'));
    assert.ok(ui.getText().includes('Update status'));
  });
});
