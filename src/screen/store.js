// The screen's state and what changes it: settings.json (written here), status.json (read here, written by the run)
// and the program's action. No page here: `onChange` asks for a render, the announcer speaks.
import { normalizeSettings, readSettings, readStatus, normalizeEntry, afterStop, SETTINGS_FILE, STATUS_FILE, ACTION, AUTO } from '../core/state.js';
import { deviceTimeZone } from '../core/time.js';
import { changesToTell, SLOW_TEXT } from './texts.js';
/** @import { Settings, Status } from '../core/state.js' */
/** @typedef {{ id: string, name: string }} Who */

const SLOW_MS = 30000; // an action without an answer this long may be waiting for another run

const RUN_WORDS = { [AUTO.RUNNING]: 'started', [AUTO.PAUSED]: 'paused', [AUTO.STOPPED]: 'stopped' };

// ------------------------------------------------------------ the state, and what it shows (pure)

/**
 * `kins` is the first list from the page (null when the page answered files but not the Kins, e.g. a still picture of
 * the screen: the names then come from status.json).
 */
export function initialState(kins) {
  /**
   * @type {{ kins: Who[], kinsKnown: boolean, settings: Settings, status: Status, statusText: string|null, loaded: boolean,
   *   busy: Object<string, string>, slow: Object<string, boolean>, error: { kinId: string, text: string }|null,
   *   settingsUnreadable: boolean, savingSettings: boolean, settingsError: string|null,
   *   picking: boolean, settingsOpen: boolean }}
   */
  const S = {
    kins: kins || [],
    kinsKnown: Array.isArray(kins),
    settings: normalizeSettings(null),
    status: readStatus(null),
    statusText: null, // status.json as last read: an unchanged file is not rendered again
    loaded: false, // the first read of status.json is not announced (nothing changed: the screen just opened)
    busy: {}, // kin id -> 'read' | 'wake': the action running for that Kin
    slow: {}, // kin id -> true: that action takes long, or waits for another Kin's
    error: null, // an action failed for this Kin
    settingsUnreadable: false,
    savingSettings: false,
    settingsError: null,
    picking: false, // the Kin list is open on the card
    settingsOpen: false,
  };
  return S;
}

/** The Kins to show: the page's list, or (a still picture of the screen) the names status.json remembers. */
export function knownKins(S) {
  if (S.kinsKnown) return S.kins;
  return Object.entries(S.status.kins).filter(([, e]) => e.name).map(([id, e]) => ({ id, name: e.name }));
}

/** The Kin on screen; with several attached and none chosen, none (the person picks). */
export function selectedKin(S) {
  const list = knownKins(S);
  return list.find((k) => k.id === S.settings.kinId) || (list.length === 1 ? list[0] : null);
}

/** A Kin's entry as the run will see it (in `status`, by default the current one): what Stop forgot is not shown. */
export const entryOf = (S, id, status = S.status) => afterStop(status.kins[id] || normalizeEntry(), S.settings);

/** What the run needs from the screen and does not have yet: the person's time zone, and the only attached Kin. */
export function settingsFixes(S, tz) {
  const fixes = {};
  if (S.settings.tz !== tz) fixes.tz = tz;
  if (S.kins.length === 1 && S.settings.kinId !== S.kins[0].id) fixes.kinId = S.kins[0].id;
  return fixes;
}

/** Whether a newer run of the Kin on screen (than in `before`) answers the action's error: its own words replace it. */
export function errorAnswered(S, before) {
  const kin = selectedKin(S);
  return Boolean(kin && S.error && S.error.kinId === kin.id && entryOf(S, kin.id).lastRunAt !== entryOf(S, kin.id, before).lastRunAt);
}

/** What to tell a screen reader about the Kin on screen since `before` ({ say, alert }), or null with no Kin. */
export function newsSince(S, before, { asked, now }) {
  const kin = selectedKin(S);
  if (!kin) return null;
  return changesToTell(entryOf(S, kin.id, before), entryOf(S, kin.id), { name: kin.name, asked, at: { settings: S.settings, now } });
}

// ------------------------------------------------------------ the actions

/** settings.json: written here only. Keep the last acknowledged settings and the latest requested change. */
function settingsActions(S, { channel, onChange, announcer }) {
  let saved = S.settings;
  /** @type {Settings|null} */
  let requested = null;

  async function writeSettings(next) {
    if (S.settingsUnreadable) return;
    requested = next;
    S.settings = next;
    S.settingsError = null;
    S.savingSettings = true;
    onChange();
    try {
      await channel.write(SETTINGS_FILE, JSON.stringify(next));
      saved = next;
      if (requested !== next) return; // Channel acknowledges writes in the order they were sent.
      requested = null;
    } catch {
      if (requested !== next) return;
      S.settings = saved;
      S.settingsError = 'Your change could not be saved in Kindroid. The controls show the last confirmed settings.';
      announcer.alertOnce(S.settingsError);
    }
    S.savingSettings = false;
    onChange();
  }

  const saveSettings = (patch) => writeSettings(normalizeSettings({ ...(requested || S.settings), ...patch }));
  async function retrySettings() {
    if (!S.settingsError || S.savingSettings || channel.settingsReadExpired) return;
    announcer.forget();
    if (!S.settingsUnreadable) return requested ? writeSettings(requested) : undefined;
    // Retry the read before applying automatic fixes to the recovered preferences.
    S.savingSettings = true;
    await loadSettings();
    S.savingSettings = false;
    if (!S.settingsUnreadable) await syncSettings();
    onChange();
  }

  async function loadSettings() {
    try {
      S.settings = saved = readSettings(await channel.read(SETTINGS_FILE));
      S.settingsUnreadable = false;
      S.settingsError = null;
    } catch {
      S.settingsUnreadable = true;
      S.settingsError = channel.settingsReadExpired
        ? 'The settings request timed out. Close and reopen Clotheskin to load your saved preferences.'
        : 'Could not read your settings. Nothing was saved. Try again to reload them.';
      announcer.alertOnce(S.settingsError);
    }
  }
  /**
   * What the run needs from the screen, saved whenever the Kins are known (at start or later). Never from a still
   * picture of the screen (no Kin list): it saves nothing.
   */
  function syncSettings() {
    if (!S.kinsKnown) return;
    const fixes = settingsFixes(S, deviceTimeZone());
    if (Object.keys(fixes).length) return saveSettings(fixes);
  }
  return { saveSettings, retrySettings, loadSettings, syncSettings };
}

/** status.json: read here, written by the run. What changed for the Kin on screen is told once, in plain words. */
function statusActions(S, { channel, clock, onChange, announcer }) {
  function tell(news) {
    if (!news) return;
    announcer.announce(news.say);
    if (news.alert) announcer.alertOnce(news.alert);
  }
  async function loadStatus({ asked = false } = {}) {
    let body;
    let status;
    try {
      body = await channel.read(STATUS_FILE);
      if (body === S.statusText && !asked) return; // nothing new: no render, focus left alone
      status = readStatus(body);
    } catch { if (asked) onChange(); return; } // preserve the last reading and let the next poll try again
    const before = S.status;
    S.statusText = body;
    S.status = status;
    if (errorAnswered(S, before)) S.error = null;
    if (!S.settingsUnreadable && (S.loaded || asked)) tell(newsSince(S, before, { asked, now: clock() }));
    S.loaded = true;
    onChange();
  }
  return { loadStatus };
}

/** Says that the action of this Kin takes long: after `ms`, or at once behind another Kin's. Returns how to end it. */
function watchSlow(S, kinId, { ms, onChange, announcer }) {
  const slow = () => { S.slow[kinId] = true; announcer.announce(SLOW_TEXT); onChange(); };
  const timer = setTimeout(slow, ms);
  if (Object.keys(S.busy).some((id) => id !== kinId)) { clearTimeout(timer); slow(); }
  return () => { clearTimeout(timer); delete S.slow[kinId]; };
}

/** The store: the state, the two files, and the program's action (Update status, Wake now). */
export function createStore(deps) {
  const { channel, clock, onChange, announcer, slowMs = SLOW_MS } = deps;
  const S = initialState(deps.kins);
  const { saveSettings, retrySettings, loadSettings, syncSettings } = settingsActions(S, deps);
  const { loadStatus } = statusActions(S, deps);

  async function update(op = 'read') {
    const kin = selectedKin(S);
    if (!kin || S.busy[kin.id] || S.settingsError) return; // retry an unconfirmed settings change before starting an action
    S.busy[kin.id] = op;
    S.error = null;
    announcer.forget(); // the same error after a new try is told again
    const ranBefore = entryOf(S, kin.id).lastRunAt;
    onChange();
    const answered = watchSlow(S, kin.id, { ms: slowMs, onChange, announcer });
    try {
      const reply = await channel.action(ACTION, { kin: kin.id, op });
      if (!reply.ok) S.error = { kinId: kin.id, text: 'The update failed. Try again in a moment.' };
    } catch {
      if (!S.settingsError) S.error = { kinId: kin.id, text: 'Kindroid did not answer. Try again in a moment.' };
    }
    answered();
    delete S.busy[kin.id];
    await loadStatus({ asked: true });
    // When the run recorded its own outcome, its words (friendlier, with the next try) replace the raw reply.
    if (S.error && entryOf(S, kin.id).lastRunAt !== ranBefore) { S.error = null; onChange(); }
    if (S.error) announcer.alertOnce(S.error.text);
  }

  return {
    S, saveSettings, retrySettings, loadSettings, syncSettings, loadStatus, update,
    pick(kin) {
      S.picking = false;
      S.error = null;
      saveSettings({ kinId: kin.id });
      announcer.announce(`Selected ${kin.name}.`);
    },
    setRun(state) {
      if (S.settings.autoState === state) return;
      saveSettings(state === AUTO.STOPPED ? { autoState: state, stoppedAt: clock().toISOString() } : { autoState: state });
      announcer.announce(`Automatic update ${RUN_WORDS[state]}.`);
    },
    /** The page sent the Kin list again (the person attached or detached a Kin). */
    kinsChanged(list) {
      S.kins = list;
      S.kinsKnown = true;
      syncSettings();
      loadStatus({ asked: false });
      onChange();
    },
    known: () => knownKins(S),
    selectedKin: () => selectedKin(S),
    entryOf: (id) => entryOf(S, id),
  };
}
