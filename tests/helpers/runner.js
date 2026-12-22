'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const MAIN_JS = path.join(REPO_ROOT, 'main.js');
const APP_JS = path.join(REPO_ROOT, 'screen', 'app.js');
const CLOCK_PRELOAD = path.join(__dirname, 'clock-preload.js');
const MOCK_KIN = path.join(__dirname, 'mock-kin.js');
const { dispatchMockKin } = require('./mock-kin');
const MAIN_JS_SRC = fs.readFileSync(MAIN_JS, 'utf8');
const MAIN_SCRIPT = new vm.Script(MAIN_JS_SRC, { filename: MAIN_JS });

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  return raw.split('\n').map((line) => JSON.parse(line));
}

function readJsonlIncremental(filePath, state) {
  if (!fs.existsSync(filePath)) return state.items;
  const stat = fs.statSync(filePath);
  if (stat.size <= state.offset) return state.items;
  const fd = fs.openSync(filePath, 'r');
  try {
    const len = stat.size - state.offset;
    const buf = Buffer.allocUnsafe(len);
    fs.readSync(fd, buf, 0, len, state.offset);
    state.offset = stat.size;
    const text = buf.toString('utf8').trim();
    if (text) {
      for (const line of text.split('\n')) {
        if (line) state.items.push(JSON.parse(line));
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  return state.items;
}

function createHarness(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clotheskin-test-'));
  const filesDir = path.join(dir, 'files');
  fs.mkdirSync(filesDir, { recursive: true });

  const kins = options.kins || [{ id: 'kin-1', name: 'Clara' }];
  fs.writeFileSync(path.join(dir, 'kins.json'), JSON.stringify(kins), 'utf8');
  fs.writeFileSync(path.join(dir, 'ask-queue.json'), '[]', 'utf8');

  if (options.defaultAsk !== undefined) {
    fs.writeFileSync(path.join(dir, 'ask-default.json'), JSON.stringify(options.defaultAsk), 'utf8');
  }

  function storagePath(rel) {
    return path.join(filesDir, rel);
  }

  function setSettings(obj) {
    const p = storagePath('settings.json');
    fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8');
  }

  function getSettings() {
    const p = storagePath('settings.json');
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }

  function safeReadJson(getter) {
    try {
      return getter();
    } catch {
      return null;
    }
  }

  function setStatus(obj) {
    const p = storagePath('status.json');
    fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8');
  }

  function getStatus() {
    const p = storagePath('status.json');
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }

  function enqueueAsk(...responses) {
    const queuePath = path.join(dir, 'ask-queue.json');
    const queue = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
    for (const r of responses) {
      if (typeof r === 'string') {
        queue.push({ ok: true, text: r });
      } else {
        queue.push(r);
      }
    }
    fs.writeFileSync(queuePath, JSON.stringify(queue), 'utf8');
  }

  function setDefaultAsk(response) {
    const val = typeof response === 'string' ? { ok: true, text: response } : response;
    fs.writeFileSync(path.join(dir, 'ask-default.json'), JSON.stringify(val), 'utf8');
  }

  function setKins(nextKins) {
    fs.writeFileSync(path.join(dir, 'kins.json'), JSON.stringify(nextKins), 'utf8');
  }

  function setRawFile(relPath, rawString) {
    const p = storagePath(relPath);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, String(rawString), 'utf8');
  }

  function getRawFile(relPath) {
    const p = storagePath(relPath);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p, 'utf8');
  }

  function setOptionalJson(fileName, objOrNull) {
    const p = path.join(dir, fileName);
    if (objOrNull === null || objOrNull === undefined) {
      try { fs.unlinkSync(p); } catch {}
      return;
    }
    fs.writeFileSync(p, JSON.stringify(objOrNull), 'utf8');
  }

  function setFileGetError(mapOrNull) {
    setOptionalJson('files-get-error.json', mapOrNull);
  }

  function setFilePutError(mapOrNull) {
    setOptionalJson('files-put-error.json', mapOrNull);
  }

  function setEndError(textOrNull) {
    const p = path.join(dir, 'end-error.txt');
    if (textOrNull === null || textOrNull === undefined) {
      try { fs.unlinkSync(p); } catch {}
      return;
    }
    fs.writeFileSync(p, String(textOrNull), 'utf8');
  }

  function setKinsError(textOrNull) {
    const p = path.join(dir, 'kins-error.txt');
    if (textOrNull === null || textOrNull === undefined) {
      try { fs.unlinkSync(p); } catch {}
      return;
    }
    fs.writeFileSync(p, String(textOrNull), 'utf8');
  }

  const onAsk = typeof options.onAsk === 'function' ? options.onAsk : null;
  const inMemoryLogs = Boolean(options.inMemoryLogs);
  const callsLog = { offset: 0, items: [] };
  const endsLog = { offset: 0, items: [] };
  let totalAskCount = 0;

  function runInProcess({ event, now }) {
    const callsPath = path.join(dir, 'calls.jsonl');
    const endsPath = path.join(dir, 'ends.jsonl');
    const prevCalls = inMemoryLogs ? callsLog.items.length : readJsonlIncremental(callsPath, callsLog).length;
    const prevEnds = inMemoryLogs ? endsLog.items.length : readJsonlIncremental(endsPath, endsLog).length;

    const nowStr = now instanceof Date ? now.toISOString() : (now !== undefined ? String(now) : '');
    const FixedDate = nowStr ? makeFixedDateClass(nowStr) : Date;
    const stdinStr = event !== undefined ? (typeof event === 'string' ? event : JSON.stringify(event)) : '';

    let stderrBuf = '';
    let exitCode = 0;
    const exitSentinel = Symbol('exit');

    const fakeFs = Object.create(fs);
    fakeFs.readFileSync = (p, enc) => {
      if (p === 0) return stdinStr;
      return fs.readFileSync(p, enc);
    };

    const fakeChildProcess = {
      spawnSync(cmd, argv) {
        const kinArgs = cmd === process.execPath && argv[0] === MOCK_KIN ? argv.slice(1) : argv;
        if (onAsk && kinArgs[0] === 'ask') {
          let idx = 1;
          let kinId = null;
          if (kinArgs[idx] === '--kin') {
            kinId = kinArgs[idx + 1] || null;
            idx += 2;
          }
          const prompt = kinArgs.slice(idx).join(' ');
          const entry = { at: nowStr || null, kinId, prompt };
          totalAskCount++;
          if (inMemoryLogs) {
            callsLog.items.push(entry);
          } else {
            fs.appendFileSync(callsPath, `${JSON.stringify(entry)}\n`, 'utf8');
          }
          const resp = onAsk(entry);
          if (typeof resp === 'string') {
            return { status: 0, stdout: resp, stderr: '', error: null, signal: null };
          }
          if (resp && resp.ok === false) {
            const stderrText = typeof resp.stderr === 'string'
              ? (resp.stderr ? `${resp.stderr}\n` : '')
              : 'Mock ask failure\n';
            return {
              status: resp.status !== undefined ? resp.status : 1,
              stdout: '',
              stderr: stderrText,
              error: resp.error ? new Error(resp.error) : null,
              signal: resp.signal || null,
            };
          }
          const outText = resp && typeof resp.text === 'string' ? resp.text : JSON.stringify(resp);
          return { status: 0, stdout: outText, stderr: '', error: null, signal: null };
        }

        if (inMemoryLogs && kinArgs[0] === 'end') {
          let failed = false;
          let idx = 1;
          if (kinArgs[idx] === '--failed') {
            failed = true;
            idx += 1;
          }
          endsLog.items.push({ failed, message: kinArgs.slice(idx).join(' ') });
          return { status: 0, stdout: '', stderr: '', error: null, signal: null };
        }

        const r = dispatchMockKin(kinArgs, { stateDir: dir, nowStr: nowStr || null });
        if (kinArgs[0] === 'ask') totalAskCount++;
        return {
          status: r.status,
          stdout: r.stdout,
          stderr: r.stderr,
          error: r.error ? new Error(r.error) : null,
          signal: r.signal || null,
        };
      },
    };

    const fakeProcess = {
      env: { ...process.env, KIN_BIN: MOCK_KIN, MOCK_STATE_DIR: dir, MOCK_NOW: nowStr },
      stdin: { isTTY: false },
      pid: process.pid,
      execPath: process.execPath,
      exitCode: 0,
      exit(code) {
        exitCode = code !== undefined ? code : (fakeProcess.exitCode || 0);
        throw exitSentinel;
      },
    };

    const fakeConsole = {
      log: () => {},
      warn: () => {},
      error: (...parts) => { stderrBuf += `${parts.join(' ')}\n`; },
    };

    const fakeRequire = (mod) => {
      if (mod === 'child_process') return fakeChildProcess;
      if (mod === 'fs') return fakeFs;
      if (mod === 'os') return os;
      if (mod === 'path') return path;
      return require(mod);
    };

    const context = {
      require: fakeRequire,
      process: fakeProcess,
      console: fakeConsole,
      Date: FixedDate,
      Math,
      JSON,
      Array,
      Object,
      String,
      Number,
      Boolean,
      Error,
      RegExp,
      Promise,
      isNaN,
      setTimeout,
      clearTimeout,
    };
    context.globalThis = context;

    try {
      MAIN_SCRIPT.runInNewContext(context);
      exitCode = fakeProcess.exitCode || 0;
    } catch (err) {
      if (err !== exitSentinel) throw err;
    }

    const allCalls = inMemoryLogs ? callsLog.items : readJsonlIncremental(callsPath, callsLog);
    const allEnds = inMemoryLogs ? endsLog.items : readJsonlIncremental(endsPath, endsLog);
    const newCalls = allCalls.slice(prevCalls);
    const newEnds = allEnds.slice(prevEnds);

    return {
      status: exitCode,
      stdout: '',
      stderr: stderrBuf,
      error: null,
      end: newEnds[newEnds.length - 1] || null,
      ends: newEnds,
      askedThisRun: newCalls.length > 0,
      askCountThisRun: newCalls.length,
      totalAsks: inMemoryLogs ? totalAskCount : allCalls.length,
      calls: allCalls,
      newCalls,
      settings: safeReadJson(getSettings),
      statusDoc: safeReadJson(getStatus),
    };
  }

  function runSubprocess({ event, now }) {
    const callsPath = path.join(dir, 'calls.jsonl');
    const endsPath = path.join(dir, 'ends.jsonl');
    const prevCalls = readJsonl(callsPath).length;
    const prevEnds = readJsonl(endsPath).length;

    const nowStr = now instanceof Date ? now.toISOString() : (now !== undefined ? String(now) : '');
    const res = spawnSync(
      process.execPath,
      ['-r', CLOCK_PRELOAD, MAIN_JS],
      {
        cwd: REPO_ROOT,
        input: event !== undefined ? (typeof event === 'string' ? event : JSON.stringify(event)) : '',
        encoding: 'utf8',
        env: {
          ...process.env,
          KIN_BIN: MOCK_KIN,
          MOCK_STATE_DIR: dir,
          MOCK_NOW: nowStr,
        },
        timeout: 15000,
      }
    );

    const allCalls = readJsonl(callsPath);
    const allEnds = readJsonl(endsPath);
    const newCalls = allCalls.slice(prevCalls);
    const newEnds = allEnds.slice(prevEnds);

    return {
      status: res.status,
      stdout: res.stdout || '',
      stderr: res.stderr || '',
      error: res.error || null,
      end: newEnds[newEnds.length - 1] || null,
      ends: newEnds,
      askedThisRun: newCalls.length > 0,
      askCountThisRun: newCalls.length,
      totalAsks: allCalls.length,
      calls: allCalls,
      newCalls,
      settings: safeReadJson(getSettings),
      statusDoc: safeReadJson(getStatus),
    };
  }

  const run = options.subprocess ? runSubprocess : runInProcess;

  function cleanup() {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  if (options.settings !== undefined) setSettings(options.settings);
  if (options.status !== undefined) setStatus(options.status);

  return {
    dir,
    setSettings,
    getSettings,
    setStatus,
    getStatus,
    setKins,
    setRawFile,
    getRawFile,
    setFileGetError,
    setFilePutError,
    setEndError,
    setKinsError,
    enqueueAsk,
    setDefaultAsk,
    run,
    runSubprocess,
    cleanup,
  };
}

function sceneJson(overrides = {}) {
  return JSON.stringify({
    location: 'in the living room',
    pose: 'sitting on the sofa',
    action: 'reading a book',
    outfit: 'white cotton shirt and dark jeans',
    makeup: '',
    sleeping: false,
    wake_at: '',
    ...overrides,
  });
}

// ---------------------------------------------------------------- lightweight screen/app.js harness

class FakeTextNode {
  constructor(text) {
    this.nodeType = 3;
    this.textContent = String(text);
  }
}

class FakeElement {
  constructor(tag) {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = {};
    this.children = [];
    this.listeners = {};
    this.innerHTML = '';
    this.className = '';
    this._text = null;
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'class') this.className = String(v);
  }
  getAttribute(k) {
    return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
  }
  removeAttribute(k) {
    delete this.attrs[k];
    if (k === 'class') this.className = '';
  }
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...nodes) {
    this.children = nodes;
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  dispatchEvent(type, ev = {}) {
    const list = this.listeners[type] || [];
    const eventObj = { target: this, currentTarget: this, type, ...ev };
    for (const fn of list) fn(eventObj);
  }
  get textContent() {
    if (this._text !== null) return this._text;
    return this.children.map((c) => c.textContent || '').join('');
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  findAll(predicate, acc = []) {
    if (predicate(this)) acc.push(this);
    for (const child of this.children) {
      if (child instanceof FakeElement) child.findAll(predicate, acc);
    }
    return acc;
  }
}

function makeFixedDateClass(nowIso) {
  const RealDate = Date;
  const fixedMs = typeof nowIso === 'number' ? nowIso : RealDate.parse(nowIso);
  if (Number.isNaN(fixedMs)) throw new Error(`Invalid nowIso: ${nowIso}`);

  function MockDate(...args) {
    if (!new.target) return new RealDate(fixedMs).toString();
    if (args.length === 0) return new RealDate(fixedMs);
    return new RealDate(...args);
  }
  MockDate.prototype = RealDate.prototype;
  Object.setPrototypeOf(MockDate, RealDate);
  MockDate.now = () => fixedMs;
  MockDate.parse = (v) => RealDate.parse(v);
  MockDate.UTC = (...a) => RealDate.UTC(...a);
  return MockDate;
}

async function flushMicrotasks(rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

async function createScreenHarness(options = {}) {
  const nowIso = options.nowIso || '2026-11-21T15:00:00.000Z';
  const files = {
    'settings.json': options.settings !== undefined
      ? (typeof options.settings === 'string' ? options.settings : JSON.stringify(options.settings))
      : null,
    'status.json': options.status !== undefined
      ? (typeof options.status === 'string' ? options.status : JSON.stringify(options.status))
      : null,
  };
  const kins = options.kins || [{ id: 'kin-1', name: 'Clara' }];
  const currentKinId = options.currentKinId || null;
  const syncKinsReply = Boolean(options.syncKinsReply);
  const standalone = Boolean(options.standalone);
  const throwOnPostMessage = Boolean(options.throwOnPostMessage);
  const onPostMessage = typeof options.onPostMessage === 'function' ? options.onPostMessage : null;

  const root = new FakeElement('main');
  root.setAttribute('id', 'app');
  const htmlEl = new FakeElement('html');
  const messageHandlers = [];
  const posted = [];
  const writes = [];
  const intervals = new Map();
  const timeouts = new Map();
  let timerSeq = 1;

  const windowObj = {
    addEventListener(type, fn) {
      if (type === 'message') messageHandlers.push(fn);
    },
    parent: null,
  };

  function deliverMessage(data, source = windowObj.parent) {
    for (const fn of messageHandlers) fn({ data, source });
  }

  windowObj.parent = standalone ? windowObj : {
    postMessage(msg) {
      if (throwOnPostMessage) {
        throw new Error('SecurityError: postMessage blocked');
      }
      posted.push(msg);
      if (!msg || typeof msg !== 'object') return;
      if (onPostMessage && onPostMessage(msg, { deliverMessage, files, writes }) === true) {
        return;
      }
      if (msg.kin === 'kins') {
        const reply = () => deliverMessage({ kin: 'kins', kins, current: currentKinId });
        if (syncKinsReply) {
          reply();
        } else {
          // Reply after initial settings.json read resolves (matches normal host ordering and avoids
          // triggering screen/app.js's early saveSettings overwrite race when kins arrives first).
          Promise.resolve().then(reply);
        }
      } else if (msg.kin === 'files.read') {
        const body = Object.prototype.hasOwnProperty.call(files, msg.path) ? files[msg.path] : null;
        deliverMessage({ kin: 'files.read', path: msg.path, body });
      } else if (msg.kin === 'files.write') {
        files[msg.path] = msg.body;
        writes.push({ path: msg.path, body: msg.body });
        deliverMessage({ kin: 'files.write', path: msg.path, ok: true });
      }
    },
  };

  const documentObj = {
    documentElement: htmlEl,
    visibilityState: 'visible',
    getElementById(id) {
      return id === 'app' ? root : null;
    },
    createElement(tag) {
      return new FakeElement(tag);
    },
    createTextNode(text) {
      return new FakeTextNode(text);
    },
  };

  const FixedDate = makeFixedDateClass(nowIso);
  const context = {
    window: windowObj,
    document: documentObj,
    Date: FixedDate,
    Intl,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Promise,
    Error,
    isNaN,
    setTimeout: (fn) => {
      const id = timerSeq++;
      timeouts.set(id, fn);
      return id;
    },
    clearTimeout: (id) => {
      timeouts.delete(id);
    },
    setInterval: (fn) => {
      const id = timerSeq++;
      intervals.set(id, fn);
      return id;
    },
    clearInterval: (id) => {
      intervals.delete(id);
    },
  };
  context.globalThis = context;

  const code = fs.readFileSync(APP_JS, 'utf8');
  vm.runInNewContext(code, context, { filename: 'screen/app.js' });
  await flushMicrotasks(12);

  async function runIntervals() {
    for (const fn of Array.from(intervals.values())) {
      fn();
    }
    await flushMicrotasks(12);
  }

  async function runTimeouts() {
    const entries = Array.from(timeouts.entries());
    timeouts.clear();
    for (const [, fn] of entries) {
      fn();
    }
    await flushMicrotasks(12);
  }

  async function flush(rounds = 12) {
    await flushMicrotasks(rounds);
  }

  function getText() {
    return root.textContent;
  }

  function findByClass(cls) {
    return root.findAll((el) => el.className.split(/\s+/).includes(cls));
  }

  function findById(id) {
    return root.findAll((el) => el.getAttribute('id') === id)[0] || null;
  }

  function formatExpectedTime(iso) {
    return new FixedDate(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return {
    root,
    htmlEl,
    posted,
    writes,
    files,
    getText,
    findByClass,
    findById,
    formatExpectedTime,
    deliverMessage,
    runIntervals,
    runTimeouts,
    flush,
    getTimerCounts: () => ({ intervals: intervals.size, timeouts: timeouts.size }),
  };
}

module.exports = {
  REPO_ROOT,
  createHarness,
  createScreenHarness,
  sceneJson,
};
