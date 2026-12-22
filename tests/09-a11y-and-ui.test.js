'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { REPO_ROOT, createScreenHarness } = require('./helpers/runner');

function readRepoFile(rel) {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function parseRgba(val) {
  const m = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+))?\s*\)/);
  if (!m) return null;
  return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) };
}

function blend(fg, alpha, bg) {
  return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha));
}

function luminance([r, g, b]) {
  return [r, g, b]
    .map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}

function contrastRatio(c1, c2) {
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseVars(block) {
  const vars = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

// ================================================================
// Suite 1 — WCAG 2.1 AA Color Contrast & CSS Compatibility
// ================================================================

describe('Suite 1 — WCAG 2.1 AA Color Contrast & CSS Compatibility', () => {
  it('baseline: Warm coral and Sage green themes meet WCAG AA (>= 4.5:1) contrast', () => {
    const css = readRepoFile('screen/styles.css');
    const rootBlock = css.match(/:root\s*\{([^}]+)\}/)[1];
    const sageBlock = css.match(/:root\[data-theme="sage"\]\s*\{([^}]+)\}/)[1];
    const warm = parseVars(rootBlock);
    const sage = { ...warm, ...parseVars(sageBlock) };

    for (const [name, t] of [['warm', warm], ['sage', sage]]) {
      const bg = hexToRgb(t['--bg']);
      const glassParsed = parseRgba(t['--glass']);
      const glass = blend(glassParsed.rgb, glassParsed.a, bg);
      const accent = hexToRgb(t['--accent']);
      const accentTintParsed = parseRgba(t['--accent-tint']);
      const accentTint = blend(accentTintParsed.rgb, accentTintParsed.a, glass);

      const pairs = [
        ['text/glass', hexToRgb(t['--text']), glass],
        ['muted/glass', hexToRgb(t['--muted']), glass],
        ['on-accent/accent', hexToRgb(t['--on-accent']), accent],
        ['accent-deep/accent-tint', hexToRgb(t['--accent-deep']), accentTint],
      ];
      for (const [label, fg, surface] of pairs) {
        const cr = contrastRatio(fg, surface);
        assert.ok(cr >= 4.5, `${name} theme ${label} contrast ${cr.toFixed(2)}:1 < 4.5:1`);
      }
    }
  });

  it('baseline: styles.css defines :focus-visible ring and Safari 14 backdrop-filter fallback', () => {
    const css = readRepoFile('screen/styles.css');
    assert.ok(css.includes(':focus-visible'));
    assert.ok(css.includes('@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))'));
  });
});

// ================================================================
// Suite 2 — HTML Document & Interactive Semantics
// ================================================================

describe('Suite 2 — HTML Document & Interactive Semantics', () => {
  it('baseline: index.html defines doctype, lang, viewport, title, main#app, and noscript', () => {
    const html = readRepoFile('screen/index.html');
    assert.match(html, /^<!doctype html>/i);
    assert.match(html, /<html lang="en">/i);
    assert.match(html, /<meta name="viewport"/i);
    assert.match(html, /<title>Clotheskin<\/title>/i);
    assert.match(html, /<main id="app"/i);
    assert.match(html, /<noscript>/i);
  });

  it('baseline: rendered controls use semantic elements, bound labels, and aria-hidden icons', async () => {
    const ui = await createScreenHarness({
      kins: [{ id: 'kin-1', name: 'Clara' }, { id: 'kin-2', name: 'Luna' }],
      settings: { v: 1, kinId: 'kin-1', autoState: 'running', intervalS: 1800, tz: 'UTC', theme: 'warm', stoppedAt: null },
      status: { v: 1, kins: {} },
    });

    const buttons = ui.root.findAll((el) => el.tagName === 'BUTTON');
    assert.ok(buttons.length >= 4);
    for (const btn of buttons) {
      assert.equal(btn.getAttribute('type'), 'button');
    }

    const labels = ui.root.findAll((el) => el.tagName === 'LABEL');
    const forAttrs = labels.map((l) => l.getAttribute('for'));
    assert.ok(forAttrs.includes('auto-ruler'));
    assert.ok(forAttrs.includes('theme-pick'));
    assert.ok(ui.findById('auto-ruler'));
    assert.ok(ui.findById('theme-pick'));

    const icons = ui.findByClass('icon');
    assert.ok(icons.length > 0);
    for (const ic of icons) {
      assert.equal(ic.getAttribute('aria-hidden'), 'true');
    }
  });
});

// ================================================================
// Suite 3 — Accessibility Gaps (WCAG / ARIA)
// ================================================================

describe('Suite 3 — Accessibility Gaps (WCAG / ARIA)', () => {
  it('provides an h1 heading before h2 "Scene snapshot" for proper heading hierarchy', async () => {
    const ui = await createScreenHarness({
      settings: { v: 1, kinId: 'kin-1', autoState: 'running', intervalS: 1800, tz: 'UTC', theme: 'warm', stoppedAt: null },
      status: { v: 1, kins: {} },
    });
    const h1 = ui.root.findAll((el) => el.tagName === 'H1');
    assert.ok(h1.length >= 1, 'panel skips h1 and jumps directly to h2 ("Scene snapshot")');
  });

  it('announces error/sleep banners via ARIA live roles and sets aria-busy while updating', async () => {
    const ui = await createScreenHarness({
      nowIso: '2026-11-21T23:30:00.000Z',
      settings: { v: 1, kinId: 'kin-1', autoState: 'running', intervalS: 1800, tz: 'UTC', theme: 'warm', stoppedAt: null },
      status: {
        v: 1,
        kins: {
          'kin-1': {
            name: 'Clara',
            reading: { location: 'Bedroom.', doing: 'Sleeping.', outfit: 'Pajamas.', at: '2026-11-21T23:00:00.000Z' },
            lastRunAt: '2026-11-21T23:00:00.000Z',
            retryAt: null, failures: 1, serverFailures: 1, errorKind: 'server', error: '502 Bad Gateway',
            sleep: { wakeAt: '2026-11-22T07:30:00.000Z', until: '2026-11-22T07:30:00.000Z', label: '07:30' },
            sleptOn: '11223344',
          },
        },
      },
      onPostMessage(msg) {
        if (msg.kin === 'action') return true;
        return false;
      },
    });

    const errBanner = ui.findByClass('error').find((el) => el.className.includes('banner'));
    const sleepBanner = ui.findByClass('sleep').find((el) => el.className.includes('banner'));
    const missing = [];
    if (!errBanner || (!errBanner.getAttribute('role') && !errBanner.getAttribute('aria-live'))) {
      missing.push('banner.error missing role="alert"/aria-live');
    }
    if (!sleepBanner || (!sleepBanner.getAttribute('role') && !sleepBanner.getAttribute('aria-live'))) {
      missing.push('banner.sleep missing role="status"/aria-live');
    }

    const updateBtn = ui.root.findAll((el) => el.tagName === 'BUTTON' && el.textContent.includes('Update status'))[0];
    updateBtn.dispatchEvent('click');
    await ui.flush();
    const busyBtn = ui.root.findAll((el) => el.tagName === 'BUTTON' && el.textContent.includes('Reading scene…'))[0];
    if (!busyBtn || busyBtn.getAttribute('aria-busy') !== 'true') {
      missing.push('Update status button missing aria-busy="true" while busy');
    }

    assert.deepEqual(missing, [], `ARIA live/busy gaps found: ${missing.join('; ')}`);
  });

  it('exposes aria-expanded state on the Switch Kin toggle button', async () => {
    const ui = await createScreenHarness({
      kins: [{ id: 'kin-1', name: 'Clara' }, { id: 'kin-2', name: 'Luna' }],
      settings: { v: 1, kinId: 'kin-1', autoState: 'running', intervalS: 1800, tz: 'UTC', theme: 'warm', stoppedAt: null },
      status: { v: 1, kins: {} },
    });
    const toggle = ui.root.findAll((el) => el.getAttribute('aria-label') === 'Switch Kin')[0];
    assert.ok(toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false', 'expected aria-expanded="false" when closed');
    toggle.dispatchEvent('click');
    await ui.flush();
    const closeToggle = ui.root.findAll((el) => el.getAttribute('aria-label') === 'Close Kin list')[0];
    assert.equal(closeToggle.getAttribute('aria-expanded'), 'true', 'expected aria-expanded="true" when open');
  });

  it('respects prefers-reduced-motion for the animated spinner in styles.css', () => {
    const css = readRepoFile('screen/styles.css');
    assert.ok(
      css.includes('prefers-reduced-motion'),
      'styles.css animates .spinner infinitely without @media (prefers-reduced-motion: reduce)'
    );
  });
});
