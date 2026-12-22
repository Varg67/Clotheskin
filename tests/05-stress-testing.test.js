'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { REPO_ROOT, createHarness, createScreenHarness, sceneJson } = require('./helpers/runner');

const SCHEDULE_EVENT = { trigger: 'schedule' };
const READ_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'read' } };
const CLOCK_PRELOAD = path.join(__dirname, 'helpers', 'clock-preload.js');
const MOCK_KIN = path.join(__dirname, 'helpers', 'mock-kin.js');
const MAIN_JS = path.join(REPO_ROOT, 'main.js');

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
// Suite 1 — Regex / CPU Pathology & Large-Payload Stress (main.js)
// ================================================================

describe('Suite 1 — Regex / CPU Pathology & Large-Payload Stress', () => {
  it('extractJsonObject fallback does not exhibit catastrophic ReDoS on 350 leading spaces', () => {
    const evil = 'a\n' + ' '.repeat(350) + 'x';
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: true, text: evil },
    });
    try {
      const t0 = performance.now();
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      const elapsedMs = performance.now() - t0;
      assert.equal(res.end.failed, true);
      assert.ok(
        elapsedMs < 200,
        `ReDoS detected on 353-byte input: extractJsonObject took ${elapsedMs.toFixed(1)}ms (budget < 200ms)`
      );
    } finally {
      h.cleanup();
    }
  });

  it('baseline: handles JSON with 1,000 *accessory keys within 500ms and caps lengths', () => {
    const obj = {
      location: 'at the fashion show',
      pose: 'posing',
      action: 'smiling',
      outfit: 'black dress',
      makeup: '',
      sleeping: false,
      wake_at: '',
    };
    for (let i = 0; i < 1000; i++) {
      obj[`item_${i}_accessory`] = `ring_${i}`;
    }
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: true, text: JSON.stringify(obj) },
    });
    try {
      const t0 = performance.now();
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      const elapsedMs = performance.now() - t0;
      assert.equal(res.end.failed, false);
      assert.ok(elapsedMs < 500, `1,000 accessory keys took ${elapsedMs.toFixed(1)}ms (budget < 500ms)`);
      assert.ok(res.statusDoc.kins['kin-1'].reading.outfit.length <= 500);
      assert.ok(res.end.message.length <= 500);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: rejects 2 MB non-JSON payload cleanly within 500ms', () => {
    const huge = 'x'.repeat(2 * 1024 * 1024);
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: true, text: huge },
    });
    try {
      const t0 = performance.now();
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      const elapsedMs = performance.now() - t0;
      assert.equal(res.end.failed, true);
      assert.equal(res.statusDoc.kins['kin-1'].errorKind, 'answer');
      assert.ok(elapsedMs < 500, `2 MB payload took ${elapsedMs.toFixed(1)}ms (budget < 500ms)`);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 2 — Long-Horizon Endurance & Multi-Kin Scale
// ================================================================

describe('Suite 2 — Long-Horizon Endurance & Multi-Kin Scale', () => {
  it('baseline: survives 7-day endurance simulation (672 ticks) with bounded state and zero tmp leaks', () => {
    const beforeTmp = new Set(listClotheskinTempFiles());
    const h = createHarness({
      settings: makeSettings({ intervalS: 1800, tz: 'UTC' }),
    });
    try {
      const startMs = Date.parse('2026-11-21T00:00:00.000Z');
      const t0 = performance.now();
      for (let i = 0; i < 672; i++) {
        const nowDate = new Date(startMs + i * 900 * 1000);
        const hour = nowDate.getUTCHours();
        if (i % 53 === 7) {
          h.setDefaultAsk({ ok: false, stderr: '502 Bad Gateway', status: 1 });
        } else if (hour === 23) {
          h.setDefaultAsk(sceneJson({ location: 'in the bedroom', pose: 'sleeping', action: 'resting', sleeping: true, wake_at: '07:30' }));
        } else {
          h.setDefaultAsk(sceneJson({ location: hour < 12 ? 'in the kitchen' : 'in the studio', pose: 'standing', action: `working tick ${i}`, sleeping: false }));
        }
        const res = h.run({ event: SCHEDULE_EVENT, now: nowDate.toISOString() });
        assert.equal(res.status, 0);
        assert.ok(res.end !== null);
      }
      const elapsedMs = performance.now() - t0;
      const rawStatus = h.getRawFile('status.json');
      const leaked = listClotheskinTempFiles().filter((f) => !beforeTmp.has(f));

      assert.ok(elapsedMs < 8000, `672-tick simulation took ${elapsedMs.toFixed(1)}ms (budget < 8000ms)`);
      assert.ok(rawStatus && Buffer.byteLength(rawStatus, 'utf8') < 2048, `status.json grew to ${rawStatus && rawStatus.length} bytes`);
      assert.deepEqual(leaked, [], `leaked tmp files: ${leaked.join(', ')}`);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: caps failures and serverFailures at 99 over 150 consecutive 502 errors', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      defaultAsk: { ok: false, stderr: '502 Bad Gateway', status: 1 },
    });
    try {
      let now = '2026-11-21T00:00:00.000Z';
      let lastRes = null;
      for (let i = 0; i < 150; i++) {
        lastRes = h.run({ event: SCHEDULE_EVENT, now });
        assert.equal(lastRes.end.failed, true);
        now = lastRes.statusDoc.kins['kin-1'].retryAt;
      }
      const entry = lastRes.statusDoc.kins['kin-1'];
      assert.equal(entry.failures, 99);
      assert.equal(entry.serverFailures, 99);
      const rawStatus = h.getRawFile('status.json');
      assert.ok(Buffer.byteLength(rawStatus, 'utf8') < 2048);
    } finally {
      h.cleanup();
    }
  });

  it('baseline: handles 250-Kin roster in main.js (<500ms) and screen/app.js picker', async () => {
    const roster = [];
    const statusKins = {};
    for (let i = 0; i < 250; i++) {
      const id = `kin-${i}`;
      const name = `Companion ${i}`;
      roster.push({ id, name });
      statusKins[id] = {
        name,
        reading: {
          location: `Room ${i}.`,
          doing: 'Standing.',
          outfit: 'Casual.',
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
      };
    }

    const h = createHarness({
      kins: roster,
      settings: makeSettings({ kinId: 'kin-0' }),
      status: { v: 1, kins: statusKins },
      defaultAsk: sceneJson({ location: 'at the balcony' }),
    });
    try {
      const t0 = performance.now();
      const res = h.run({
        event: { trigger: 'action', action: 'update_status', input: { kin: 'kin-0', op: 'read' } },
        now: '2026-11-21T10:00:00.000Z',
      });
      const elapsedMs = performance.now() - t0;
      assert.equal(res.end.failed, false);
      assert.ok(elapsedMs < 500, `250-Kin update took ${elapsedMs.toFixed(1)}ms (budget < 500ms)`);
      assert.equal(Object.keys(res.statusDoc.kins).length, 250);
      assert.equal(res.statusDoc.kins['kin-0'].reading.location, 'At the balcony.');

      const ui = await createScreenHarness({
        kins: roster,
        settings: res.settings,
        status: res.statusDoc,
      });
      const switchBtn = ui.root.findAll(
        (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Switch Kin'
      )[0];
      assert.ok(switchBtn, 'expected Switch Kin button');
      switchBtn.dispatchEvent('click');
      await ui.flush();

      const picks = ui.findByClass('profile-pick');
      assert.equal(picks.length, 250, `expected 250 profile-pick buttons, got ${picks.length}`);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 3 — High-Frequency UI Bursts, Concurrency & Timer Leaks
// ================================================================

describe('Suite 3 — High-Frequency UI Bursts, Concurrency & Timer Leaks', () => {
  it('baseline: 100 rapid Update status clicks while busy only post 1 action message', async () => {
    const ui = await createScreenHarness({
      settings: makeSettings(),
      status: makeStatus(),
      onPostMessage(msg) {
        if (msg.kin === 'action') return true; // hold open
        return false;
      },
    });
    const updateBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status')
    )[0];
    assert.ok(updateBtn);
    for (let i = 0; i < 100; i++) {
      updateBtn.dispatchEvent('click');
    }
    await ui.flush();
    const actionMsgs = ui.posted.filter((m) => m && m.kin === 'action');
    assert.equal(actionMsgs.length, 1, `expected exactly 1 action message, got ${actionMsgs.length}`);
  });

  it('baseline: 200 rapid slider input events trigger 0 writes and 1 change triggers 1 write', async () => {
    const ui = await createScreenHarness({
      settings: makeSettings(),
      status: makeStatus(),
    });
    ui.writes.length = 0;

    const slider = ui.findById('auto-ruler');
    assert.ok(slider);
    slider.dispatchEvent('pointerdown');
    for (let i = 0; i < 200; i++) {
      slider.dispatchEvent('input', { target: { value: String(i % 8) } });
    }
    assert.equal(ui.writes.length, 0, `expected 0 writes during slider input burst, got ${ui.writes.length}`);

    slider.dispatchEvent('change', { target: { value: '3' } });
    await ui.flush();
    assert.equal(ui.writes.length, 1, `expected 1 write on slider change, got ${ui.writes.length}`);
  });

  it('does not leak 50 pending timeouts on rapid saveSettings burst when writes stall', async () => {
    const ui = await createScreenHarness({
      settings: makeSettings(),
      status: makeStatus(),
      onPostMessage(msg) {
        if (msg.kin === 'files.write' && msg.path === 'settings.json') return true; // stall replies
        return false;
      },
    });
    const select = ui.findById('theme-pick');
    assert.ok(select, 'expected #theme-pick select');
    for (let i = 0; i < 50; i++) {
      select.dispatchEvent('change', { target: { value: i % 2 === 0 ? 'sage' : 'warm' } });
    }
    await ui.flush();
    const { timeouts } = ui.getTimerCounts();
    assert.ok(
      timeouts <= 5,
      `timer leak detected: ${timeouts} pending setTimeout handles after 50 rapid saveSettings calls (expected <= 5)`
    );
  });

  it('does not deadlock S.busy=true when boot and action status.json reads overlap and time out', async () => {
    const ui = await createScreenHarness({
      settings: makeSettings(),
      status: makeStatus(),
      onPostMessage(msg, { deliverMessage }) {
        if (msg.kin === 'status.json') return false;
        if (msg.kin === 'files.read' && msg.path === 'status.json') {
          return true; // hold all status.json reads open
        }
        if (msg.kin === 'action') {
          deliverMessage({ kin: 'action', ok: true, summary: 'Done.' });
          return true;
        }
        return false;
      },
    });

    const updateBtn = ui.root.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status')
    )[0];
    assert.ok(updateBtn);
    updateBtn.dispatchEvent('click');
    await ui.flush();
    assert.ok(ui.getText().includes('Reading scene…'));

    // Advance requestFile retry timers 10 rounds so init()'s timer hits attempts >= 8
    // and deletes readCallbacks['status.json'], stranding triggerUpdate's timer2 forever
    for (let i = 0; i < 10; i++) {
      await ui.runIntervals();
    }
    assert.equal(
      ui.getText().includes('Reading scene…'),
      false,
      'permanent S.busy=true deadlock: overlapping boot and action requestFile("status.json") stranded triggerUpdate after retry limit'
    );
  });
});

// ================================================================
// Suite 4 — Parallel Subprocess Contention (main.js)
// ================================================================

describe('Suite 4 — Parallel Subprocess Contention', () => {
  it('baseline: 6 parallel real subprocesses exit 0 with zero tmp leaks', async () => {
    const beforeTmp = new Set(listClotheskinTempFiles());
    const harnesses = Array.from({ length: 6 }, (_, i) =>
      createHarness({
        kins: [{ id: `kin-${i}`, name: `Clara ${i}` }],
        settings: makeSettings({ kinId: `kin-${i}` }),
        defaultAsk: sceneJson({ location: `in room ${i}` }),
      })
    );

    try {
      const results = await Promise.all(
        harnesses.map(
          (h, i) =>
            new Promise((resolve, reject) => {
              const child = spawn(process.execPath, ['-r', CLOCK_PRELOAD, MAIN_JS], {
                cwd: REPO_ROOT,
                env: {
                  ...process.env,
                  KIN_BIN: MOCK_KIN,
                  MOCK_STATE_DIR: h.dir,
                  MOCK_NOW: '2026-11-21T10:00:00.000Z',
                },
                stdio: ['pipe', 'pipe', 'pipe'],
              });
              let stderr = '';
              child.stderr.on('data', (d) => { stderr += d.toString(); });
              child.on('error', reject);
              child.on('close', (code) => {
                const endsPath = path.join(h.dir, 'ends.jsonl');
                const endRaw = fs.existsSync(endsPath) ? fs.readFileSync(endsPath, 'utf8').trim() : '';
                const end = endRaw ? JSON.parse(endRaw.split('\n').pop()) : null;
                resolve({ i, code, stderr, end });
              });
              child.stdin.end(JSON.stringify(SCHEDULE_EVENT));
            })
        )
      );

      for (const r of results) {
        assert.equal(r.code, 0, `worker ${r.i} exited ${r.code}: ${r.stderr}`);
        assert.ok(r.end && r.end.failed === false, `worker ${r.i} end failed: ${JSON.stringify(r.end)}`);
      }
      const leaked = listClotheskinTempFiles().filter((f) => !beforeTmp.has(f));
      assert.deepEqual(leaked, [], `leaked tmp files after parallel run: ${leaked.join(', ')}`);
    } finally {
      for (const h of harnesses) h.cleanup();
    }
  });
});
