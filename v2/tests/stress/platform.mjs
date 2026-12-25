// A Kindroid of its own on 127.0.0.1, over real HTTP. The official `kin` command of a run talks to it, and so can a page
// that plays Kindroid's for the panel. It keeps the files, knows the Kins, answers for them, and fails as it is told to.
//
// Its routes are the ones in the source of kin.mjs, its limits the ones in the Workshop guide. Neither says these, so they
// are assumed:
// - An error carries { error: { message } }, and only 429 a Retry-After. `kin` prints the message, never that header.
// - A write that is refused with 429 does not count as a write. The panel and the run share the limit of a file.
// - A question to a Kin that is not attached is 404, and a text that is too long is 400.
// - A run and the panel use the same routes. How Kindroid's own page does it is not known.
import { createServer } from 'node:http';
import { Drawers } from './drawers.mjs';
import { PRIVATE } from './world.mjs';

const HOST = '127.0.0.1';
const PROGRAM = 'clotheskin-stress';
/** Below the ports that a system gives away by itself, so none is taken while the platform is down. */
const PORTS = { first: 20000, count: 12000 };
const WRITE_EVERY_MS = 1000; // one file, whoever writes it
const ASK_LENGTH = 8000;
const HUGE = 'x'.repeat(5 * 2 ** 20);
const GARBAGE = '\u0000<html>\ud83d not JSON {"text":';

/** What an answer can be instead of what it should be. */
const BODIES = { empty: () => '', half: (body) => body.slice(0, Math.ceil(body.length / 2)), garbage: () => GARBAGE, huge: () => HUGE };

/**
 * How a call can go wrong. A fault is one of these, or { ms } for a slow answer; `ms` goes with any other too, and so does
 * `until`, a promise: the call waits for it.
 * `closes` answers well, and then nobody can connect until `up()`: the outage that begins in the middle of a run.
 */
export const FAULTS = {
  ...Object.fromEntries([400, 401, 403, 404, 408, 429, 500, 502, 503, 504].map((status) => [status, { status }])),
  reset: { ends: 'reset' }, // cut off before it was done
  lost: { ends: 'lost' }, // done, but the answer never came
  cut: { ends: 'cut' }, // cut off in the middle of the answer
  never: { ends: 'never' }, // no answer, and no end
  ...Object.fromEntries(Object.keys(BODIES).map((body) => [body, { body }])),
  closes: { closes: true },
};

const good = (body, type = 'application/json') => ({ status: 200, body, type });
const refused = (status) => ({ status, body: JSON.stringify({ error: { message: `${PRIVATE} raw error` } }), type: 'application/json' });
const OK = good('{"ok":true}');

/** Which call of the app a request is, as { call, path, body, run }, or null for a route that the app has no use for. */
function callOf(method, url, body) {
  const { pathname } = new URL(url, `http://${HOST}`);
  const files = `/files/data/${PROGRAM}/`;
  if (pathname.startsWith(files)) {
    const call = { GET: 'read', PUT: 'write' }[method];
    return call ? { call, path: decodeURIComponent(pathname.slice(files.length)), body } : null;
  }
  const parsed = () => JSON.parse(body);
  const [, run] = /^\/runs\/([^/:]+):end$/.exec(pathname) ?? [];
  if (method === 'POST' && run) return { call: 'end', path: '', run, body: parsed() };
  if (method === 'GET' && pathname === '/kin/kins') return { call: 'kins', path: '' };
  if (method === 'POST' && ['/kin/ask', '/kin/tell', '/action'].includes(pathname)) return { call: pathname.split('/').at(-1), path: '', body: parsed() };
  return null;
}

/** What each call does when nothing goes wrong. */
function effectsOf(platform) {
  const wroteAt = new Map();
  const isAttached = (id) => platform.kins.some((kin) => kin.id === id);
  return {
    read: ({ path }) => (platform.files.has(path) ? good(platform.files.get(path), 'application/octet-stream') : refused(404)),
    write: ({ path, body }) => {
      const now = platform.now();
      if (now - (wroteAt.get(path) ?? -Infinity) < WRITE_EVERY_MS) return refused(429);
      wroteAt.set(path, now);
      platform.files.set(path, body);
      return OK;
    },
    kins: ({ by }) => {
      const kins = platform.kins.map((kin) => ({ ...kin, groups: [] }));
      return good(JSON.stringify(by === 'panel' ? platform.given(kins) : { kins }));
    },
    ask: ({ body }) => {
      if (body.question.length > ASK_LENGTH) return refused(400);
      return isAttached(body.kin) ? good(JSON.stringify({ text: platform.reply(body) })) : refused(404);
    },
    tell: ({ body: { kin, key, text, ttl_hours: hours } }) => {
      platform.drawers.attach(platform.kins.map(({ id }) => id));
      const status = platform.drawers.receive({ kinId: kin, key, text, hours }, platform.now());
      return status === OK.status ? OK : refused(status);
    },
    end: () => OK,
    action: async ({ body }) => good(JSON.stringify(await platform.onAction(body))),
  };
}

async function textOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function send(response, { status, body, type }, isCut) {
  const bytes = Buffer.from(body);
  response.writeHead(status, { 'Content-Type': type, 'Content-Length': bytes.length, ...(status === 429 && { 'Retry-After': '1' }) });
  if (!isCut) response.end(bytes);
  else response.write(bytes.subarray(0, Math.floor(bytes.length / 2)), () => response.destroy());
}

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function listen(server, port) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => { server.off('error', reject); resolve(); });
  });
}

async function listenSomewhere(server) {
  for (;;) {
    const port = PORTS.first + Math.floor(Math.random() * PORTS.count);
    try {
      await listen(server, port);
      return port;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
}

/**
 * Opens a platform. What a part may change at any time:
 * `files` (texts by name) and `kins` ({ id, name }); `now()`, the clock of its limits;
 * `given(kins)`, what the page gives the panel of these, as { kins, current }: `current` is the chat that it was opened from;
 * `reply(body)`, what a Kin says; `onAction(body)`, what an action of the panel does, as { ok, summary };
 * `fault({ call, path, n, by, body })`, for the nth such call: one of FAULTS, or nothing. `call` is read, write, kins, ask,
 * tell, end or action, `by` is `run` or `panel`. `page(path)`, a file of the page as { type, body }, or nothing.
 * `drawers` holds what the Kins were told. `calls` holds every one that came, in order, with its time and its fault;
 * `strays` the requests that are no call.
 */
export async function openPlatform({ files = {}, kins = [], page = () => null } = {}) {
  const platform = {
    files: new Map(Object.entries(files)), kins, page, drawers: new Drawers(), now: Date.now, calls: [], strays: [],
    fault: () => null, given: (attached) => ({ kins: attached }), reply: () => `${PRIVATE} reply`, onAction: () => ({ ok: false, summary: '' }),
  };
  const effects = effectsOf(platform);
  const counts = new Map();

  /** Notes a call, with the fault that the part chose for it. */
  function noted(call) {
    const key = [call.by, call.call, call.path].join(' ');
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const fault = platform.fault({ ...call, n: counts.get(key) }) ?? {};
    platform.calls.push({ ...call, fault, at: platform.now() });
    return fault;
  }

  async function carryOut(call, socket, response) {
    const fault = noted(call);
    if (fault.closes) platform.down();
    if (fault.ms) await pause(fault.ms);
    await fault.until;
    if (fault.ends === 'never') return;
    if (fault.ends === 'reset') { socket.resetAndDestroy(); return; }
    if (fault.status) { send(response, refused(fault.status)); return; }
    const said = await effects[call.call](call);
    if (fault.ends === 'lost') socket.resetAndDestroy();
    else send(response, fault.body ? { ...said, body: BODIES[fault.body](said.body) } : said, fault.ends === 'cut');
  }

  async function answer({ method, url, headers, socket }, body, response) {
    const file = headers.authorization ? null : platform.page(url);
    const by = tokens[headers.authorization];
    const call = by && callOf(method, url, body);
    if (file) send(response, good(file.body, file.type));
    else if (call) await carryOut({ ...call, by }, socket, response);
    else {
      platform.strays.push(`${method} ${url}`);
      send(response, refused(by ? 404 : 401));
    }
  }

  const server = createServer((request, response) => {
    textOf(request).then((body) => answer(request, body, response)).catch((error) => {
      platform.strays.push(`${request.method} ${request.url}: ${error.message}`);
      response.destroy();
    });
  });
  const port = await listenSomewhere(server);
  const address = `http://${HOST}:${port}`;
  const tokens = { [`Bearer stress-run-${port}`]: 'run', [`Bearer stress-panel-${port}`]: 'panel' };
  return Object.assign(platform, {
    address,
    /** What `kin` needs to know in the run with this name. */
    envOf: (run) => ({ KIN_API: address, KIN_TOKEN: `stress-run-${port}`, KIN_RUN: run, KIN_PROGRAM: PROGRAM }),
    /** For the page of the panel: a file is at `files` + its name, the Kins at /kin/kins, and /action takes { name, input }. */
    panel: { authorization: `Bearer stress-panel-${port}`, files: `/files/data/${PROGRAM}/` },
    /** Nobody can connect any more: "connection refused". Answers that are under way still come. */
    down: () => { server.close(); },
    up: async () => { if (!server.listening) await listen(server, port); },
    close: () => { server.close(); server.closeAllConnections(); },
  });
}
