'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHarness } = require('./helpers/runner');

const TELEMETRY_PATH = '/home/ariel/.gemini/antigravity/brain/c201a00e-b66e-49db-a705-5cd55170054b/scratch/blind_year_telemetry.json';
const SCHEDULE_EVENT = { trigger: 'schedule' };
const TOTAL_TICKS = 365 * 96; // 35,040 ticks (15-min intervals across full 2026)
const START_MS = Date.parse('2026-01-01T00:00:00.000Z');
const BRT_OFFSET_MS = -3 * 3600 * 1000; // America/Sao_Paulo (no DST in 2026)

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function listClotheskinTempFiles() {
  return fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('clotheskin-') && f.endsWith('.json'));
}

function seasonForMonth(month0) {
  // Southern Hemisphere (Brazil)
  if (month0 === 11 || month0 <= 1) return { name: 'summer', outfit: 'linen tank top, cotton shorts and sandals' };
  if (month0 >= 2 && month0 <= 4) return { name: 'autumn', outfit: 'light cardigan, white tee and dark jeans' };
  if (month0 >= 5 && month0 <= 7) return { name: 'winter', outfit: 'wool sweater, vintage leather jacket, jeans and boots' };
  return { name: 'spring', outfit: 'floral midi dress and white sneakers' };
}

function getBrtParts(utcMs) {
  const d = new Date(utcMs + BRT_OFFSET_MS);
  return {
    dayIndex: Math.floor((utcMs + BRT_OFFSET_MS) / (24 * 3600 * 1000)),
    dow: d.getUTCDay(),
    hour: d.getUTCHours(),
    min: d.getUTCMinutes(),
    month: d.getUTCMonth(),
  };
}

function runYearSimulation() {
  const rand = mulberry32(0x2026B11D);
  const beforeTmp = new Set(listClotheskinTempFiles());

  // Pre-schedule blind daily traits (independent of Clotheskin state!)
  const napDays = new Set();
  const sleepInDays = new Set();
  const maintWindows = new Set(); // day indexes with a 3h maintenance outage
  const trace404Injected = { done: false };
  for (let d = 0; d < 366; d++) {
    if (rand() < 0.15) napDays.add(d);
    if (rand() < 0.10) sleepInDays.add(d);
    if (rand() < 0.025) maintWindows.add(d);
  }

  let currentContext = {
    expectedSleep: false,
    expectedNap: false,
    expectedWakeHour: 7,
    expectedWakeMin: 30,
    style: 'normal',
    poisonedAttempt: false,
    accentedAttempt: false,
    firstPersonAttempt: false,
    strayBraceAttempt: false,
    awakeTrapAttempt: false,
  };

  const telemetry = {
    seed: '0x2026B11D',
    tz: 'America/Sao_Paulo',
    intervalS: 1800,
    totalTicks: TOTAL_TICKS,
    totalAsks: 0,
    totalFailures: 0,
    networkErrors: 0,
    timeouts: 0,
    maintenanceErrors: 0,
    storageErrors: 0,
    elapsedMs: 0,
    maxStatusBytes: 0,
    leakedTempFiles: 0,
    uncaughtCrashes: 0,
    missingEndCalls: 0,
    timezoneMisalignedWakes: 0,
    shortNapTwelveHourLocks: 0,
    expiredSleepStormAsks: 0,
    falsePositiveSleepLocks: 0,
    poisonedSnapshotWipes: 0,
    accentedKeyDrops: 0,
    firstPersonDuplications: 0,
    strayBraceParseFailures: 0,
  };

  // Blind persona generator: ONLY receives { at } — zero knowledge of Clotheskin state!
  function blindMarinaAsk({ at }) {
    const utcMs = Date.parse(at);
    const { dayIndex, dow, hour, min, month } = getBrtParts(utcMs);
    const isWeekend = dow === 0 || dow === 6;
    const season = seasonForMonth(month);
    const wakeHour = isWeekend ? 9 : 7;
    const wakeMin = isWeekend ? 0 : 30;
    const wakeStr = `${String(wakeHour).padStart(2, '0')}:${String(wakeMin).padStart(2, '0')}`;
    const sleepingIn = sleepInDays.has(dayIndex) && hour >= wakeHour && (hour < wakeHour + 2);

    currentContext = {
      expectedSleep: false,
      expectedNap: false,
      expectedWakeHour: wakeHour,
      expectedWakeMin: wakeMin,
      style: 'normal',
      poisonedAttempt: false,
      accentedAttempt: false,
      firstPersonAttempt: false,
      strayBraceAttempt: false,
      awakeTrapAttempt: false,
    };

    // Simulated connection / maintenance / timeout chaos
    if (maintWindows.has(dayIndex) && hour >= 3 && hour < 6) {
      telemetry.maintenanceErrors++;
      return { ok: false, status: 1, stderr: 'Service in maintenance window' };
    }
    const chaos = rand();
    if (chaos < 0.012) {
      telemetry.networkErrors++;
      return { ok: false, status: 1, stderr: '502 Bad Gateway' };
    }
    if (chaos < 0.018) {
      telemetry.timeouts++;
      return { ok: false, status: null, stderr: '', error: 'spawnSync ETIMEDOUT' };
    }
    if (chaos < 0.022) {
      telemetry.networkErrors++;
      return { ok: false, status: 1, stderr: '503 Service Unavailable' };
    }

    // Scene selection from pure BRT clock + season
    let scene;
    if (hour >= 23 || hour < wakeHour || (hour === wakeHour && min < wakeMin) || sleepingIn) {
      currentContext.expectedSleep = true;
      scene = {
        location: 'in the bedroom',
        pose: 'lying under the blanket',
        action: sleepingIn ? 'still sleeping in' : 'sleeping peacefully',
        outfit: 'cotton pajamas',
        makeup: '',
        sleeping: true,
        wake_at: sleepingIn ? '10:00' : wakeStr,
      };
    } else if (napDays.has(dayIndex) && hour === 14 && min < 15) {
      currentContext.expectedSleep = true;
      currentContext.expectedNap = true;
      scene = {
        location: 'in the living room',
        pose: 'curled up on the sofa',
        action: 'taking a quick nap',
        outfit: season.outfit,
        makeup: '',
        sleeping: true,
        wake_at: '14:15',
      };
    } else if (hour >= 9 && hour < 17) {
      scene = {
        location: isWeekend ? 'at the park' : 'at the architecture studio',
        pose: isWeekend ? 'walking along the path' : 'sitting at the desk',
        action: isWeekend ? 'enjoying the afternoon' : 'sketching blueprints',
        outfit: season.outfit,
        makeup: isWeekend ? 'light lip gloss' : 'subtle eyeliner',
        sleeping: false,
        wake_at: '',
      };
    } else {
      // Occasional awake trap phrases (real chat ambiguity)
      const trapRoll = rand();
      if (trapRoll < 0.03) {
        currentContext.awakeTrapAttempt = true;
        scene = {
          location: 'in the living room',
          pose: 'sitting on the rug',
          action: trapRoll < 0.015 ? 'watching the sleeping cat' : 'just woke up from napping',
          outfit: season.outfit,
          makeup: '',
          sleeping: false,
          wake_at: '',
        };
      } else {
        scene = {
          location: hour < 9 ? 'in the kitchen' : 'in the living room',
          pose: hour < 9 ? 'standing by the counter' : 'sitting on the sofa',
          action: hour < 9 ? 'making strong coffee' : 'reading a novel',
          outfit: season.outfit,
          makeup: '',
          sleeping: false,
          wake_at: '',
        };
      }
    }

    // Realistic LLM output quirks
    const quirk = rand();
    if (quirk < 0.004) {
      currentContext.poisonedAttempt = true;
      return { ok: true, text: 'Note: I got distracted in the chat right now.' };
    }
    if (quirk < 0.008) {
      return { ok: true, text: '   ' };
    }
    if (quirk < 0.025 && !scene.sleeping) {
      currentContext.strayBraceAttempt = true;
      return { ok: true, text: `Scene {updated} -> ${JSON.stringify(scene)}` };
    }
    if (quirk < 0.055 && !scene.sleeping) {
      currentContext.accentedAttempt = true;
      return {
        ok: true,
        text: JSON.stringify({
          'localização': scene.location,
          'posição': scene.pose,
          'ação': scene.action,
          roupa: scene.outfit,
          maquiagem: scene.makeup,
          sleeping: false,
          wake_at: '',
        }),
      };
    }
    if (quirk < 0.095 && !scene.sleeping) {
      currentContext.firstPersonAttempt = true;
      return {
        ok: true,
        text: JSON.stringify({
          ...scene,
          outfit: `I'm wearing ${scene.outfit}`,
        }),
      };
    }
    if (quirk < 0.16) {
      return { ok: true, text: '```json\n' + JSON.stringify(scene) + '\n```' };
    }
    return { ok: true, text: JSON.stringify(scene) };
  }

  const h = createHarness({
    kins: [{ id: 'marina', name: 'Marina' }],
    settings: {
      v: 1,
      kinId: 'marina',
      autoState: 'running',
      intervalS: 1800,
      tz: 'America/Sao_Paulo',
      theme: 'warm',
      stoppedAt: null,
    },
    onAsk: blindMarinaAsk,
    inMemoryLogs: true,
  });

  const t0 = performance.now();
  let lastAskMs = null;
  let lastSleepUntilMs = null;
  let lastReadingValid = false;

  try {
    for (let i = 0; i < TOTAL_TICKS; i++) {
      const nowMs = START_MS + i * 900 * 1000;
      const nowIso = new Date(nowMs).toISOString();

      // Inject rare transient storage error once (including trace 404 case)
      if (!trace404Injected.done && i === 10000) {
        trace404Injected.done = true;
        telemetry.storageErrors++;
        h.setFileGetError({ 'status.json': { status: 1, stderr: '500 Internal Server Error (trace 404)' } });
      } else if (i === 10001) {
        h.setFileGetError(null);
      }

      let res;
      try {
        res = h.run({ event: SCHEDULE_EVENT, now: nowIso });
      } catch {
        telemetry.uncaughtCrashes++;
        continue;
      }

      if (!res.end) {
        telemetry.missingEndCalls++;
        continue;
      }

      if (res.askedThisRun) {
        telemetry.totalAsks++;
        if (lastSleepUntilMs !== null && lastAskMs !== null && nowMs >= lastSleepUntilMs && (nowMs - lastAskMs) <= 900 * 1000) {
          telemetry.expiredSleepStormAsks++;
        }
        lastAskMs = nowMs;

        const entry = res.statusDoc && res.statusDoc.kins && res.statusDoc.kins.marina;
        if (res.end.failed) {
          telemetry.totalFailures++;
          if (currentContext.strayBraceAttempt) telemetry.strayBraceParseFailures++;
        } else if (entry && entry.reading) {
          const r = entry.reading;
          const isPlaceholder = r.location === 'Location not mentioned in recent chat.';
          if (currentContext.poisonedAttempt && lastReadingValid && isPlaceholder) {
            telemetry.poisonedSnapshotWipes++;
          }
          if (currentContext.accentedAttempt && isPlaceholder) {
            telemetry.accentedKeyDrops++;
          }
          if (currentContext.firstPersonAttempt && /Wearing I'm wearing/i.test(r.outfit)) {
            telemetry.firstPersonDuplications++;
          }
          if (!isPlaceholder) lastReadingValid = true;

          if (currentContext.awakeTrapAttempt && entry.sleep !== null) {
            telemetry.falsePositiveSleepLocks++;
          }

          if (entry.sleep && entry.sleep.until) {
            const untilMs = Date.parse(entry.sleep.until);
            const durH = (untilMs - nowMs) / (3600 * 1000);
            const wakeLocal = getBrtParts(untilMs);
            if (currentContext.expectedNap && durH >= 11.5) {
              telemetry.shortNapTwelveHourLocks++;
            } else if (currentContext.expectedSleep && !currentContext.expectedNap && wakeLocal.hour < 7 && getBrtParts(nowMs).hour >= 22) {
              telemetry.timezoneMisalignedWakes++;
            }
            lastSleepUntilMs = untilMs;
          } else {
            lastSleepUntilMs = null;
          }
        }
      }

      if (i % 96 === 95) {
        const raw = h.getRawFile('status.json');
        if (raw) {
          const sz = Buffer.byteLength(raw, 'utf8');
          if (sz > telemetry.maxStatusBytes) telemetry.maxStatusBytes = sz;
        }
      }
    }

    telemetry.elapsedMs = Math.round(performance.now() - t0);
    telemetry.leakedTempFiles = listClotheskinTempFiles().filter((f) => !beforeTmp.has(f)).length;
  } finally {
    h.cleanup();
  }

  fs.mkdirSync(path.dirname(TELEMETRY_PATH), { recursive: true });
  fs.writeFileSync(TELEMETRY_PATH, JSON.stringify(telemetry, null, 2), 'utf8');
  return telemetry;
}

const YEAR_TELEMETRY = runYearSimulation();

describe('Test #10 — 1-Year Hybrid Blind Test (Camada 1: 35,040 ticks)', () => {
  it('baseline: survives full 365-day simulation with zero crashes, bounded status.json, and zero tmp leaks', () => {
    assert.equal(YEAR_TELEMETRY.uncaughtCrashes, 0);
    assert.equal(YEAR_TELEMETRY.missingEndCalls, 0);
    assert.ok(YEAR_TELEMETRY.maxStatusBytes > 0 && YEAR_TELEMETRY.maxStatusBytes < 2048, `maxStatusBytes=${YEAR_TELEMETRY.maxStatusBytes}`);
    assert.equal(YEAR_TELEMETRY.leakedTempFiles, 0);
    assert.ok(YEAR_TELEMETRY.totalAsks > 5000, `expected thousands of asks across 1 year, got ${YEAR_TELEMETRY.totalAsks}`);
  });

  it('1-year blind operational health: zero timezone drifts, 12h nap locks, polling storms, false sleeps, or snapshot wipes', () => {
    assert.deepEqual(
      {
        timezoneMisalignedWakes: YEAR_TELEMETRY.timezoneMisalignedWakes,
        shortNapTwelveHourLocks: YEAR_TELEMETRY.shortNapTwelveHourLocks,
        expiredSleepStormAsks: YEAR_TELEMETRY.expiredSleepStormAsks,
        falsePositiveSleepLocks: YEAR_TELEMETRY.falsePositiveSleepLocks,
        poisonedSnapshotWipes: YEAR_TELEMETRY.poisonedSnapshotWipes,
      },
      {
        timezoneMisalignedWakes: 0,
        shortNapTwelveHourLocks: 0,
        expiredSleepStormAsks: 0,
        falsePositiveSleepLocks: 0,
        poisonedSnapshotWipes: 0,
      },
      `1-year blind telemetry detected real defects: ${JSON.stringify(YEAR_TELEMETRY)}`
    );
  });
});
