// Clotheskin backend entry (kin.json: "run": { "entry": "node main.js" }).
// Self-contained single file (like Aurora Alert and Bunny & Fox BBS): no package.json or external dependencies.
// Always ends with `kin end "..."` or `kin end --failed "..."`.

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SETTINGS_FILE = 'settings.json';
const STATUS_FILE = 'status.json';
const ACTION = 'update_status';
const END_LIMIT = 500;
const TICK_S = 15 * 60;
const DEFAULT_INTERVAL_S = 30 * 60;
const INTERVAL_STEPS = [900, 1800, 2700, 3600, 5400, 7200, 10800, 14400];

const KIN_BIN = process.env.KIN_BIN || 'kin';
const VIA_NODE = KIN_BIN.endsWith('.mjs') || KIN_BIN.endsWith('.js');

function callKin(args, timeoutMs = 90000) {
  const cmd = VIA_NODE ? process.execPath : KIN_BIN;
  const argv = VIA_NODE ? [KIN_BIN, ...args] : args;
  const r = spawnSync(cmd, argv, {
    encoding: 'utf8',
    input: '',
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  if (!r.error && r.status === 0) return String(r.stdout || '');
  const stderr = String(r.stderr || '').trim();
  const last = stderr.split('\n').pop() || (r.error ? r.error.message : `exit ${r.status ?? r.signal}`);
  const what = args[0] === 'files' ? `files ${args[1]} ${args[2] || ''}`.trim() : args[0];
  const err = new Error(`kin ${what} failed: ${last}`);
  err.status = r.status;
  err.stderr = stderr;
  throw err;
}

function endRun(message, failed = false) {
  let line = oneLine(message || (failed ? 'Clotheskin could not finish.' : 'Done.'), END_LIMIT);
  if (line.startsWith('-')) line = oneLine(`Clotheskin: ${line}`, END_LIMIT);
  try {
    callKin(['end', ...(failed ? ['--failed'] : []), line], 15000);
  } catch (e) {
    console.error(`[clotheskin] kin end failed: ${e.message}`);
    process.exitCode = 1;
  }
  process.exit(process.exitCode || 0);
}

// Read a JSON file from Kindroid storage. Only 404 means "not created yet" (returns null).
// Any other storage error throws so we never overwrite good data with empty state.
function getFile(filePath) {
  const cmd = VIA_NODE ? process.execPath : KIN_BIN;
  const argv = VIA_NODE ? [KIN_BIN, 'files', 'get', filePath] : ['files', 'get', filePath];
  const r = spawnSync(cmd, argv, {
    encoding: 'utf8',
    input: '',
    timeout: 30000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (!r.error && r.status === 0) {
    const out = String(r.stdout || '').trim();
    return out ? out : null;
  }
  if (!r.error && /\b404\b/.test(String(r.stderr || ''))) return null;
  const why = String(r.stderr || '').trim().split('\n').pop() || (r.error ? r.error.message : `exit ${r.status}`);
  throw new Error(`kin files get ${filePath} failed: ${why}`);
}

function putFile(filePath, data) {
  const tmp = path.join(os.tmpdir(), `clotheskin-${process.pid}-${Date.now()}.json`);
  try {
    fs.writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data));
    callKin(['files', 'put', filePath, tmp], 30000);
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function listKins() {
  const out = callKin(['kins'], 30000);
  return out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [id, ...rest] = l.split(/\t|\s+/);
      return { id, name: rest.join(' ').trim() || id };
    });
}

function askKin(kinId, prompt) {
  const useKinFlag = kinId && kinId !== 'default' && kinId !== 'auto';
  const args = ['ask', ...(useKinFlag ? ['--kin', kinId] : []), prompt];
  return callKin(args, 90000);
}

// ---------------------------------------------------------------- helpers

function oneLine(s, max = 500) {
  const clean = String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function capFirst(s) {
  const t = String(s ?? '').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function ensurePeriod(s) {
  const t = String(s ?? '').trim().replace(/[;,]+$/, '').trim();
  if (!t) return '';
  return /[.!?…]$/.test(t) ? t : `${t}.`;
}

function sentenceMark(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text ?? '').toLowerCase()) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function snapInterval(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_INTERVAL_S;
  let best = INTERVAL_STEPS[0];
  for (const step of INTERVAL_STEPS) {
    if (Math.abs(step - n) < Math.abs(best - n)) best = step;
  }
  return best;
}

function normalizeSettings(raw) {
  let o = {};
  try { o = raw && typeof raw === 'object' ? raw : JSON.parse(String(raw || '{}')); } catch {}
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  return {
    v: 1,
    kinId: typeof o.kinId === 'string' && o.kinId.trim() ? o.kinId.trim().slice(0, 120) : null,
    autoState: ['running', 'paused', 'stopped'].includes(o.autoState) ? o.autoState : 'stopped',
    intervalS: snapInterval(o.intervalS),
    tz: typeof o.tz === 'string' && o.tz.trim() ? o.tz.trim() : 'UTC',
    theme: o.theme === 'sage' ? 'sage' : 'warm',
    stoppedAt: typeof o.stoppedAt === 'string' && !Number.isNaN(Date.parse(o.stoppedAt)) ? new Date(o.stoppedAt).toISOString() : null,
  };
}

function normalizeEntry(e = {}) {
  if (!e || typeof e !== 'object') e = {};
  const r = e.reading && typeof e.reading === 'object' ? e.reading : null;
  const reading = r && (r.location || r.doing || r.outfit)
    ? {
        location: oneLine(r.location || 'Location not specified.', 240),
        doing: oneLine(r.doing || 'No pose or action specified.', 240),
        outfit: oneLine(r.outfit || 'No outfit described in recent chat.', 500),
        at: typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? new Date(r.at).toISOString() : new Date().toISOString(),
      }
    : null;
  const s = e.sleep && typeof e.sleep === 'object' ? e.sleep : null;
  const sleep = s && typeof s.wakeAt === 'string' && typeof s.until === 'string'
    ? { wakeAt: s.wakeAt, until: s.until, label: typeof s.label === 'string' ? s.label : '' }
    : null;
  return {
    name: typeof e.name === 'string' && e.name.trim() ? e.name.trim().slice(0, 120) : null,
    reading,
    lastRunAt: typeof e.lastRunAt === 'string' && !Number.isNaN(Date.parse(e.lastRunAt)) ? new Date(e.lastRunAt).toISOString() : null,
    retryAt: typeof e.retryAt === 'string' && !Number.isNaN(Date.parse(e.retryAt)) ? new Date(e.retryAt).toISOString() : null,
    failures: Number.isInteger(e.failures) && e.failures > 0 ? Math.min(e.failures, 99) : 0,
    serverFailures: Number.isInteger(e.serverFailures) && e.serverFailures > 0 ? Math.min(e.serverFailures, 99) : 0,
    errorKind: ['server', 'maintenance', 'answer'].includes(e.errorKind) ? e.errorKind : null,
    error: typeof e.error === 'string' && e.error.trim() ? e.error.trim().slice(0, 400) : null,
    sleep,
    sleptOn: typeof e.sleptOn === 'string' ? e.sleptOn : null,
  };
}

function normalizeStatus(raw) {
  let o = {};
  try { o = raw && typeof raw === 'object' ? raw : JSON.parse(String(raw || '{}')); } catch {}
  const kins = {};
  if (o && o.kins && typeof o.kins === 'object') {
    for (const [id, entry] of Object.entries(o.kins)) {
      if (id && typeof id === 'string') kins[id] = normalizeEntry(entry);
    }
  }
  return { v: 1, kins };
}

function afterStop(entry, settings) {
  if (!entry || !settings.stoppedAt || (entry.lastRunAt && entry.lastRunAt > settings.stoppedAt)) return entry;
  return {
    ...entry,
    sleep: null,
    sleptOn: null,
    retryAt: null,
    failures: 0,
    serverFailures: 0,
    errorKind: null,
    error: null,
  };
}

function plannedAt(entry, settings) {
  if (!entry) return null;
  if (entry.sleep && entry.sleep.until) {
    return entry.retryAt && entry.retryAt > entry.sleep.until ? entry.retryAt : entry.sleep.until;
  }
  if (entry.retryAt) return entry.retryAt;
  if (!entry.lastRunAt) return null;
  return new Date(Date.parse(entry.lastRunAt) + settings.intervalS * 1000).toISOString();
}

function isDue(atIso, nowDate) {
  if (!atIso) return true;
  const dueMs = Date.parse(atIso);
  if (Number.isNaN(dueMs)) return true;
  // Allow 90s early tolerance so a 15-min cron tick doesn't miss by a few seconds
  return nowDate.getTime() + 90 * 1000 >= dueMs;
}

// ---------------------------------------------------------------- prompt & parser

function buildPrompt(name) {
  const who = oneLine(name || 'the character', 60);
  return [
    `You are ${who}. Read your recent chat with the person as of your very last message and summarize your current scene state in very brief English.`,
    `Rules:`,
    `- English only (translate if the chat is in Portuguese or another language).`,
    `- Only what applies right now in the scene; apply any recent changes (items removed are no longer worn, places left are no longer current).`,
    `- Keep every field very brief and concise.`,
    `- Reply with a single-line JSON object only, no markdown fences or extra text:`,
    `{"location":"<very brief place, e.g. in the bedroom>","pose":"<very brief body position, e.g. sitting on the bed>","action":"<very brief current activity in -ing form, e.g. reading a book>","outfit":"<concise list of clothes, shoes and accessories worn right now>","makeup":"<brief makeup if worn, or empty string>","sleeping":false,"wake_at":""}`,
    `- If you are currently asleep/sleeping/napping in the scene, set "sleeping":true and "wake_at":"HH:MM" (24h time you plan to wake up, e.g. "07:30"). Otherwise "sleeping":false.`,
  ].join('\n');
}

const PLACEHOLDER_RE = /^(unknown|unspecified|undefined|null|none|nothing|n\/?a|not (mentioned|specified|stated|known|applicable|wearing|worn)|no makeup|barefaced|-+)$/i;

function cleanField(v, maxLen = 220) {
  if (Array.isArray(v)) {
    const items = v.map((x) => cleanField(x, 80)).filter(Boolean);
    return items.join(', ').slice(0, maxLen);
  }
  if (typeof v !== 'string') return '';
  const s = oneLine(v, maxLen)
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/[.!;:,]+$/, '')
    .trim();
  if (!s || PLACEHOLDER_RE.test(s)) return '';
  return s;
}

function extractJsonObject(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const parsed = JSON.parse(stripped);
    if (parsed && typeof parsed === 'object') return Array.isArray(parsed) ? parsed[0] : parsed;
  } catch {}
  const first = stripped.indexOf('{');
  const last = stripped.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try {
      const parsed = JSON.parse(stripped.slice(first, last + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }
  // Fallback for key: value lines if the model did not output strict JSON
  const out = {};
  for (const line of stripped.split('\n')) {
    const m = line.match(/^\s*[-*]?\s*"?([a-zA-Z_ ]+)"?\s*:\s*(.+)$/);
    if (m) {
      const k = m[1].trim().toLowerCase().replace(/\s+/g, '_');
      const val = m[2].trim().replace(/,$/, '').replace(/^["']|["']$/g, '');
      out[k] = val;
    }
  }
  return Object.keys(out).length ? out : null;
}

const ASLEEP_RE = /\b(sleeping|asleep|napping|dozing|slumbering|fast asleep|sound asleep)\b(?!\s+(bag|pill|pills|mask|wear|shirt|quarters)\b)/i;
const NOT_ASLEEP_RE = /\b(not|never|no longer|barely|almost|going to|about to|trying to)\s+(sleeping|asleep|napping|dozing)\b|\bawake\b/i;

function looksAsleep(text) {
  const s = String(text ?? '');
  return ASLEEP_RE.test(s) && !NOT_ASLEEP_RE.test(s);
}

function formatLocation(loc) {
  if (!loc) return 'Location not mentioned in recent chat.';
  let s = loc.replace(/^(currently\s+|located\s+)/i, '').trim();
  return ensurePeriod(capFirst(s));
}

function formatPoseAndAction(pose, action) {
  let p = pose.replace(/^(currently\s+|is\s+|i am\s+|i'm\s+)/i, '').trim();
  let a = action.replace(/^(currently\s+|is\s+|i am\s+|i'm\s+)/i, '').trim();
  if (p && a) {
    if (p.toLowerCase() === a.toLowerCase() || p.toLowerCase().includes(a.toLowerCase())) {
      return ensurePeriod(capFirst(p));
    }
    if (a.toLowerCase().includes(p.toLowerCase())) {
      return ensurePeriod(capFirst(a));
    }
    return ensurePeriod(`${capFirst(p)}, ${a.charAt(0).toLowerCase()}${a.slice(1)}`);
  }
  if (p) return ensurePeriod(capFirst(p));
  if (a) return ensurePeriod(capFirst(a));
  return 'Pose and action not mentioned in recent chat.';
}

function formatOutfitAndMakeup(outfit, makeup) {
  let o = outfit.replace(/^(currently\s+)?(wearing|dressed in|in)\s+/i, '').trim();
  let m = makeup.replace(/^(currently\s+)?(wearing|with)\s+/i, '').replace(/\s+makeup$/i, ' makeup').trim();

  if (o && m) {
    const oHasMakeup = o.toLowerCase().includes(m.toLowerCase());
    const combined = oHasMakeup ? `Wearing ${o}` : `Wearing ${o}, with ${m}`;
    return ensurePeriod(combined);
  }
  if (o) return ensurePeriod(`Wearing ${o}`);
  if (m) return ensurePeriod(`Wearing ${m}`);
  return 'No outfit mentioned in recent chat.';
}

function parseReading(rawText) {
  const doc = extractJsonObject(rawText);
  if (!doc || typeof doc !== 'object') {
    return { ok: false, error: 'The Kin did not answer with a readable scene JSON.' };
  }

  // Unwrap single nested object if needed
  const keys = Object.keys(doc);
  const obj = keys.length === 1 && doc[keys[0]] && typeof doc[keys[0]] === 'object' && !Array.isArray(doc[keys[0]])
    ? doc[keys[0]]
    : doc;

  const getByAliases = (aliases) => {
    for (const [k, v] of Object.entries(obj)) {
      const norm = k.toLowerCase().replace(/[\s_-]+/g, '');
      if (aliases.includes(norm)) return v;
    }
    return undefined;
  };

  const locRaw = cleanField(getByAliases(['location', 'place', 'where', 'room', 'local', 'localizacao']), 160);
  const poseRaw = cleanField(getByAliases(['pose', 'position', 'posture', 'stance', 'posicao', 'postura']), 140);
  const actRaw = cleanField(getByAliases(['action', 'activity', 'doing', 'currentaction', 'acao', 'fazendo']), 140);

  // Collect outfit either from direct "outfit"/"clothes" or any slot keys if the Kin used slots
  let outfitParts = [];
  const directOutfit = cleanField(getByAliases(['outfit', 'clothes', 'clothing', 'wearing', 'attire', 'dress', 'roupa', 'roupas']), 320);
  if (directOutfit) outfitParts.push(directOutfit);

  const slotAliases = ['headwear', 'topwear', 'bottomwear', 'footwear', 'footunderwear', 'topunderwear', 'bottomunderwear', 'accessories', 'bags', 'top', 'bottom', 'shoes', 'jacket', 'dress'];
  for (const [k, v] of Object.entries(obj)) {
    const norm = k.toLowerCase().replace(/[\s_-]+/g, '');
    if (slotAliases.includes(norm) || norm.endsWith('accessory')) {
      const piece = cleanField(v, 140);
      if (piece && !outfitParts.some((p) => p.toLowerCase().includes(piece.toLowerCase()))) {
        outfitParts.push(piece);
      }
    }
  }

  const makeupRaw = cleanField(getByAliases(['makeup', 'cosmetics', 'maquiagem']), 140);
  const outfitJoined = outfitParts.join(', ');

  const location = formatLocation(locRaw);
  const doing = formatPoseAndAction(poseRaw, actRaw);
  const outfit = formatOutfitAndMakeup(outfitJoined, makeupRaw);

  const sleepingFlag = getByAliases(['sleeping', 'asleep', 'issleeping']);
  const isSleeping = sleepingFlag === true
    || /^(true|yes|asleep|sleeping)$/i.test(String(sleepingFlag || '').trim())
    || looksAsleep(doing);

  const wakeRaw = cleanField(getByAliases(['wakeat', 'wake', 'waketime', 'wakeup', 'until']), 20);

  return {
    ok: true,
    reading: { location, doing, outfit },
    sleeping: isSleeping,
    wakeAtText: wakeRaw || '07:30',
  };
}

function planSleepPause(wakeText, nowDate) {
  // Parse HH:MM (default 07:30) and pause automatic checks to preserve scene continuity while sleeping
  const m = String(wakeText || '07:30').trim().match(/^(\d{1,2})[:.h](\d{2})$/);
  const h = m ? Math.min(23, Math.max(0, Number(m[1]))) : 7;
  const min = m ? Math.min(59, Math.max(0, Number(m[2]))) : 30;
  const label = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

  const next = new Date(nowDate.getTime());
  next.setUTCHours(h, min, 0, 0);
  if (next.getTime() <= nowDate.getTime() + 15 * 60 * 1000) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  const diffS = (next.getTime() - nowDate.getTime()) / 1000;
  const clampedMs = Math.min(12 * 3600 * 1000, Math.max(30 * 60 * 1000, diffS * 1000));
  const wakeAtIso = new Date(nowDate.getTime() + clampedMs).toISOString();
  return {
    wakeAt: wakeAtIso,
    until: wakeAtIso,
    label,
  };
}

// ---------------------------------------------------------------- state persistence

function saveKinEntry(kinId, nextEntry) {
  const latest = normalizeStatus(getFile(STATUS_FILE));
  latest.kins[kinId] = normalizeEntry(nextEntry);
  putFile(STATUS_FILE, latest);
}

// ---------------------------------------------------------------- main run

function main() {
  let event = {};
  try {
    if (!process.stdin.isTTY) {
      const raw = fs.readFileSync(0, 'utf8').trim();
      if (raw) event = JSON.parse(raw);
    }
  } catch {
    endRun('Clotheskin received invalid JSON on stdin.', true);
  }

  let settings;
  let status;
  try {
    settings = normalizeSettings(getFile(SETTINGS_FILE));
    status = normalizeStatus(getFile(STATUS_FILE));
  } catch (e) {
    endRun(`Could not read saved files, so nothing was changed: ${e.message}`, true);
  }

  const now = new Date();
  const isSchedule = event.trigger === 'schedule';
  const isAction = event.trigger === 'action' && (!event.action || event.action === ACTION);

  if (!isSchedule && !isAction) {
    endRun(`Nothing to do for trigger "${event.trigger || 'unknown'}".`);
  }

  if (isSchedule) {
    if (settings.autoState === 'stopped') endRun('Automatic update is stopped.');
    if (settings.autoState === 'paused') endRun('Automatic update is paused.');
  }

  // Resolve attached Kins (non-fatal if empty: single-Kin apps and KIN_MOCK work without --kin)
  let roster = [];
  try {
    roster = listKins();
  } catch {}

  const input = event.input && typeof event.input === 'object' ? event.input : {};
  const requestedId = (typeof event.kin === 'string' && event.kin.trim())
    || (typeof input.kin === 'string' && input.kin.trim() && input.kin !== 'auto' ? input.kin.trim() : '')
    || settings.kinId
    || '';

  let who = requestedId ? roster.find((k) => k.id === requestedId) : null;
  if (!who && roster.length === 1) {
    who = roster[0];
  } else if (!who && roster.length > 0) {
    who = roster[0];
  } else if (!who) {
    const fallbackId = requestedId || 'default';
    const existingName = status.kins[fallbackId] && status.kins[fallbackId].name;
    who = { id: fallbackId, name: existingName || 'Companion' };
  }

  // Persist selected Kin in settings.json if none was stored yet
  if (settings.kinId !== who.id && (!settings.kinId || roster.length === 1)) {
    try {
      settings.kinId = who.id;
      putFile(SETTINGS_FILE, settings);
    } catch {}
  }

  const prevEntry = afterStop(status.kins[who.id] || normalizeEntry({ name: who.name }), settings);
  const op = input.op === 'wake' ? 'wake' : 'read';

  // On schedule, check if paused in scene (sleeping) or not due yet
  if (isSchedule) {
    const dueIso = plannedAt(prevEntry, settings);
    if (!isDue(dueIso, now)) {
      if (prevEntry.sleep) {
        endRun(`${who.name} is sleeping in scene (paused for continuity until ${prevEntry.sleep.label || 'wake-up'}).`);
      }
      endRun(`Nothing due yet for ${who.name}.`);
    }
  }

  // If user pressed "Resume scene / Wake" on a sleeping Kin, clear sleep pause and read fresh state
  const baseEntry = op === 'wake' ? { ...prevEntry, sleep: null } : prevEntry;

  let rawAnswer = '';
  try {
    rawAnswer = askKin(who.id, buildPrompt(who.name));
  } catch (e) {
    const failures = (baseEntry.failures || 0) + 1;
    const serverFailures = (baseEntry.serverFailures || 0) + 1;
    const isMaint = /maintenance|downtime|outage/i.test(e.message);
    const delayS = isMaint ? 1800 : Math.min(3600, settings.intervalS * Math.pow(2, Math.min(4, failures - 1)));
    const nextEntry = {
      ...baseEntry,
      name: who.name,
      lastRunAt: now.toISOString(),
      failures,
      serverFailures,
      errorKind: isMaint ? 'maintenance' : 'server',
      error: e.message,
      retryAt: new Date(now.getTime() + delayS * 1000).toISOString(),
    };
    try { saveKinEntry(who.id, nextEntry); } catch {}
    endRun(`Could not ask ${who.name}: ${e.message}`, true);
  }

  const parsed = parseReading(rawAnswer);
  if (!parsed.ok) {
    const failures = (baseEntry.failures || 0) + 1;
    const delayS = Math.min(3600, Math.max(TICK_S, settings.intervalS));
    const nextEntry = {
      ...baseEntry,
      name: who.name,
      lastRunAt: now.toISOString(),
      failures,
      serverFailures: 0,
      errorKind: 'answer',
      error: parsed.error,
      retryAt: new Date(now.getTime() + delayS * 1000).toISOString(),
    };
    try { saveKinEntry(who.id, nextEntry); } catch {}
    endRun(`${who.name}'s answer could not be parsed.`, true);
  }

  const reading = {
    ...parsed.reading,
    at: now.toISOString(),
  };

  const mark = sentenceMark(reading.doing);
  let sleep = null;
  let sleptOn = baseEntry.sleptOn;

  if (parsed.sleeping && op !== 'wake') {
    if (baseEntry.sleep) {
      sleep = baseEntry.sleep;
    } else if (baseEntry.sleptOn !== mark) {
      sleep = planSleepPause(parsed.wakeAtText, now);
      sleptOn = mark;
    }
  } else {
    sleep = null;
    if (!parsed.sleeping) sleptOn = null;
  }

  const nextEntry = {
    name: who.name,
    reading,
    lastRunAt: now.toISOString(),
    retryAt: null,
    failures: 0,
    serverFailures: 0,
    errorKind: null,
    error: null,
    sleep,
    sleptOn,
  };

  try {
    saveKinEntry(who.id, nextEntry);
  } catch (e) {
    endRun(`Could not save status.json: ${e.message}`, true);
  }

  const summary = `${who.name}: ${reading.location} ${reading.doing} ${reading.outfit}${sleep ? ` (Sleeping in scene; auto-updates paused until ${sleep.label}.)` : ''}`;
  endRun(summary, false);
}

main();
