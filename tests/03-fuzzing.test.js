'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, createScreenHarness, sceneJson } = require('./helpers/runner');

const SCHEDULE_EVENT = { trigger: 'schedule' };
const READ_ACTION = { trigger: 'action', action: 'update_status', input: { kin: 'kin-1', op: 'read' } };
const INTERVAL_STEPS = [900, 1800, 2700, 3600, 5400, 7200, 10800, 14400];
const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const CONTROL_OR_ANSI_RE = /\x1b\[[0-9;]*[a-zA-Z]|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rand, arr) {
  return arr[Math.floor(rand() * arr.length)];
}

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

// ================================================================
// Suite 1 — Stdin, CLI & Encoding Fuzzing (main.js)
// ================================================================

describe('Suite 1 — Stdin, CLI & Encoding Fuzzing', () => {
  it('handles valid JSON primitives on stdin without crashing and always calls kin end', () => {
    const primitives = ['null', 'true', 'false', '123', '"hello"', '[]'];
    for (const raw of primitives) {
      const h = createHarness({ settings: makeSettings(), defaultAsk: sceneJson() });
      try {
        let res = null;
        let caught = null;
        try {
          res = h.run({ event: raw, now: '2026-11-21T10:00:00.000Z' });
        } catch (err) {
          caught = err;
        }
        assert.equal(caught, null, `stdin=${raw} threw uncaught error: ${caught && caught.message}`);
        assert.ok(res.end !== null, `stdin=${raw} exited without calling kin end`);
      } finally {
        h.cleanup();
      }
    }
  });

  it('handles hostile event.trigger object ({toString:null}) without crashing', () => {
    const h = createHarness({ settings: makeSettings(), defaultAsk: sceneJson() });
    try {
      let res = null;
      let caught = null;
      try {
        res = h.run({ event: '{"trigger":{"toString":null}}', now: '2026-11-21T10:00:00.000Z' });
      } catch (err) {
        caught = err;
      }
      assert.equal(caught, null, `hostile trigger crashed uncaught: ${caught && caught.message}`);
      assert.ok(res.end !== null, 'hostile trigger must still call kin end');
    } finally {
      h.cleanup();
    }
  });

  it('strips NUL byte (\\u0000) in kin ask output so real subprocess kin end succeeds', () => {
    const h = createHarness({
      subprocess: true,
      settings: makeSettings(),
      defaultAsk: JSON.stringify({
        location: 'in the \u0000 room',
        pose: 'sitting',
        action: 'reading',
        outfit: 'jeans',
        makeup: '',
        sleeping: false,
        wake_at: '',
      }),
    });
    try {
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.status, 0, `expected exit 0, got ${res.status}; stderr=${res.stderr}`);
      assert.ok(res.end !== null, `kin end was not called due to NUL byte; stderr=${res.stderr}`);
      assert.equal(res.end.failed, false);
    } finally {
      h.cleanup();
    }
  });

  it('does not split UTF-16 surrogate pairs when truncating long emoji fields', () => {
    const emojis = '👗'.repeat(300);
    const h = createHarness({
      settings: makeSettings(),
      defaultAsk: sceneJson({
        location: emojis,
        pose: emojis,
        action: emojis,
        outfit: emojis,
        makeup: '',
      }),
    });
    try {
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      const r = res.statusDoc.kins['kin-1'].reading;
      const broken = [];
      if (LONE_SURROGATE_RE.test(r.location)) broken.push('reading.location');
      if (LONE_SURROGATE_RE.test(r.doing)) broken.push('reading.doing');
      if (LONE_SURROGATE_RE.test(r.outfit)) broken.push('reading.outfit');
      if (LONE_SURROGATE_RE.test(res.end.message)) broken.push('end.message');
      assert.deepEqual(broken, [], `truncation produced lone UTF-16 surrogates in: ${broken.join(', ')}`);
    } finally {
      h.cleanup();
    }
  });

  it('strips ANSI escape sequences and C0 control characters from saved scene fields', () => {
    const h = createHarness({
      settings: makeSettings(),
      defaultAsk: sceneJson({
        location: '\x1b[31min the kitchen\x1b[0m',
        pose: 'standing\x07',
        action: 'pouring coffee\x08',
        outfit: '\x1b[1mblue jeans\x1b[0m',
      }),
    });
    try {
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      const r = res.statusDoc.kins['kin-1'].reading;
      const dirty = [];
      if (CONTROL_OR_ANSI_RE.test(r.location)) dirty.push(`location=${JSON.stringify(r.location)}`);
      if (CONTROL_OR_ANSI_RE.test(r.doing)) dirty.push(`doing=${JSON.stringify(r.doing)}`);
      if (CONTROL_OR_ANSI_RE.test(r.outfit)) dirty.push(`outfit=${JSON.stringify(r.outfit)}`);
      assert.deepEqual(dirty, [], `saved reading retained control/ANSI sequences: ${dirty.join(', ')}`);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 2 — LLM Response Parser Fuzzing (main.js)
// ================================================================

describe('Suite 2 — LLM Response Parser Fuzzing', () => {
  it('extracts valid JSON even when prose before/after contains stray braces', () => {
    const raw = 'Note {draft} -> {"location":"in the park","pose":"walking","action":"smiling","outfit":"jeans","makeup":"","sleeping":false,"wake_at":""}';
    const h = createHarness({
      settings: makeSettings(),
      defaultAsk: { ok: true, text: raw },
    });
    try {
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false, `failed to parse JSON with stray prose braces: ${res.end.message}`);
      assert.equal(res.statusDoc.kins['kin-1'].reading.location, 'In the park.');
    } finally {
      h.cleanup();
    }
  });

  it('extracts outfit items when outfit is a nested object ({top, bottom})', () => {
    const raw = JSON.stringify({
      location: 'in the bedroom',
      pose: 'standing',
      action: 'getting ready',
      outfit: { top: 'white shirt', bottom: 'dark jeans' },
      makeup: '',
      sleeping: false,
      wake_at: '',
    });
    const h = createHarness({
      settings: makeSettings(),
      defaultAsk: { ok: true, text: raw },
    });
    try {
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      const outfit = res.statusDoc.kins['kin-1'].reading.outfit;
      assert.ok(
        outfit.toLowerCase().includes('white shirt') && outfit.toLowerCase().includes('dark jeans'),
        `expected nested outfit object items to be captured, got: ${JSON.stringify(outfit)}`
      );
    } finally {
      h.cleanup();
    }
  });

  it('does not output duplicated "Wearing wearing." for bare prefix keyword outfit="wearing"', () => {
    const h = createHarness({
      settings: makeSettings(),
      defaultAsk: sceneJson({ outfit: 'wearing', makeup: '' }),
    });
    try {
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      const outfit = res.statusDoc.kins['kin-1'].reading.outfit;
      assert.notEqual(outfit, 'Wearing wearing.', `got duplicated prefix: ${outfit}`);
    } finally {
      h.cleanup();
    }
  });

  it('property fuzz: 150 seeded randomized kin ask responses preserve crash/output invariants', () => {
    const seed = 0xC107E519;
    const rand = mulberry32(seed);
    const nowIso = '2026-11-21T12:00:00.000Z';
    const nowMs = Date.parse(nowIso);
    const tokens = [
      '', '   ', 'null', 'none', 'N/A', 'in the kitchen', 'sitting', 'reading',
      'red dress', '👗🔥✨'.repeat(40), '\u202Ertl-override', 'a\r\nb\tc',
      'x\u0000y', 'line: value', 'Note: nope', 'sleeping on sofa', 'watching sleeping cat',
      '{"nested":true}', 'wearing', 'dressed in', '\x1b[31mred\x1b[0m', '😀'.repeat(180),
    ];
    const wakeSamples = ['', '07:30', '25:99', '-1:00', 'noon', '12:00', '00:00', '99:99', 123, null, false, {}];
    const sleepSamples = [false, true, 'true', 'false', 'yes', 'no', 'asleep', '', null, 1, 0, []];

    function genResponse() {
      const mode = Math.floor(rand() * 7);
      if (mode === 0) {
        return JSON.stringify({
          location: pick(rand, [pick(rand, tokens), [pick(rand, tokens)], { a: pick(rand, tokens) }, null, 42, true]),
          pose: pick(rand, [pick(rand, tokens), [pick(rand, tokens)], null, 0]),
          action: pick(rand, [pick(rand, tokens), false, { x: 1 }]),
          outfit: pick(rand, [pick(rand, tokens), [pick(rand, tokens), pick(rand, tokens)], { top: 'shirt' }]),
          makeup: pick(rand, [pick(rand, tokens), null, ['liner']]),
          sleeping: pick(rand, sleepSamples),
          wake_at: pick(rand, wakeSamples),
        });
      }
      if (mode === 1) {
        const inner = JSON.stringify({
          local: pick(rand, tokens),
          postura: pick(rand, tokens),
          acao: pick(rand, tokens),
          roupa: pick(rand, tokens),
          maquiagem: pick(rand, tokens),
        });
        return `\`\`\`json\n${inner}\n\`\`\``;
      }
      if (mode === 2) {
        return `[{"location":"${pick(rand, tokens).replace(/"/g, '')}","sleeping":${rand() > 0.5}}]`;
      }
      if (mode === 3) {
        return JSON.stringify(pick(rand, [null, true, false, 0, 12345, 'plain text', [], {}, { a: { b: { c: 1 } } }]));
      }
      if (mode === 4) {
        return `prefix {stray} ${JSON.stringify({ location: 'cafe', pose: 'sitting', outfit: 'coat' })} suffix`;
      }
      if (mode === 5) {
        return `${pick(rand, ['location', 'pose', 'Note', 'Error', 'foo_bar'])}: ${pick(rand, tokens)}\n${pick(rand, ['outfit', 'sleep'])}: ${pick(rand, tokens)}`;
      }
      return pick(rand, ['', '{', '}', '{{}}', '"\x00"', '   \n\t  ', '{{{bad json', pick(rand, tokens)]);
    }

    const violations = [];
    for (let i = 0; i < 150; i++) {
      const payload = genResponse();
      const h = createHarness({
        settings: makeSettings({ intervalS: 900 }),
        defaultAsk: { ok: true, text: payload },
      });
      try {
        let res;
        try {
          res = h.run({ event: READ_ACTION, now: nowIso });
        } catch (err) {
          violations.push({ i, kind: 'crash', error: err.message, payload: payload.slice(0, 80) });
          continue;
        }
        if (!res.end) {
          violations.push({ i, kind: 'missing-end', payload: payload.slice(0, 80) });
          continue;
        }
        if (res.end.message.length > 500) {
          violations.push({ i, kind: 'end-too-long', len: res.end.message.length });
        }
        if (/[\r\n\t\x00]/.test(res.end.message)) {
          violations.push({ i, kind: 'end-bad-chars', msg: JSON.stringify(res.end.message.slice(0, 80)) });
        }
        if (!res.end.failed) {
          const entry = res.statusDoc && res.statusDoc.kins && res.statusDoc.kins['kin-1'];
          const r = entry && entry.reading;
          if (!r || !r.location || !r.doing || !r.outfit) {
            violations.push({ i, kind: 'empty-reading', reading: r });
          } else if (Number.isNaN(Date.parse(r.at))) {
            violations.push({ i, kind: 'invalid-reading-at', at: r.at });
          }
          if (entry && entry.sleep !== null) {
            const untilMs = Date.parse(entry.sleep.until);
            const diffMs = untilMs - nowMs;
            if (!Number.isFinite(untilMs) || diffMs < 30 * 60 * 1000 || diffMs > 12 * 3600 * 1000) {
              violations.push({ i, kind: 'bad-sleep-bounds', sleep: entry.sleep, diffMs });
            }
          }
        }
      } finally {
        h.cleanup();
      }
    }

    assert.equal(
      violations.length,
      0,
      `seed=0x${seed.toString(16)} found ${violations.length} violations; sample=${JSON.stringify(violations.slice(0, 5))}`
    );
  });
});

// ================================================================
// Suite 3 — Prototype Pollution & Object.prototype Key Fuzzing
// ================================================================

describe('Suite 3 — Prototype Pollution & Object.prototype Key Fuzzing', () => {
  it('ignores __proto__ key in status.json without altering kins prototype', () => {
    const h = createHarness({
      settings: makeSettings({ kinId: 'kin-1' }),
      defaultAsk: sceneJson({ location: 'in the garden' }),
    });
    try {
      h.setRawFile(
        'status.json',
        '{"v":1,"kins":{"__proto__":{"name":"polluted","reading":{"location":"Evil."}}}}'
      );
      const res = h.run({ event: READ_ACTION, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(res.end.failed, false);
      const rawSaved = h.getRawFile('status.json');
      assert.equal(
        rawSaved.includes('polluted'),
        false,
        `__proto__ payload leaked into saved status.json: ${rawSaved}`
      );
      assert.equal(Object.getPrototypeOf(res.statusDoc.kins), Object.prototype);
      assert.equal(res.statusDoc.kins.name, undefined);
    } finally {
      h.cleanup();
    }
  });

  it('handles Object.prototype keys ("toString", "constructor") as kinId in main.js', () => {
    for (const badId of ['toString', 'constructor']) {
      const h = createHarness({
        kins: [{ id: badId, name: 'Clara' }],
        settings: makeSettings({ kinId: badId }),
        defaultAsk: sceneJson({ location: 'in the attic' }),
      });
      try {
        const res = h.run({
          event: { trigger: 'action', action: 'update_status', input: { kin: badId, op: 'read' } },
          now: '2026-11-21T10:00:00.000Z',
        });
        assert.equal(res.end.failed, false, `kinId=${badId} failed: ${res.end.message}`);
        assert.equal(Object.prototype.hasOwnProperty.call(res.statusDoc.kins, badId), true);
        assert.equal(res.statusDoc.kins[badId].reading.location, 'In the attic.');
      } finally {
        h.cleanup();
      }
    }
  });

  it('screen/app.js allKnownKins() includes Kins with id="toString" or "constructor"', async () => {
    for (const badId of ['toString', 'constructor']) {
      const ui = await createScreenHarness({
        kins: [{ id: badId, name: 'Clara' }],
        settings: makeSettings({ kinId: badId }),
        status: { v: 1, kins: {} },
      });
      assert.ok(
        ui.getText().includes('Clara'),
        `allKnownKins() dropped Kin with id="${badId}": ${ui.getText().slice(0, 120)}`
      );
    }
  });

  it('screen/app.js postMessage ignores path="toString" / "constructor" without TypeError', async () => {
    const ui = await createScreenHarness({
      settings: makeSettings(),
      status: makeStatus(),
    });
    const errors = [];
    for (const msg of [
      { kin: 'files.read', path: 'toString', body: 'x' },
      { kin: 'files.write', path: 'constructor', ok: true },
      { kin: 'files.read', path: 'valueOf', body: 'y' },
      { kin: 'files.write', path: 'hasOwnProperty', ok: false },
    ]) {
      try {
        ui.deliverMessage(msg);
      } catch (err) {
        errors.push({ path: msg.path, error: `${err.name}: ${err.message}` });
      }
    }
    assert.deepEqual(errors, [], `prototype path lookup threw uncaught errors: ${JSON.stringify(errors)}`);
  });
});

// ================================================================
// Suite 4 — Storage Schema & Invalid Date Fuzzing
// ================================================================

describe('Suite 4 — Storage Schema & Invalid Date Fuzzing', () => {
  it('invalid sleep.until="garbage" does not bypass active future retryAt backoff', () => {
    const h = createHarness({
      settings: makeSettings({ intervalS: 900 }),
      status: makeStatus({
        lastRunAt: '2026-11-21T09:00:00.000Z',
        retryAt: '2026-11-21T11:00:00.000Z',
        failures: 3,
        sleep: { wakeAt: 'garbage', until: 'garbage', label: '' },
      }),
      defaultAsk: sceneJson(),
    });
    try {
      const res = h.run({ event: SCHEDULE_EVENT, now: '2026-11-21T10:00:00.000Z' });
      assert.equal(
        res.askedThisRun,
        false,
        `garbage sleep.until bypassed future retryAt (11:00Z) at 10:00Z and ran ask`
      );
    } finally {
      h.cleanup();
    }
  });

  it('screen/app.js does not throw RangeError on lastRunAt="not-a-date" when running', async () => {
    let caught = null;
    const onUnhandled = (err) => {
      if (!caught) caught = err;
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      await createScreenHarness({
        nowIso: '2026-11-21T10:00:00.000Z',
        settings: makeSettings({ autoState: 'running', intervalS: 1800 }),
        status: makeStatus({ lastRunAt: 'not-a-date' }),
      });
      await new Promise((r) => setImmediate(r));
    } catch (err) {
      caught = err;
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
    assert.equal(
      caught,
      null,
      `screen/app.js threw on invalid lastRunAt: ${caught && `${caught.name}: ${caught.message}`}`
    );
  });

  it('property fuzz: 80 seeded randomized settings/status/stdin JSON combos never crash main.js', () => {
    const seed = 0xF02257A7;
    const rand = mulberry32(seed);
    const badDates = [null, '', 'not-a-date', '2026-99-99', 1234567890, -1, 1e20, {}, []];
    const badVals = [null, undefined, true, false, 0, -999, 1e12, '', 'bad', [], {}, { toString: null }];

    const violations = [];
    for (let i = 0; i < 80; i++) {
      const h = createHarness({ defaultAsk: sceneJson() });
      try {
        const settingsPayload = rand() < 0.2
          ? JSON.stringify(pick(rand, [null, true, 42, 'str', []]))
          : JSON.stringify({
              v: pick(rand, badVals),
              kinId: pick(rand, ['kin-1', '', '   ', null, 123, 'x'.repeat(300), 'toString']),
              autoState: pick(rand, ['running', 'paused', 'stopped', 'bogus', null, 1]),
              intervalS: pick(rand, [...INTERVAL_STEPS, ...badVals]),
              tz: pick(rand, ['UTC', 'Invalid/Zone', 'America/Sao_Paulo', null, '', 123]),
              theme: pick(rand, ['warm', 'sage', 'dark', null]),
              stoppedAt: pick(rand, badDates),
            });

        const statusPayload = rand() < 0.2
          ? JSON.stringify(pick(rand, [null, false, 99, 'oops', []]))
          : JSON.stringify({
              v: pick(rand, [1, 2, null, '1']),
              kins: rand() < 0.15
                ? pick(rand, [null, [], 'str', 123])
                : {
                    'kin-1': pick(rand, [
                      null,
                      'bad',
                      [],
                      {
                        name: pick(rand, badVals),
                        reading: pick(rand, [null, 'bad', {}, { location: pick(rand, badVals), at: pick(rand, badDates) }]),
                        lastRunAt: pick(rand, badDates),
                        retryAt: pick(rand, badDates),
                        failures: pick(rand, badVals),
                        serverFailures: pick(rand, badVals),
                        errorKind: pick(rand, ['server', 'maintenance', 'answer', 'other', null]),
                        error: pick(rand, badVals),
                        sleep: pick(rand, [null, 'bad', {}, { wakeAt: pick(rand, badDates), until: pick(rand, badDates), label: pick(rand, badVals) }]),
                        sleptOn: pick(rand, badVals),
                      },
                    ]),
                  },
            });

        const eventPayload = JSON.stringify(pick(rand, [
          SCHEDULE_EVENT,
          READ_ACTION,
          { trigger: pick(rand, ['schedule', 'action', 'unknown', null, 123, {}]), action: pick(rand, ['update_status', 'other', null]), input: pick(rand, [null, 'str', [], { kin: pick(rand, badVals), op: pick(rand, ['read', 'wake', 'bad', null]) }]) },
          null,
          [],
          'str',
        ]));

        h.setRawFile('settings.json', settingsPayload);
        h.setRawFile('status.json', statusPayload);

        let res;
        try {
          res = h.run({ event: eventPayload, now: '2026-11-21T12:00:00.000Z' });
        } catch (err) {
          violations.push({ i, kind: 'crash', error: err.message });
          continue;
        }
        if (!res.end) {
          violations.push({ i, kind: 'missing-end' });
          continue;
        }
        const rawAfter = h.getRawFile('settings.json');
        const settingsRewritten = rawAfter !== settingsPayload;
        const savedSettings = settingsRewritten ? res.settings : null;
        if (savedSettings) {
          if (!INTERVAL_STEPS.includes(savedSettings.intervalS)) {
            violations.push({ i, kind: 'bad-intervalS', val: savedSettings.intervalS });
          }
          if (!['running', 'paused', 'stopped'].includes(savedSettings.autoState)) {
            violations.push({ i, kind: 'bad-autoState', val: savedSettings.autoState });
          }
          if (!['warm', 'sage'].includes(savedSettings.theme)) {
            violations.push({ i, kind: 'bad-theme', val: savedSettings.theme });
          }
        }
      } finally {
        h.cleanup();
      }
    }

    assert.equal(
      violations.length,
      0,
      `seed=0x${seed.toString(16)} found ${violations.length} violations; sample=${JSON.stringify(violations.slice(0, 5))}`
    );
  });
});

// ================================================================
// Suite 5 — Panel UI (screen/app.js) PostMessage & XSS Fuzzing
// ================================================================

describe('Suite 5 — Panel UI (screen/app.js) PostMessage & XSS Fuzzing', () => {
  it('baseline: renders XSS payloads strictly as text without creating SCRIPT or IMG elements', async () => {
    const xss = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T12:00:00.000Z',
      kins: [{ id: 'kin-1', name: xss }],
      settings: makeSettings(),
      status: makeStatus({
        name: xss,
        reading: {
          location: xss,
          doing: xss,
          outfit: xss,
          at: '2026-11-21T11:55:00.000Z',
        },
        error: xss,
        sleep: {
          wakeAt: '2026-11-22T07:30:00.000Z',
          until: '2026-11-22T07:30:00.000Z',
          label: xss,
        },
      }),
    });

    const dangerous = ui.root.findAll((el) => el.tagName === 'SCRIPT' || el.tagName === 'IMG');
    assert.equal(dangerous.length, 0, `found dangerous DOM nodes: ${dangerous.map((d) => d.tagName).join(',')}`);
    assert.ok(ui.getText().includes(xss));
  });

  it('property fuzz: 60 seeded malformed postMessage frames never crash screen/app.js', async () => {
    const seed = 0xD0DF0221;
    const rand = mulberry32(seed);
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T12:00:00.000Z',
      settings: makeSettings(),
      status: makeStatus(),
    });

    const errors = [];
    for (let i = 0; i < 60; i++) {
      const mode = Math.floor(rand() * 6);
      let frame;
      if (mode === 0) frame = pick(rand, [null, undefined, true, false, 0, 123, 'str', [], {}]);
      else if (mode === 1) frame = { kin: pick(rand, [null, 123, {}, 'unknown', 'kins', 'files.read', 'files.write', 'action']) };
      else if (mode === 2) frame = { kin: 'kins', kins: pick(rand, [null, 'bad', [null, {}, { id: 123 }, { id: 'k1', name: '  ' }, { id: 'toString', name: 'Clara' }]]), current: pick(rand, [null, 123, '  ', 'k1']) };
      else if (mode === 3) frame = { kin: 'files.read', path: pick(rand, ['settings.json', 'status.json', 'other', null, 123, 'toString']), body: pick(rand, [null, '{bad', {}, [], 42, '{"kins":null}']) };
      else if (mode === 4) frame = { kin: 'files.write', path: pick(rand, ['settings.json', 'status.json', 'constructor', null]), ok: pick(rand, [true, false, null, 'yes']) };
      else frame = { kin: 'action', ok: pick(rand, [true, false, null]), summary: pick(rand, [null, 123, 'ok', '<b>x</b>']) };

      try {
        ui.deliverMessage(frame);
        await ui.flush(2);
      } catch (err) {
        errors.push({ i, frame, error: `${err.name}: ${err.message}` });
      }
      const txt = ui.getText();
      if (!txt || !txt.trim()) {
        errors.push({ i, frame, error: 'rendered empty #app' });
      }
    }

    assert.equal(
      errors.length,
      0,
      `seed=0x${seed.toString(16)} found ${errors.length} UI fuzz failures; sample=${JSON.stringify(errors.slice(0, 5))}`
    );
  });
});
