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
  if (!r.error) {
    const stderr = String(r.stderr || '');
    const isNotFound = !/\b5\d\d\b/.test(stderr)
      && /(?:^\s*404\b|\bhttp(?:\/[\d.]+)?\s*404\b|\bstatus(?:\s*code)?[:=\s]+404\b|\b404\s+not\s+found\b|\bnot\s+found\b)/i.test(stderr);
    if (isNotFound) return null;
  }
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

function isSafeKinId(id) {
  return typeof id === 'string' && id.length > 0 && !id.startsWith('-') && !/[\x00-\x1f\x7f]/.test(id);
}

function askKin(kinId, prompt) {
  const useKinFlag = isSafeKinId(kinId) && kinId !== 'default' && kinId !== 'auto';
  const args = ['ask', ...(useKinFlag ? ['--kin', kinId] : []), prompt];
  return callKin(args, 90000);
}

// ---------------------------------------------------------------- helpers

function safeSlice(str, max) {
  if (str.length <= max) return str;
  if (max <= 0) return '';
  let end = max;
  const code = str.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return str.slice(0, end);
}

function oneLine(s, max = 500) {
  const clean = String(s ?? '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x00/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\x01-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  return `${safeSlice(clean, Math.max(1, max - 1)).trimEnd()}…`;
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
  if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return DEFAULT_INTERVAL_S;
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_INTERVAL_S;
  let best = INTERVAL_STEPS[0];
  for (const step of INTERVAL_STEPS) {
    if (Math.abs(step - n) < Math.abs(best - n)) best = step;
  }
  return best;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function parseStoredJson(raw, label) {
  if (raw === null || raw === undefined) return {};
  if (typeof raw === 'object') return raw;
  const str = String(raw).trim();
  if (!str) return {};
  try {
    return JSON.parse(str);
  } catch (e) {
    throw new Error(`Invalid JSON in ${label}: ${e.message}`);
  }
}

function parseIsoOrNull(v) {
  if (typeof v !== 'string') return null;
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function normalizeSettings(raw) {
  let o = parseStoredJson(raw, SETTINGS_FILE);
  if (!o || typeof o !== 'object' || Array.isArray(o)) o = {};
  return {
    v: 1,
    kinId: typeof o.kinId === 'string' && o.kinId.trim() ? safeSlice(o.kinId.trim(), 120) : null,
    autoState: ['running', 'paused', 'stopped'].includes(o.autoState) ? o.autoState : 'stopped',
    intervalS: snapInterval(o.intervalS),
    tz: typeof o.tz === 'string' && o.tz.trim() ? o.tz.trim() : 'UTC',
    theme: o.theme === 'sage' ? 'sage' : 'warm',
    stoppedAt: parseIsoOrNull(o.stoppedAt),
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
        at: parseIsoOrNull(r.at) || new Date().toISOString(),
      }
    : null;
  const s = e.sleep && typeof e.sleep === 'object' ? e.sleep : null;
  const wakeAtIso = s ? parseIsoOrNull(s.wakeAt) : null;
  const untilIso = s ? parseIsoOrNull(s.until) : null;
  const sleep = wakeAtIso && untilIso
    ? { wakeAt: wakeAtIso, until: untilIso, label: typeof s.label === 'string' ? oneLine(s.label, 20) : '' }
    : null;
  return {
    name: typeof e.name === 'string' && e.name.trim() ? safeSlice(e.name.trim(), 120) : null,
    reading,
    lastRunAt: parseIsoOrNull(e.lastRunAt),
    retryAt: parseIsoOrNull(e.retryAt),
    failures: Number.isInteger(e.failures) && e.failures > 0 ? Math.min(e.failures, 99) : 0,
    serverFailures: Number.isInteger(e.serverFailures) && e.serverFailures > 0 ? Math.min(e.serverFailures, 99) : 0,
    errorKind: ['server', 'maintenance', 'answer'].includes(e.errorKind) ? e.errorKind : null,
    error: typeof e.error === 'string' && e.error.trim() ? oneLine(e.error.trim(), 400) : null,
    sleep,
    sleptOn: typeof e.sleptOn === 'string' ? e.sleptOn : null,
  };
}

function normalizeStatus(raw) {
  const o = parseStoredJson(raw, STATUS_FILE);
  const kins = {};
  if (o && typeof o === 'object' && o.kins && typeof o.kins === 'object' && !Array.isArray(o.kins)) {
    for (const [id, entry] of Object.entries(o.kins)) {
      if (id && typeof id === 'string' && id !== '__proto__' && id !== 'prototype') {
        kins[id] = normalizeEntry(entry);
      }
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

function normKey(k) {
  return String(k ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

const LOCATION_ALIASES = ['location', 'place', 'where', 'room', 'local', 'localizacao'];
const POSE_ALIASES = ['pose', 'position', 'posture', 'stance', 'posicao', 'postura'];
const ACTION_ALIASES = ['action', 'activity', 'doing', 'currentaction', 'acao', 'fazendo'];
const OUTFIT_ALIASES = ['outfit', 'clothes', 'clothing', 'wearing', 'attire', 'dress', 'roupa', 'roupas'];
const SLOT_ALIASES = ['headwear', 'topwear', 'bottomwear', 'footwear', 'footunderwear', 'topunderwear', 'bottomunderwear', 'accessories', 'bags', 'top', 'bottom', 'shoes', 'jacket', 'dress'];
const MAKEUP_ALIASES = ['makeup', 'cosmetics', 'maquiagem'];
const SLEEP_ALIASES = ['sleeping', 'asleep', 'issleeping'];
const WAKE_ALIASES = ['wakeat', 'wake', 'waketime', 'wakeup', 'until'];
const KNOWN_SCENE_KEYS = new Set([
  ...LOCATION_ALIASES,
  ...POSE_ALIASES,
  ...ACTION_ALIASES,
  ...OUTFIT_ALIASES,
  ...SLOT_ALIASES,
  ...MAKEUP_ALIASES,
  ...SLEEP_ALIASES,
  ...WAKE_ALIASES,
]);

function hasSceneKey(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  for (const k of Object.keys(obj)) {
    const n = normKey(k);
    if (KNOWN_SCENE_KEYS.has(n) || n.endsWith('accessory')) return true;
  }
  return false;
}

function cleanField(v, maxLen = 220, depth = 0) {
  if (depth > 4) return '';
  if (Array.isArray(v)) {
    const items = v.map((x) => cleanField(x, 80, depth + 1)).filter(Boolean);
    return safeSlice(items.join(', '), maxLen);
  }
  if (v && typeof v === 'object') {
    const items = Object.values(v).map((x) => cleanField(x, 80, depth + 1)).filter(Boolean);
    return safeSlice(items.join(', '), maxLen);
  }
  if (typeof v !== 'string') return '';
  const s = oneLine(v, maxLen)
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/[.;:,]+$/, '')
    .trim();
  if (!s || PLACEHOLDER_RE.test(s)) return '';
  return s;
}

function findJsonObjectCandidates(text) {
  const results = [];
  const len = text.length;
  let i = 0;
  while (i < len) {
    if (text[i] !== '{') {
      i++;
      continue;
    }
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let j = i; j < len; j++) {
      const ch = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            end = j;
            break;
          }
        }
      }
    }
    if (end > i) {
      try {
        const parsed = JSON.parse(text.slice(i, end + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          results.push(parsed);
          if (results.length >= 8) break;
        }
      } catch {}
      i = end + 1;
    } else {
      i++;
    }
  }
  return results;
}

function parseKeyValueLine(line) {
  let s = line.trim();
  if (!s) return null;
  if (s[0] === '-' || s[0] === '*') {
    s = s.slice(1).trim();
  }
  const colon = s.indexOf(':');
  if (colon <= 0) return null;
  const rawKey = s.slice(0, colon).trim().replace(/^["']|["']$/g, '').trim();
  if (!rawKey || rawKey.length > 40 || !/^[a-zA-ZÀ-ÿ_ ]+$/.test(rawKey)) return null;
  const rawVal = s.slice(colon + 1).trim().replace(/,$/, '').replace(/^["']|["']$/g, '');
  if (!rawVal) return null;
  return [rawKey.toLowerCase().replace(/\s+/g, '_'), rawVal];
}

function extractJsonObject(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const parsed = JSON.parse(stripped);
    if (parsed && typeof parsed === 'object') return Array.isArray(parsed) ? parsed[0] : parsed;
  } catch {}

  const candidates = findJsonObjectCandidates(stripped);
  if (candidates.length > 0) {
    const preferred = candidates.find((c) => {
      if (hasSceneKey(c)) return true;
      const ks = Object.keys(c);
      return ks.length === 1 && hasSceneKey(c[ks[0]]);
    });
    return preferred || candidates[0];
  }

  // Linear fallback for key: value lines (no backtracking regex)
  const out = {};
  for (const line of stripped.split('\n')) {
    const kv = parseKeyValueLine(line);
    if (kv) out[kv[0]] = kv[1];
  }
  return Object.keys(out).length ? out : null;
}

const ASLEEP_RE = /\b(sleeping|asleep|napping|dozing|slumbering|fast asleep|sound asleep)\b(?!\s+(bag|pill|pills|mask|wear|shirt|quarters)\b)/i;
const NOT_ASLEEP_RE = /\b(not|never|no longer|barely|almost|going to|about to|trying to)\s+(sleeping|asleep|napping|dozing)\b|\b(awake|woke\s+up|waking\s+up|awakened|watching|petting)\b/i;

function looksAsleep(text) {
  const s = String(text ?? '');
  return ASLEEP_RE.test(s) && !NOT_ASLEEP_RE.test(s);
}

function isAsciiWordCode(c) {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function hasWholePhrase(haystack, needle) {
  const h = String(haystack ?? '').toLowerCase();
  const n = String(needle ?? '').toLowerCase().trim();
  if (!n) return false;
  let from = 0;
  while (from <= h.length - n.length) {
    const idx = h.indexOf(n, from);
    if (idx < 0) return false;
    const beforeOk = idx === 0 || !isAsciiWordCode(h.charCodeAt(idx - 1));
    const afterIdx = idx + n.length;
    const afterOk = afterIdx >= h.length || !isAsciiWordCode(h.charCodeAt(afterIdx));
    if (beforeOk && afterOk) return true;
    from = idx + 1;
  }
  return false;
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
  let o = outfit
    .replace(/^(currently\s+)?(?:(?:i am|i'm|she is|he is|they are|is)\s+)?(?:wearing|dressed in|in)(?:\s+|$)/i, '')
    .trim();
  let m = makeup
    .replace(/^(currently\s+)?(?:(?:i am|i'm|she is|he is|they are|is)\s+)?(?:wearing|with)(?:\s+|$)/i, '')
    .replace(/\s+makeup$/i, ' makeup')
    .trim();

  if (o && m) {
    const oHasMakeup = hasWholePhrase(o, m);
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

  if (!hasSceneKey(obj)) {
    return { ok: false, error: 'The Kin did not answer with recognized scene fields.' };
  }

  const getByAliases = (aliases) => {
    for (const [k, v] of Object.entries(obj)) {
      if (aliases.includes(normKey(k))) return v;
    }
    return undefined;
  };

  const locRaw = cleanField(getByAliases(LOCATION_ALIASES), 160);
  const poseRaw = cleanField(getByAliases(POSE_ALIASES), 140);
  const actRaw = cleanField(getByAliases(ACTION_ALIASES), 140);

  // Collect outfit either from direct "outfit"/"clothes" or any slot keys if the Kin used slots
  let outfitParts = [];
  const directOutfit = cleanField(getByAliases(OUTFIT_ALIASES), 320);
  if (directOutfit) outfitParts.push(directOutfit);

  let outfitLen = directOutfit ? directOutfit.length : 0;
  for (const [k, v] of Object.entries(obj)) {
    if (outfitLen > 520) break;
    const norm = normKey(k);
    if (SLOT_ALIASES.includes(norm) || norm.endsWith('accessory')) {
      const piece = cleanField(v, 140);
      if (piece && !outfitParts.some((p) => hasWholePhrase(p, piece))) {
        outfitParts.push(piece);
        outfitLen += piece.length + 2;
      }
    }
  }

  const makeupRaw = cleanField(getByAliases(MAKEUP_ALIASES), 140);
  const outfitJoined = outfitParts.join(', ');

  const location = formatLocation(locRaw);
  const doing = formatPoseAndAction(poseRaw, actRaw);
  const outfit = formatOutfitAndMakeup(outfitJoined, makeupRaw);

  const sleepingFlag = getByAliases(SLEEP_ALIASES);
  const sleepStr = typeof sleepingFlag === 'string' ? sleepingFlag.trim() : '';
  const explicitSleepTrue = sleepingFlag === true || /^(true|yes|asleep|sleeping)$/i.test(sleepStr);
  const explicitSleepFalse = sleepingFlag === false || /^(false|no|awake)$/i.test(sleepStr);
  const isSleeping = explicitSleepTrue ? true : explicitSleepFalse ? false : looksAsleep(doing);

  const wakeRaw = cleanField(getByAliases(WAKE_ALIASES), 20);

  return {
    ok: true,
    reading: { location, doing, outfit },
    sleeping: isSleeping,
    wakeAtText: wakeRaw || '07:30',
  };
}

function getZoneParts(date, timeZone) {
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || 'UTC',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  const map = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = Number(part.value);
  }
  if (map.hour === 24) map.hour = 0;
  return map;
}

function zonedLocalToUtcMs(y, m, d, h, min, timeZone) {
  const targetAsUtc = Date.UTC(y, m - 1, d, h, min, 0, 0);
  let guess = targetAsUtc;
  for (let i = 0; i < 2; i++) {
    const p = getZoneParts(new Date(guess), timeZone);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second || 0, 0);
    guess += targetAsUtc - localAsUtc;
  }
  return guess;
}

function planSleepPause(wakeText, nowDate, timeZone) {
  // Parse HH:MM (default 07:30) in the user's configured timezone
  const m = String(wakeText || '07:30').trim().match(/^(\d{1,2})[:.h](\d{2})$/);
  const h = m ? Math.min(23, Math.max(0, Number(m[1]))) : 7;
  const min = m ? Math.min(59, Math.max(0, Number(m[2]))) : 30;
  const label = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

  const tz = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : 'UTC';
  const nowParts = getZoneParts(nowDate, tz);
  let targetMs = zonedLocalToUtcMs(nowParts.year, nowParts.month, nowParts.day, h, min, tz);
  if (targetMs <= nowDate.getTime()) {
    const nextDay = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + 1));
    targetMs = zonedLocalToUtcMs(nextDay.getUTCFullYear(), nextDay.getUTCMonth() + 1, nextDay.getUTCDate(), h, min, tz);
  }
  const diffMs = targetMs - nowDate.getTime();
  const clampedMs = Math.min(12 * 3600 * 1000, Math.max(30 * 60 * 1000, diffMs));
  const wakeAtIso = new Date(nowDate.getTime() + clampedMs).toISOString();
  return {
    wakeAt: wakeAtIso,
    until: wakeAtIso,
    label,
  };
}

function computeRetryDelayS({ intervalS, failures, isMaint, isPermanent }) {
  const base = Math.max(TICK_S, intervalS);
  if (isPermanent && failures >= 5) {
    return Math.max(base, 6 * 3600);
  }
  if (isMaint) {
    const maintBase = Math.max(1800, base);
    return Math.min(Math.max(7200, base), maintBase * Math.pow(2, Math.min(3, Math.max(0, failures - 1))));
  }
  const cap = Math.max(3600, base);
  return Math.min(cap, base * Math.pow(2, Math.min(4, Math.max(0, failures - 1))));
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

  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    endRun('Clotheskin received invalid event JSON on stdin.', true);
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
    const triggerLabel = typeof event.trigger === 'string' && event.trigger.trim() ? event.trigger.trim() : 'unknown';
    endRun(`Nothing to do for trigger "${triggerLabel}".`);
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

  const input = event.input && typeof event.input === 'object' && !Array.isArray(event.input) ? event.input : {};
  const explicitEventKin = typeof event.kin === 'string' ? event.kin.trim() : '';
  const explicitInputKin = typeof input.kin === 'string' ? input.kin.trim() : '';
  if (explicitEventKin.startsWith('-') || explicitInputKin.startsWith('-')) {
    endRun('Invalid Kin id.', true);
  }
  const requestedId = explicitEventKin
    || (explicitInputKin && explicitInputKin !== 'auto' ? explicitInputKin : '')
    || settings.kinId
    || '';

  let who = requestedId ? roster.find((k) => k.id === requestedId) : null;
  if (!who && roster.length > 0) {
    who = roster[0];
  } else if (!who) {
    const fallbackId = isSafeKinId(requestedId) ? requestedId : 'default';
    const existingName = hasOwn(status.kins, fallbackId) && status.kins[fallbackId].name;
    who = { id: fallbackId, name: existingName || 'Companion' };
  }

  // Persist selected Kin in settings.json only when resolved from a real roster
  // (never poison settings.kinId with synthetic "default", and heal detached IDs).
  const settingsKinInRoster = settings.kinId && roster.some((k) => k.id === settings.kinId);
  if (roster.length > 0 && settings.kinId !== who.id && (!settings.kinId || roster.length === 1 || !settingsKinInRoster)) {
    try {
      settings.kinId = who.id;
      putFile(SETTINGS_FILE, settings);
    } catch {}
  }

  const existingEntry = hasOwn(status.kins, who.id) ? status.kins[who.id] : normalizeEntry({ name: who.name });
  const prevEntry = afterStop(existingEntry, settings);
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
    const isPermanent = /\b(401|403)\b|unauthorized|forbidden|missing.*grant|revoked/i.test(e.message);
    const delayS = computeRetryDelayS({
      intervalS: settings.intervalS,
      failures,
      isMaint,
      isPermanent,
    });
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
    let persistNote = '';
    try {
      saveKinEntry(who.id, nextEntry);
    } catch (saveErr) {
      persistNote = ` (could not save status.json: ${saveErr.message})`;
    }
    endRun(`Could not ask ${who.name}: ${e.message}${persistNote}`, true);
  }

  const parsed = parseReading(rawAnswer);
  if (!parsed.ok) {
    const failures = (baseEntry.failures || 0) + 1;
    const delayS = computeRetryDelayS({
      intervalS: settings.intervalS,
      failures,
      isMaint: false,
      isPermanent: false,
    });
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
    let persistNote = '';
    try {
      saveKinEntry(who.id, nextEntry);
    } catch (saveErr) {
      persistNote = ` (could not save status.json: ${saveErr.message})`;
    }
    endRun(`${who.name}'s answer could not be parsed.${persistNote}`, true);
  }

  const reading = {
    ...parsed.reading,
    at: now.toISOString(),
  };

  const mark = sentenceMark(reading.doing);
  const activeBaseSleep = baseEntry.sleep && Date.parse(baseEntry.sleep.until) > now.getTime()
    ? baseEntry.sleep
    : null;
  let sleep = null;
  let sleptOn = baseEntry.sleptOn;

  if (parsed.sleeping && op !== 'wake') {
    if (activeBaseSleep) {
      sleep = activeBaseSleep;
    } else if (baseEntry.sleep) {
      // Previous sleep window already expired while Kin is still sleeping:
      // clear sleep and follow normal intervalS instead of polling every 15m.
      sleep = null;
      sleptOn = mark;
    } else if (baseEntry.sleptOn !== mark) {
      sleep = planSleepPause(parsed.wakeAtText, now, settings.tz);
      sleptOn = mark;
    }
  } else {
    sleep = null;
    if (parsed.sleeping && op === 'wake') sleptOn = mark;
    else if (!parsed.sleeping) sleptOn = null;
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
