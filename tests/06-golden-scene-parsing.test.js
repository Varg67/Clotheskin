'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, sceneJson } = require('./helpers/runner');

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

function runParse(payload, now = '2026-11-21T12:00:00.000Z') {
  const h = createHarness({
    settings: makeSettings(),
    defaultAsk: typeof payload === 'string' ? { ok: true, text: payload } : { ok: true, text: JSON.stringify(payload) },
  });
  try {
    return h.run({ event: READ_ACTION, now });
  } finally {
    h.cleanup();
  }
}

// ================================================================
// Suite 1 — Core JSON, Fences, Wrappers & Punctuation
// ================================================================

describe('Suite 1 — Core JSON, Fences, Wrappers & Punctuation', () => {
  it('baseline: parses standard single-line English scene JSON', () => {
    const res = runParse({
      location: 'in the living room',
      pose: 'sitting on the sofa',
      action: 'drinking warm coffee',
      outfit: 'a leather jacket, a white cotton shirt, dark blue jeans and ankle boots',
      makeup: 'soft eyeliner and berry lipstick',
      sleeping: false,
      wake_at: '',
    });
    assert.equal(res.end.failed, false);
    const r = res.statusDoc.kins['kin-1'].reading;
    assert.equal(r.location, 'In the living room.');
    assert.equal(r.doing, 'Sitting on the sofa, drinking warm coffee.');
    assert.equal(
      r.outfit,
      'Wearing a leather jacket, a white cotton shirt, dark blue jeans and ankle boots, with soft eyeliner and berry lipstick.'
    );
  });

  it('baseline: parses markdown fenced JSON and single-key wrapper object', () => {
    const fenced = '```json\n' + JSON.stringify({
      scene: {
        location: 'at the balcony',
        pose: 'leaning on the railing',
        action: 'watching the sunset',
        outfit: 'linen sundress',
        makeup: '',
        sleeping: false,
        wake_at: '',
      },
    }) + '\n```';
    const res = runParse(fenced);
    assert.equal(res.end.failed, false);
    const r = res.statusDoc.kins['kin-1'].reading;
    assert.equal(r.location, 'At the balcony.');
    assert.equal(r.doing, 'Leaning on the railing, watching the sunset.');
    assert.equal(r.outfit, 'Wearing linen sundress.');
  });

  it('baseline: strips placeholder values (none, N/A, barefaced, no makeup, unknown, ---, not wearing)', () => {
    const placeholders = ['none', 'N/A', 'barefaced', 'no makeup', 'unknown', '---', 'not wearing'];
    for (const p of placeholders) {
      const res = runParse({
        location: p,
        pose: p,
        action: p,
        outfit: p,
        makeup: p,
        sleeping: false,
        wake_at: '',
      });
      assert.equal(res.end.failed, false);
      const r = res.statusDoc.kins['kin-1'].reading;
      assert.equal(r.location, 'Location not mentioned in recent chat.', `location placeholder=${p}`);
      assert.equal(r.doing, 'Pose and action not mentioned in recent chat.', `doing placeholder=${p}`);
      assert.equal(r.outfit, 'No outfit mentioned in recent chat.', `outfit placeholder=${p}`);
    }
  });

  it('baseline: normalizes punctuation (preserves !/?/…, trims trailing ;/,)', () => {
    assert.equal(
      runParse(sceneJson({ location: 'at the concert!' })).statusDoc.kins['kin-1'].reading.location,
      'At the concert!'
    );
    assert.equal(
      runParse(sceneJson({ location: 'lost in the woods?' })).statusDoc.kins['kin-1'].reading.location,
      'Lost in the woods?'
    );
    assert.equal(
      runParse(sceneJson({ location: 'somewhere quiet…' })).statusDoc.kins['kin-1'].reading.location,
      'Somewhere quiet…'
    );
    assert.equal(
      runParse(sceneJson({ location: 'in the cafe;,' })).statusDoc.kins['kin-1'].reading.location,
      'In the cafe.'
    );
  });

  it('baseline: compiles array outfit field into comma-separated sentence', () => {
    const res = runParse({
      location: 'in the hallway',
      pose: 'standing',
      action: 'checking her phone',
      outfit: ['leather jacket', 'white shirt', 'boots'],
      makeup: '',
      sleeping: false,
      wake_at: '',
    });
    assert.equal(res.end.failed, false);
    assert.equal(
      res.statusDoc.kins['kin-1'].reading.outfit,
      'Wearing leather jacket, white shirt, boots.'
    );
  });

  it('baseline: roleplay outfit removal and room change drop stale items completely', () => {
    const h = createHarness({ settings: makeSettings() });
    try {
      h.enqueueAsk(
        sceneJson({ location: 'at the office', pose: 'sitting', action: 'typing', outfit: 'navy blazer, white blouse, heels', makeup: 'red lipstick' }),
        sceneJson({ location: 'in the bedroom', pose: 'standing', action: 'relaxing', outfit: 'oversized cotton tee', makeup: '' })
      );
      const r1 = h.run({ event: READ_ACTION, now: '2026-11-21T18:00:00.000Z' });
      assert.ok(r1.statusDoc.kins['kin-1'].reading.outfit.includes('navy blazer'));

      const r2 = h.run({ event: READ_ACTION, now: '2026-11-21T19:00:00.000Z' });
      const rd = r2.statusDoc.kins['kin-1'].reading;
      assert.equal(rd.location, 'In the bedroom.');
      assert.equal(rd.outfit, 'Wearing oversized cotton tee.');
      assert.equal(rd.outfit.includes('blazer'), false);
      assert.equal(rd.outfit.includes('lipstick'), false);
    } finally {
      h.cleanup();
    }
  });
});

// ================================================================
// Suite 2 — Multilingual Aliases & Portuguese Accents
// ================================================================

describe('Suite 2 — Multilingual Aliases & Portuguese Accents', () => {
  it('baseline: supports unaccented Portuguese and alternate English aliases', () => {
    const pt = runParse({
      local: 'na varanda',
      postura: 'sentada',
      acao: 'tomando cha',
      roupa: 'vestido leve',
      maquiagem: 'batom rosa',
    });
    assert.equal(pt.end.failed, false);
    assert.equal(pt.statusDoc.kins['kin-1'].reading.location, 'Na varanda.');
    assert.equal(pt.statusDoc.kins['kin-1'].reading.doing, 'Sentada, tomando cha.');
    assert.equal(pt.statusDoc.kins['kin-1'].reading.outfit, 'Wearing vestido leve, with batom rosa.');

    const pt2 = runParse({
      localizacao: 'in the park',
      posicao: 'standing',
      fazendo: 'stretching',
      roupas: 'tracksuit',
      maquiagem: '',
    });
    assert.equal(pt2.end.failed, false);
    assert.equal(pt2.statusDoc.kins['kin-1'].reading.location, 'In the park.');
    assert.equal(pt2.statusDoc.kins['kin-1'].reading.doing, 'Standing, stretching.');
    assert.equal(pt2.statusDoc.kins['kin-1'].reading.outfit, 'Wearing tracksuit.');

    const en = runParse({
      place: 'on the terrace',
      stance: 'leaning',
      activity: 'sketching',
      attire: 'denim overalls',
      cosmetics: 'light blush',
    });
    assert.equal(en.end.failed, false);
    assert.equal(en.statusDoc.kins['kin-1'].reading.location, 'On the terrace.');
    assert.equal(en.statusDoc.kins['kin-1'].reading.doing, 'Leaning, sketching.');
    assert.equal(en.statusDoc.kins['kin-1'].reading.outfit, 'Wearing denim overalls, with light blush.');
  });

  it('extracts accented Portuguese JSON keys (localização, posição, ação)', () => {
    const res = runParse({
      'localização': 'in the kitchen',
      'posição': 'standing',
      'ação': 'making coffee',
      roupa: 'white tee',
    });
    assert.equal(res.end.failed, false);
    const r = res.statusDoc.kins['kin-1'].reading;
    assert.equal(r.location, 'In the kitchen.', `expected accented "localização" to parse, got: ${r.location}`);
    assert.equal(r.doing, 'Standing, making coffee.', `expected accented "posição"/"ação" to parse, got: ${r.doing}`);
    assert.equal(r.outfit, 'Wearing white tee.');
  });
});

// ================================================================
// Suite 3 — Outfit Slots, First-Person Prefixes & Deduplication
// ================================================================

describe('Suite 3 — Outfit Slots, First-Person Prefixes & Deduplication', () => {
  it('baseline: compiles outfit slots and deduplicates makeup and pose/action overlap', () => {
    const slotted = runParse({
      location: 'in the foyer',
      pose: 'standing by the door',
      action: 'standing',
      headwear: 'straw hat',
      topwear: 'linen shirt',
      bottomwear: 'cream shorts',
      footwear: 'sandals',
      accessories: 'gold hoops',
      bags: 'tote bag',
      jewelry_accessory: 'thin bracelet',
      makeup: 'soft gloss',
    });
    assert.equal(slotted.end.failed, false);
    const r = slotted.statusDoc.kins['kin-1'].reading;
    assert.equal(r.doing, 'Standing by the door.');
    for (const part of ['straw hat', 'linen shirt', 'cream shorts', 'sandals', 'gold hoops', 'tote bag', 'thin bracelet', 'soft gloss']) {
      assert.ok(r.outfit.includes(part), `expected "${part}" in outfit: ${r.outfit}`);
    }

    const makeupDup = runParse({
      location: 'in the lounge',
      pose: "I'm sitting",
      action: 'I am humming softly',
      outfit: 'black dress with red lipstick',
      makeup: 'red lipstick',
    });
    assert.equal(makeupDup.end.failed, false);
    assert.equal(makeupDup.statusDoc.kins['kin-1'].reading.doing, 'Sitting, humming softly.');
    const countLipstick = (makeupDup.statusDoc.kins['kin-1'].reading.outfit.match(/red lipstick/gi) || []).length;
    assert.equal(countLipstick, 1, `makeup should not be duplicated: ${makeupDup.statusDoc.kins['kin-1'].reading.outfit}`);
  });

  it('strips first-person "I\'m wearing " prefix in outfit field', () => {
    const res = runParse({
      location: 'in the bedroom',
      pose: 'standing',
      action: 'smiling',
      outfit: "I'm wearing a black hoodie and jeans",
      makeup: '',
    });
    assert.equal(res.end.failed, false);
    const outfit = res.statusDoc.kins['kin-1'].reading.outfit;
    assert.equal(
      outfit,
      'Wearing a black hoodie and jeans.',
      `expected first-person prefix to be stripped cleanly, got: ${outfit}`
    );
  });

  it('does not falsely deduplicate short accessory "pin" against substring "pink silk blouse"', () => {
    const res = runParse({
      location: 'in the living room',
      pose: 'sitting',
      action: 'talking',
      top: 'pink silk blouse',
      accessories: 'pin',
      makeup: '',
    });
    assert.equal(res.end.failed, false);
    const outfit = res.statusDoc.kins['kin-1'].reading.outfit;
    assert.ok(
      /\bpin\b/i.test(outfit),
      `short accessory "pin" was dropped because "pink" contains substring "pin": ${outfit}`
    );
  });
});
