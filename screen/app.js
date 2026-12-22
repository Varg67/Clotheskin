// Clotheskin panel script.
// Non-blocking boot (like Status Bar, Aurora Alert, and Bunny & Fox BBS): renders immediately,
// reads settings.json & status.json via postMessage with retry, and uses { kin: "kins" } (including `current`)
// whenever the host replies. Never blocks or locks the UI if `{ kin: "kins" }` is slow.

(function () {
  'use strict';

  var SETTINGS_FILE = 'settings.json';
  var STATUS_FILE = 'status.json';
  var ACTION = 'update_status';
  var INTERVAL_STEPS = [900, 1800, 2700, 3600, 5400, 7200, 10800, 14400];
  var DEFAULT_INTERVAL_S = 1800;

  var ICONS = {
    pin: '<path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z"/><circle cx="12" cy="11" r="2.2"/>',
    person: '<circle cx="12" cy="7.5" r="3.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/>',
    hanger: '<path d="M12 7a2 2 0 1 0-2-2"/><path d="M12 7v2l8 5.2a1.6 1.6 0 0 1-.9 2.9H4.9a1.6 1.6 0 0 1-.9-2.9L12 9"/>',
    moon: '<path d="M20 14.5A7.5 7.5 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5Z"/>',
    refresh: '<path d="M20 11a8 8 0 1 0 2 5.3"/><path d="M20 4v7h-7"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.3"/><path d="M15.5 19a4.5 4.5 0 0 1 5.5-4.3"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    alert: '<path d="M12 3 2.5 19.5h19L12 3Z"/><path d="M12 9v4.5"/><circle cx="12" cy="16.8" r=".8" fill="currentColor"/>',
    play: '<polygon points="8,5 19,12 8,19" fill="currentColor" stroke="none"/>',
    pause: '<rect x="7" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none"/>'
  };

  function makeIcon(name, size) {
    var s = size || 20;
    var span = document.createElement('span');
    span.className = 'icon';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || ICONS.person) + '</svg>';
    return span;
  }

  function makeSpinner() {
    var s = document.createElement('span');
    s.className = 'spinner';
    s.setAttribute('aria-hidden', 'true');
    return s;
  }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      appendChild(el, arguments[i]);
    }
    return el;
  }

  function appendChild(parent, child) {
    if (child === undefined || child === null || child === false) return;
    if (Array.isArray(child)) {
      for (var i = 0; i < child.length; i++) appendChild(parent, child[i]);
    } else if (typeof child === 'string' || typeof child === 'number') {
      parent.appendChild(document.createTextNode(String(child)));
    } else {
      parent.appendChild(child);
    }
  }

  function snapInterval(v) {
    if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return DEFAULT_INTERVAL_S;
    var n = Number(v);
    if (!Number.isFinite(n)) return DEFAULT_INTERVAL_S;
    var best = INTERVAL_STEPS[0];
    for (var i = 0; i < INTERVAL_STEPS.length; i++) {
      if (Math.abs(INTERVAL_STEPS[i] - n) < Math.abs(best - n)) best = INTERVAL_STEPS[i];
    }
    return best;
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function parseIsoOrNull(v) {
    if (typeof v !== 'string') return null;
    var ms = Date.parse(v);
    return isNaN(ms) ? null : new Date(ms).toISOString();
  }

  function hasActiveSleep(entry) {
    if (!entry || !entry.sleep || typeof entry.sleep.until !== 'string') return false;
    var untilMs = Date.parse(entry.sleep.until);
    return !isNaN(untilMs) && untilMs > Date.now();
  }

  function formatInterval(s) {
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min';
    var hrs = m / 60;
    return hrs === 1 ? '1 hour' : hrs + ' hours';
  }

  function formatTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function formatRelative(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diffS = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
    if (diffS < 45) return 'just now';
    var m = Math.round(diffS / 60);
    if (m < 60) return m + ' min ago';
    var hrs = Math.round(m / 60);
    if (hrs < 24) return hrs + (hrs === 1 ? ' hour ago' : ' hours ago');
    var days = Math.round(hrs / 24);
    return days + (days === 1 ? ' day ago' : ' days ago');
  }

  function deviceTimeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (_) {
      return 'UTC';
    }
  }

  function normalizeSettings(raw) {
    var o = {};
    try { o = raw && typeof raw === 'object' ? raw : JSON.parse(String(raw || '{}')); } catch (_) {}
    if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
    return {
      v: 1,
      kinId: typeof o.kinId === 'string' && o.kinId.trim() ? o.kinId.trim() : null,
      autoState: ['running', 'paused', 'stopped'].indexOf(o.autoState) >= 0 ? o.autoState : 'stopped',
      intervalS: snapInterval(o.intervalS),
      tz: typeof o.tz === 'string' && o.tz.trim() ? o.tz.trim() : deviceTimeZone(),
      theme: o.theme === 'sage' ? 'sage' : 'warm',
      stoppedAt: parseIsoOrNull(o.stoppedAt)
    };
  }

  function normalizeStatus(raw) {
    var o = {};
    try { o = raw && typeof raw === 'object' ? raw : JSON.parse(String(raw || '{}')); } catch (_) {}
    var kins = {};
    if (o && o.kins && typeof o.kins === 'object' && !Array.isArray(o.kins)) {
      Object.keys(o.kins).forEach(function (id) {
        if (id === '__proto__' || id === 'prototype') return;
        var e = o.kins[id] && typeof o.kins[id] === 'object' ? o.kins[id] : {};
        var s = e.sleep && typeof e.sleep === 'object' ? e.sleep : null;
        var wakeAt = s ? parseIsoOrNull(s.wakeAt) : null;
        var until = s ? parseIsoOrNull(s.until) : null;
        var r = e.reading && typeof e.reading === 'object' ? e.reading : null;
        kins[id] = {
          name: typeof e.name === 'string' && e.name.trim() ? e.name.trim() : id,
          reading: r ? { location: r.location, doing: r.doing, outfit: r.outfit, at: parseIsoOrNull(r.at) } : null,
          lastRunAt: parseIsoOrNull(e.lastRunAt),
          retryAt: parseIsoOrNull(e.retryAt),
          failures: Number(e.failures) || 0,
          serverFailures: Number(e.serverFailures) || 0,
          errorKind: e.errorKind || null,
          error: typeof e.error === 'string' ? e.error : null,
          sleep: wakeAt && until ? { wakeAt: wakeAt, until: until, label: typeof s.label === 'string' ? s.label : '' } : null,
          sleptOn: e.sleptOn || null
        };
      });
    }
    return { v: 1, kins: kins };
  }

  function afterStop(entry, settings) {
    if (!entry) return {};
    var stoppedMs = settings.stoppedAt ? Date.parse(settings.stoppedAt) : NaN;
    var lastRunMs = entry.lastRunAt ? Date.parse(entry.lastRunAt) : NaN;
    if (isNaN(stoppedMs) || (!isNaN(lastRunMs) && lastRunMs > stoppedMs)) return entry;
    return {
      name: entry.name,
      reading: entry.reading,
      lastRunAt: entry.lastRunAt,
      retryAt: null,
      failures: 0,
      serverFailures: 0,
      errorKind: null,
      error: null,
      sleep: null,
      sleptOn: null
    };
  }

  // ---------------------------------------------------------------- postMessage bridge

  var inFrame = typeof window !== 'undefined' && window.parent && window.parent !== window;
  var readCallbacks = Object.create(null);
  var inFlightReads = Object.create(null);
  var writeCallbacks = Object.create(null);
  var writeTimers = Object.create(null);
  var actionCallback = null;

  function sendToHost(msg) {
    if (!inFrame) return;
    try { window.parent.postMessage(msg, '*'); } catch (_) {}
  }

  function requestFile(path) {
    if (!inFrame) return Promise.resolve(null);
    if (inFlightReads[path]) return inFlightReads[path];
    var timer = null;
    var settled = false;
    var finishFn = null;
    var p = new Promise(function (resolve) {
      var attempts = 0;
      finishFn = function finish(val) {
        if (settled) return;
        settled = true;
        if (timer !== null) clearInterval(timer);
        delete readCallbacks[path];
        if (inFlightReads[path] === p) delete inFlightReads[path];
        resolve(val);
      };
      readCallbacks[path] = finishFn;
      timer = setInterval(function () {
        if (settled) { clearInterval(timer); return; }
        attempts++;
        if (attempts >= 8) {
          finishFn(null);
        } else {
          sendToHost({ kin: 'files.read', path: path });
        }
      }, 1500);
    });
    inFlightReads[path] = p;
    sendToHost({ kin: 'files.read', path: path });
    return p;
  }

  function writeFile(path, bodyStr) {
    return new Promise(function (resolve) {
      if (!inFrame) { resolve(false); return; }
      if (writeTimers[path]) {
        clearTimeout(writeTimers[path]);
        delete writeTimers[path];
      }
      if (writeCallbacks[path]) {
        var prevCb = writeCallbacks[path];
        delete writeCallbacks[path];
        prevCb(true);
      }
      var settled = false;
      function finish(ok) {
        if (settled) return;
        settled = true;
        if (writeTimers[path]) {
          clearTimeout(writeTimers[path]);
          delete writeTimers[path];
        }
        delete writeCallbacks[path];
        resolve(Boolean(ok));
      }
      writeCallbacks[path] = finish;
      sendToHost({ kin: 'files.write', path: path, body: bodyStr });
      writeTimers[path] = setTimeout(function () {
        finish(false);
      }, 10000);
    });
  }

  function runAction(name, input) {
    return new Promise(function (resolve) {
      if (!inFrame) {
        resolve({ ok: false, summary: 'Open Clotheskin inside Kindroid Apps to update from your Kin.' });
        return;
      }
      actionCallback = function (res) {
        clearTimeout(timer);
        resolve(res);
      };
      sendToHost({ kin: 'action', name: name, input: input });
      var timer = setTimeout(function () {
        if (actionCallback) {
          actionCallback = null;
          resolve({ ok: false, summary: 'Timed out waiting for Kindroid to finish the run.' });
        }
      }, 135000);
    });
  }

  // ---------------------------------------------------------------- state

  var root = document.getElementById('app');
  var S = {
    kins: [],
    currentKinId: null, // From { kin: "kins", current } when opened inside a Kin's chat
    settings: normalizeSettings(null),
    status: normalizeStatus(null),
    busy: false,
    busyOp: 'read',
    notice: null,
    noticeKind: null,
    picking: false,
    settingsOpen: false,
    dragging: false,
    settingsLoaded: false,
    saveSeq: 0
  };

  function applyTheme(theme) {
    if (theme === 'sage') document.documentElement.setAttribute('data-theme', 'sage');
    else document.documentElement.removeAttribute('data-theme');
  }

  function allKnownKins() {
    var map = Object.create(null);
    var list = [];
    for (var i = 0; i < S.kins.length; i++) {
      var k = S.kins[i];
      if (k && k.id && !map[k.id]) {
        map[k.id] = true;
        list.push({ id: k.id, name: k.name || k.id });
      }
    }
    Object.keys(S.status.kins).forEach(function (id) {
      if (!map[id] && hasOwn(S.status.kins, id)) {
        map[id] = true;
        list.push({ id: id, name: S.status.kins[id].name || id });
      }
    });
    return list;
  }

  function activeKin() {
    var list = allKnownKins();
    if (S.settings.kinId) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === S.settings.kinId) return list[i];
      }
    }
    if (S.currentKinId) {
      for (var j = 0; j < list.length; j++) {
        if (list[j].id === S.currentKinId) return list[j];
      }
    }
    if (list.length >= 1) return list[0];
    return null;
  }

  function saveSettings(patch) {
    var prev = S.settings;
    var next = {};
    Object.keys(S.settings).forEach(function (k) { next[k] = S.settings[k]; });
    Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
    S.settings = normalizeSettings(next);
    if (S.noticeKind === 'settings' || patch.autoState === 'stopped') {
      S.notice = null;
      S.noticeKind = null;
    }
    applyTheme(S.settings.theme);
    render();
    var seq = ++S.saveSeq;
    writeFile(SETTINGS_FILE, JSON.stringify(S.settings)).then(function (ok) {
      if (seq !== S.saveSeq) return;
      if (!ok) {
        S.settings = prev;
        S.notice = 'Could not save settings. Please try again.';
        S.noticeKind = 'settings';
        applyTheme(S.settings.theme);
        render();
      } else if (S.noticeKind === 'settings') {
        S.notice = null;
        S.noticeKind = null;
        render();
      }
    });
  }

  async function triggerUpdate(op) {
    if (S.busy) return;
    var kin = activeKin();
    var targetId = kin ? kin.id : (S.currentKinId || S.settings.kinId || 'auto');
    S.busy = true;
    S.busyOp = op || 'read';
    S.notice = null;
    S.noticeKind = null;
    render();

    var res = await runAction(ACTION, { kin: targetId, op: S.busyOp });
    var rawStatus = await requestFile(STATUS_FILE);
    if (rawStatus !== null) S.status = normalizeStatus(rawStatus);
    var rawSettings = await requestFile(SETTINGS_FILE);
    if (rawSettings !== null) S.settings = normalizeSettings(rawSettings);

    S.busy = false;
    if (!res || res.ok === false) {
      S.notice = (res && res.summary) ? res.summary : 'Could not update right now. Make sure a Kin is ticked in Clotheskin settings -> Kins.';
      S.noticeKind = 'read';
    }
    render();
  }

  // ---------------------------------------------------------------- UI rendering

  function renderFact(iconName, label, value, placeholder) {
    var hasValue = Boolean(value && String(value).trim());
    return h('div', { class: 'fact' + (hasValue ? '' : ' empty') },
      h('span', { class: 'row-icon' }, makeIcon(iconName, 20)),
      h('span', { class: 'fact-text' },
        h('span', { class: 'row-label' }, label),
        h('span', { class: 'fact-value' }, hasValue ? String(value) : placeholder)
      )
    );
  }

  function renderPicker(list, current) {
    return h('ul', { class: 'profile-list', role: 'list' },
      list.map(function (k) {
        var e = afterStop(hasOwn(S.status.kins, k.id) ? S.status.kins[k.id] : null, S.settings);
        var sub = hasActiveSleep(e)
          ? 'Sleeping in scene (paused until ' + (e.sleep.label || formatTime(e.sleep.wakeAt)) + ')'
          : (e.reading && e.reading.location ? e.reading.location : 'Not read yet');
        var isSel = current && current.id === k.id;
        return h('li', null,
          h('button', {
            type: 'button',
            class: 'profile-pick' + (isSel ? ' selected' : ''),
            onClick: function () {
              S.picking = false;
              S.notice = null;
              S.noticeKind = null;
              saveSettings({ kinId: k.id });
            }
          },
            h('span', { class: 'avatar' }, makeIcon('person', 22)),
            h('span', { class: 'pp-text' },
              h('strong', null, k.name),
              h('span', { class: 'muted small' }, sub)
            ),
            isSel ? h('span', { class: 'tag' }, 'Selected') : null
          )
        );
      })
    );
  }

  function renderAutomation(entry) {
    var run = S.settings.autoState;
    var val = snapInterval(S.settings.intervalS);
    var idx = Math.max(0, INTERVAL_STEPS.indexOf(val));
    var outLabel = h('span', { class: 'auto-value' }, 'Every ' + formatInterval(val));

    var statusLine = '';
    if (run === 'stopped') {
      statusLine = 'Stopped. Press Start to update automatically.';
    } else if (hasActiveSleep(entry)) {
      statusLine = 'Paused in scene while sleeping (until ' + (entry.sleep.label || formatTime(entry.sleep.wakeAt)) + ').';
    } else if (run === 'paused') {
      statusLine = 'Paused. Nothing is asked until you press Resume.';
    } else if (entry && (entry.retryAt || entry.lastRunAt)) {
      var lastMs = entry.lastRunAt ? Date.parse(entry.lastRunAt) : NaN;
      var retryMs = entry.retryAt ? Date.parse(entry.retryAt) : NaN;
      var baseNextMs = isNaN(lastMs) ? NaN : lastMs + val * 1000;
      var nextMs = isNaN(retryMs) ? baseNextMs : (isNaN(baseNextMs) ? retryMs : Math.max(retryMs, baseNextMs));
      if (!isNaN(nextMs)) {
        if (nextMs <= Date.now()) {
          statusLine = 'Due on the next 15-minute schedule.';
        } else {
          statusLine = 'Next automatic check around ' + formatTime(new Date(nextMs).toISOString()) + '.';
        }
      } else {
        statusLine = 'Automatic checks run on the 15-minute schedule when due.';
      }
    } else {
      statusLine = 'Automatic checks run on the 15-minute schedule when due.';
    }

    function stateBtn(label, iconName, targetState, enabled, primary) {
      return h('button', {
        type: 'button',
        class: 'btn small' + (primary ? ' primary' : ''),
        disabled: !enabled,
        onClick: function () {
          var patch = { autoState: targetState };
          if (targetState === 'stopped') patch.stoppedAt = new Date().toISOString();
          saveSettings(patch);
        }
      }, makeIcon(iconName, 15), label);
    }

    return h('div', { class: 'auto', role: 'group', 'aria-label': 'Automatic update' },
      h('div', { class: 'auto-head' },
        h('span', { class: 'row-label' }, 'Automatic update'),
        h('span', { class: 'auto-state ' + run }, run === 'running' ? 'Running' : run === 'paused' ? 'Paused' : 'Stopped')
      ),
      h('div', { class: 'auto-controls' },
        stateBtn(run === 'paused' ? 'Resume' : 'Start', 'play', 'running', run !== 'running', true),
        stateBtn('Pause', 'pause', 'paused', run === 'running', false),
        stateBtn('Stop', 'stop', 'stopped', run !== 'stopped', false)
      ),
      h('div', { class: 'auto-head' },
        h('label', { class: 'row-label', for: 'auto-ruler' }, 'Interval'),
        outLabel
      ),
      h('input', {
        type: 'range',
        id: 'auto-ruler',
        class: 'ruler',
        min: 0,
        max: INTERVAL_STEPS.length - 1,
        step: 1,
        value: idx,
        onInput: function (ev) {
          S.dragging = true;
          var stepS = INTERVAL_STEPS[Number(ev.target.value)] || DEFAULT_INTERVAL_S;
          outLabel.textContent = 'Every ' + formatInterval(stepS);
        },
        onPointerup: function () { S.dragging = false; },
        onPointercancel: function () { S.dragging = false; },
        onBlur: function () { S.dragging = false; },
        onChange: function (ev) {
          S.dragging = false;
          var stepS = INTERVAL_STEPS[Number(ev.target.value)] || DEFAULT_INTERVAL_S;
          saveSettings({ intervalS: stepS });
        }
      }),
      h('div', { class: 'ruler-ends muted' }, h('span', null, '15 min'), h('span', null, '4 hours')),
      h('p', { class: 'meta auto-status', 'aria-live': 'polite' }, statusLine)
    );
  }

  function render() {
    if (S.dragging) return;
    var list = allKnownKins();
    var kin = activeKin();
    var entry = kin && hasOwn(S.status.kins, kin.id) ? afterStop(S.status.kins[kin.id], S.settings) : {};
    var r = entry.reading || null;
    var problem = S.notice || entry.error || null;
    var sleepingNow = hasActiveSleep(entry);

    var card = h('section', { class: 'card' },
      h('div', { class: 'card-top' },
        h('div', { class: 'who-row' },
          h('span', { class: 'avatar' }, makeIcon('person', 24)),
          h('span', { class: 'who' },
            h('h1', { class: 'name' }, kin ? kin.name : 'Clotheskin'),
            h('span', { class: 'muted small' },
              kin
                ? (list.length > 1 ? 'Following this Kin · ' + (list.length - 1) + ' other attached' : 'Current roleplay scene')
                : 'Press Update status to read your attached Kin'
            )
          )
        ),
        list.length > 1
          ? h('button', {
              type: 'button',
              class: 'icon-btn',
              'aria-label': S.picking ? 'Close Kin list' : 'Switch Kin',
              'aria-expanded': S.picking ? 'true' : 'false',
              onClick: function () { S.picking = !S.picking; render(); }
            }, makeIcon(S.picking ? 'close' : 'users', 19))
          : null
      ),
      S.picking && list.length > 1
        ? h('div', { class: 'card-body' }, renderPicker(list, kin))
        : null,
      h('div', { class: 'card-body' },
        h('h2', { class: 'section-title' }, 'Scene snapshot'),
        h('div', { class: 'facts' },
          renderFact('pin', 'Location', r && r.location, 'No location read yet.'),
          renderFact('person', 'Pose & action', r && r.doing, 'No pose or action read yet.'),
          renderFact('hanger', 'Outfit & makeup', r && r.outfit, 'No outfit or makeup read yet. Press Update status.')
        ),
        sleepingNow
          ? h('div', { class: 'banner sleep', role: 'status', 'aria-live': 'polite' },
              h('div', { class: 'banner-main' },
                makeIcon('moon', 18),
                h('span', { class: 'banner-text' },
                  'Sleeping in scene — automatic updates paused until ' + (entry.sleep.label || formatTime(entry.sleep.wakeAt)) + ' to keep continuity.'
                )
              ),
              h('button', {
                type: 'button',
                class: 'btn small',
                disabled: S.busy,
                onClick: function () { triggerUpdate('wake'); }
              }, 'Resume scene')
            )
          : null,
        h('button', {
          type: 'button',
          class: 'btn primary block',
          style: 'margin-top: 10px',
          disabled: S.busy,
          'aria-busy': S.busy ? 'true' : undefined,
          onClick: function () { triggerUpdate('read'); }
        },
          S.busy
            ? [makeSpinner(), S.busyOp === 'wake' ? 'Resuming scene…' : 'Reading scene…']
            : [makeIcon('refresh', 18), 'Update status']
        ),
        h('p', { class: 'meta' },
          'Last read: ',
          r && r.at ? (formatTime(r.at) + ' · ' + formatRelative(r.at)) : 'never'
        ),
        problem && !S.busy
          ? h('div', { class: 'banner error', role: 'alert', 'aria-live': 'assertive' },
              h('div', { class: 'banner-main' },
                makeIcon('alert', 18),
                h('span', { class: 'banner-text' }, problem)
              ),
              S.notice && S.noticeKind === 'settings'
                ? h('button', {
                    type: 'button',
                    class: 'btn small',
                    onClick: function () { S.notice = null; S.noticeKind = null; render(); }
                  }, 'Dismiss')
                : h('button', {
                    type: 'button',
                    class: 'btn small',
                    onClick: function () { triggerUpdate('read'); }
                  }, 'Try again')
            )
          : null,
        renderAutomation(entry)
      )
    );

    var settingsBox = h('details', {
      class: 'reader',
      open: S.settingsOpen ? '' : undefined,
      onToggle: function (ev) { S.settingsOpen = ev.currentTarget.open; }
    },
      h('summary', null, 'Appearance & info'),
      h('div', { class: 'reader-body' },
        h('label', { class: 'label', for: 'theme-pick' }, 'Theme'),
        h('select', {
          id: 'theme-pick',
          class: 'text-input',
          onChange: function (ev) { saveSettings({ theme: ev.target.value }); }
        },
          h('option', { value: 'warm', selected: S.settings.theme === 'warm' ? '' : undefined }, 'Warm coral (default)'),
          h('option', { value: 'sage', selected: S.settings.theme === 'sage' ? '' : undefined }, 'Sage green')
        ),
        h('p', { class: 'help' },
          'Clotheskin reads your Kin’s recent chat and summarizes Location, Pose & Action, and Outfit & Makeup in concise English. When your Kin falls asleep in the scene, automatic checks pause until wake-up time so the scene stays continuous.'
        )
      )
    );

    root.replaceChildren(card, settingsBox);
  }

  // ---------------------------------------------------------------- host listener & boot

  function syncKinAndTzIfNeeded() {
    if (!S.settingsLoaded) { render(); return; }
    var desiredKinId = S.settings.kinId;
    if (!desiredKinId && S.currentKinId) desiredKinId = S.currentKinId;
    else if (!desiredKinId && S.kins.length === 1) desiredKinId = S.kins[0].id;
    var tz = deviceTimeZone();
    var patch = {};
    if (desiredKinId && desiredKinId !== S.settings.kinId) patch.kinId = desiredKinId;
    if (tz && tz !== S.settings.tz) patch.tz = tz;
    if (Object.keys(patch).length) saveSettings(patch);
    else render();
  }

  window.addEventListener('message', function (e) {
    if (inFrame && e.source && e.source !== window.parent) return;
    var d = e.data;
    if (!d || typeof d !== 'object' || typeof d.kin !== 'string') return;

    if (d.kin === 'files.read' && typeof d.path === 'string' && hasOwn(readCallbacks, d.path)) {
      var cb = readCallbacks[d.path];
      cb(typeof d.body === 'string' ? d.body : (d.body == null ? null : JSON.stringify(d.body)));
    } else if (d.kin === 'files.write' && typeof d.path === 'string' && hasOwn(writeCallbacks, d.path)) {
      var wcb = writeCallbacks[d.path];
      wcb(d.ok !== false);
    } else if (d.kin === 'action' && actionCallback) {
      var acb = actionCallback;
      actionCallback = null;
      acb({ ok: d.ok !== false, summary: typeof d.summary === 'string' ? d.summary : '' });
    } else if (d.kin === 'kins') {
      if (Array.isArray(d.kins)) {
        S.kins = d.kins
          .filter(function (k) { return k && typeof k.id === 'string'; })
          .map(function (k) { return { id: k.id, name: (typeof k.name === 'string' && k.name.trim()) ? k.name.trim() : k.id }; });
      }
      if (typeof d.current === 'string' && d.current.trim()) {
        S.currentKinId = d.current.trim();
      }
      syncKinAndTzIfNeeded();
    }
  });

  async function init() {
    applyTheme(S.settings.theme);
    render(); // Immediate render — never blocks waiting for postMessage

    if (!inFrame) return;

    // Ask for attached Kins (and retry a couple of times in case the host frame listener attaches late)
    sendToHost({ kin: 'kins' });
    setTimeout(function () { if (!S.kins.length) sendToHost({ kin: 'kins' }); }, 1200);
    setTimeout(function () { if (!S.kins.length) sendToHost({ kin: 'kins' }); }, 3000);

    var rawSettings = await requestFile(SETTINGS_FILE);
    if (rawSettings !== null) {
      S.settings = normalizeSettings(rawSettings);
      applyTheme(S.settings.theme);
    }
    S.settingsLoaded = true;
    syncKinAndTzIfNeeded();

    var rawStatus = await requestFile(STATUS_FILE);
    if (rawStatus !== null) {
      S.status = normalizeStatus(rawStatus);
      render();
    }

    // Refresh status.json every 60s while visible
    setInterval(async function () {
      if (document.visibilityState === 'hidden' || S.busy) return;
      var fresh = await requestFile(STATUS_FILE);
      if (fresh !== null) {
        S.status = normalizeStatus(fresh);
        render();
      }
    }, 60000);
  }

  init();
})();
