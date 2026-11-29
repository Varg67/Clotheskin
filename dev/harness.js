// The dev harness: a stand-in for Kindroid around the real screen, running the real program (run/program.js).
//   - the page side of the screen protocol (kins, files.read, files.write, action), as in the Kindroid guide;
//   - the run side: the `kin` functions program.js expects (files, kins, ask, tell, picture, media, rm), with a
//     stand-in Kin whose answers come from a scene and can be edited, and pictures drawn as SVG;
//   - the schedule: "Run the 15-minute start now", or at each quarter hour.
// Browser tests drive it through window.dev (tests/e2e/screen.cjs).
import { runProgram } from '/run/program.js';
import { DEMO_SCENES } from '/dev/scenes.js';
import { promptKind } from '/src/core/prompt.js';

const STORE = 'clotheskin-dev';
const frame = document.getElementById('frame');
const $ = (id) => document.getElementById(id);

const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
const state = {
  files: new Map(Object.entries(saved.files || {})),
  kins: saved.kins || [{ id: 'kin-isa', name: 'Isa', attached: true }, { id: 'kin-bea', name: 'Bea', attached: true }, { id: 'kin-alex', name: 'Alex', attached: false }],
  silent: false, // the page does not answer at all (to see the "Could not reach Kindroid" screen)
  noKins: false, // the page answers files but not the Kin list (as when the App Library takes the card's picture)
  actionDelayMs: 600,
  pictureDelayMs: 300, // how long a picture takes to be made
  pictures: 0,
  jobs: {},
  calls: [],
};
const persist = () => localStorage.setItem(STORE, JSON.stringify({ files: Object.fromEntries(state.files), kins: state.kins }));
const attached = () => state.kins.filter((k) => k.attached).map(({ id, name }) => ({ id, name }));

function log(...entry) {
  state.calls.push(entry);
  const li = document.createElement('li');
  li.textContent = entry.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('  ').slice(0, 400);
  $('log').prepend(li);
}

// ---------------------------------------------------------------- the stand-in Kin and `kin` for the run
const kin = {
  async get(path) { log('kin files get', path); return state.files.has(path) ? state.files.get(path) : null; },
  async put(path, text) { log('kin files put', path); state.files.set(path, text); persist(); },
  async kins() { log('kin kins'); return attached(); },
  async ask(prompt, { kin: id } = {}) {
    const kind = promptKind(prompt);
    log('kin ask', kind, id);
    await new Promise((r) => setTimeout(r, 150));
    const mode = $('kindroid').value;
    if (mode === 'down') throw new Error('kin ask failed: connection refused');
    if (mode === 'maintenance') throw new Error('kin ask failed: 503 Service Unavailable');
    return $(`a-${kind}`).value;
  },
  async tell(fact, opts) { log('kin tell', fact, opts); },
  // A picture is an SVG with the scene written on it, "made" after pictureDelayMs (kin media waits for it).
  async picture(scene, opts) {
    log('kin picture', scene, opts);
    if ($('kindroid').value !== 'up') throw new Error('kin picture failed: 503 Service Unavailable');
    const job = `job${++state.pictures}`;
    state.jobs[job] = { at: Date.now(), path: `media/${job}.svg`, svg: pictureSvg(scene, opts.with || []) };
    return job;
  },
  async media(job, { wait = false } = {}) {
    log('kin media', job, { wait });
    const j = state.jobs[job];
    if (!j) throw new Error('kin media failed: 404');
    const left = j.at + state.pictureDelayMs - Date.now();
    if (left > 0 && !wait) return null;
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    state.files.set(j.path, j.svg);
    persist();
    return j.path;
  },
  async rm(path) { log('kin files rm', path); state.files.delete(path); persist(); },
};

function pictureSvg(scene, others) {
  const esc = (s) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const words = scene.split(' ');
  const lines = [];
  for (const w of words) { if (!lines.length || (lines[lines.length - 1] + ' ' + w).length > 34) lines.push(w); else lines[lines.length - 1] += ` ${w}`; }
  const figures = [0, ...others].map((_, i, all) => `<circle cx="${(i + 1) * (300 / (all.length + 1))}" cy="140" r="34" fill="#d9a"/><rect x="${(i + 1) * (300 / (all.length + 1)) - 30}" y="180" width="60" height="120" rx="24" fill="#b78"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><rect width="300" height="400" fill="#f3e6dc"/>${figures}${lines.slice(0, 5).map((l, i) => `<text x="12" y="${325 + i * 15}" font-size="12" font-family="sans-serif" fill="#533">${esc(l)}</text>`).join('')}</svg>`;
}

async function run(event) {
  log('run', event);
  const r = await runProgram({ event, kin, log: (m) => log('stderr', m) });
  log(r.ok ? 'kin end' : 'kin end --failed', r.message);
  return r;
}

// ---------------------------------------------------------------- the page side of the screen protocol
const reply = (m) => frame.contentWindow.postMessage(m, '*');
window.addEventListener('message', async (e) => {
  if (e.source !== frame.contentWindow || state.silent) return;
  const m = e.data;
  if (!m || typeof m.kin !== 'string') return;
  if (m.kin === 'kins') { if (!state.noKins) reply({ kin: 'kins', ok: true, kins: attached() }); }
  else if (m.kin === 'files.read') reply({ kin: 'files.read', path: m.path, body: fileBody(m) });
  else if (m.kin === 'files.write') { state.files.set(m.path, m.body); persist(); log('screen files.write', m.path); reply({ kin: 'files.write', path: m.path, ok: true }); }
  else if (m.kin === 'action') {
    log('screen action', m.name, m.input);
    await new Promise((r) => setTimeout(r, state.actionDelayMs));
    const r = await run({ trigger: 'action', action: m.name, input: m.input });
    reply({ kin: 'action', name: m.name, ok: r.ok, summary: r.message });
  }
});
/** A file for the screen: text, or a Blob when it asks for one (a picture the program made). */
function fileBody({ path, as }) {
  if (!state.files.has(path)) return null;
  const body = state.files.get(path);
  return as === 'blob' ? new Blob([body], { type: path.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream' }) : body;
}
const pushKins = () => reply({ kin: 'kins', ok: true, kins: attached() });

// ---------------------------------------------------------------- controls
function renderKins() {
  $('kins').replaceChildren(...state.kins.map((k) => {
    const label = document.createElement('label');
    label.className = 'inline';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = k.attached;
    box.dataset.kin = k.id;
    box.addEventListener('change', () => { k.attached = box.checked; persist(); pushKins(); });
    label.append(box, ` ${k.name} `, Object.assign(document.createElement('code'), { textContent: k.id }));
    return label;
  }));
}

function loadScene(id) {
  const s = DEMO_SCENES.find((x) => x.id === id) || DEMO_SCENES[0];
  $('scene').value = s.id;
  $('chat').textContent = s.chat;
  $('a-reading').value = s.response;
  $('a-sleep').value = s.sleep || '{"sleeping":false}';
  $('a-dream').value = s.dream || '{"dream":"","remembered":"nothing"}';
}

$('scene').append(...DEMO_SCENES.map((s) => Object.assign(document.createElement('option'), { value: s.id, textContent: s.title })));
$('scene').addEventListener('change', (e) => loadScene(e.target.value));
$('tick').addEventListener('click', () => run({ trigger: 'schedule' }));
$('reset').addEventListener('click', () => { state.files.clear(); persist(); frame.contentWindow.location.reload(); });
let lastQuarter = Math.floor(Date.now() / 900000);
setInterval(() => {
  const q = Math.floor(Date.now() / 900000);
  if (q !== lastQuarter) { lastQuarter = q; if ($('auto-ticks').checked) run({ trigger: 'schedule' }); }
}, 1000);
renderKins();
loadScene('pt-jeans-jacket');

// ---------------------------------------------------------------- for the browser tests
window.dev = {
  state,
  files: () => Object.fromEntries(state.files),
  setFiles(obj) { state.files = new Map(Object.entries(obj)); persist(); },
  setKins(list) { state.kins = list.map((k) => ({ attached: true, ...k })); persist(); renderKins(); pushKins(); },
  scene: loadScene,
  answers({ reading, sleep, dream } = {}) {
    if (reading !== undefined) $('a-reading').value = reading;
    if (sleep !== undefined) $('a-sleep').value = sleep;
    if (dream !== undefined) $('a-dream').value = dream;
  },
  kindroid(mode) { $('kindroid').value = mode; },
  tick: () => run({ trigger: 'schedule' }),
  asks: () => state.calls.filter((c) => c[0] === 'kin ask').map((c) => c[1]),
  tells: () => state.calls.filter((c) => c[0] === 'kin tell'),
  pictures: () => state.calls.filter((c) => c[0] === 'kin picture'),
  pictureDelay(ms) { state.pictureDelayMs = ms; },
  silent(on) { state.silent = on; },
  noKins(on) { state.noKins = on; },
  reloadScreen() { frame.contentWindow.location.reload(); },
};
