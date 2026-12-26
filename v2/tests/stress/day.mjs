// The real panel beside the real app in memory, on one clock. The app starts at each quarter hour, and what it saves reaches
// the panel at the second it was saved, so the panel also sees a send that is still out.
import { FILES } from '../../src/core/saved.js';
import { openPanel, readTexts } from './browser.mjs';
import { MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { iso } from './part.mjs';
import { createWorld } from './world.mjs';

const START_DELAY = 20000; // of a start, unless the part says otherwise
const FINE = 70000; // before the end of a wait every second passes, long enough for a whole reading; further back only every minute

/** "10:15", in UTC. */
export const clockOf = (t) => iso(t).slice('2026-01-01T'.length, '2026-01-01T10:15'.length);

/** How the panel writes the time that is left. */
export function countdownTo(ms) {
  const seconds = Math.ceil(ms / 1000);
  if (seconds >= 3600) return `in ${Math.floor(seconds / 3600)} h ${String(Math.floor(seconds / 60) % 60).padStart(2, '0')} min`;
  return seconds < 60 ? `in ${seconds} s` : `in ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
}

/** An app after its last `sends` up to `t`, one in `every` minutes. A send that fails is tried again as the app does it. */
export async function appAt(app, t, { onAsk = () => ({}), kins, sends = 1, every = 15, tz = 'UTC' } = {}) {
  const world = createWorld(app, { t, tz, isWhole: true });
  const choices = new Model({ every });
  choices.play(quarterOf(t) - (sends - 1) * every * MINUTE - MINUTE);
  Object.assign(world, { onAsk, ...(kins && { kins }) });
  world.save(choices.files());
  for (let at = quarterOf(choices.since[0]) + QUARTER; at <= t; at += QUARTER) {
    world.t = at + START_DELAY;
    await world.start();
  }
  return world;
}

/**
 * Opens a day at the moment `t` with these files of the `choices` and the `state` of an earlier run, if any. `ahead`: how far the
 * clock of the phone is off, in ms. What a part changes to make trouble: `day.world` (world.mjs), `day.panel.setTrouble`,
 * `day.delay()`, how late the next start comes in ms, or null when Kindroid does not start the app.
 */
export async function openDay(app, folder, { t, choices, state, ahead = 0, tz = 'UTC', isWhole = true, ...how }) {
  const world = createWorld(app, { t, tz, isWhole });
  const waiting = []; // what the app saved, until the panel's clock is there: { at, path, text }
  world.files.set = (path, text) => {
    if (world.isStarting) waiting.push({ at: world.t, path, text });
    return Map.prototype.set.call(world.files, path, text);
  };
  const files = { ...choices, ...(state && { [FILES.STATE]: state }) };
  for (const [path, text] of Object.entries(files)) world.files.set(path, text);
  const panel = await openPanel(folder, { t: t + ahead, files, ...how });

  const day = { t, world, panel, isAsleep: false, delay: () => START_DELAY };
  let quarter = quarterOf(t) + QUARTER;
  let startAt = null; // when the start of the last quarter hour comes; null once it came

  /** Lets time pass for the panel alone. */
  async function pass(to) {
    if (!day.isAsleep) {
      while (to - day.t > FINE + MINUTE) { await panel.jump(MINUTE); day.t += MINUTE; }
      if (to - day.t > FINE) { await panel.jump(to - day.t - FINE); day.t = to - FINE; }
      await panel.pass(to - day.t);
    }
    day.t = to;
  }

  async function start() {
    world.t = day.t;
    world.save(await panel.choices());
    world.isStarting = true;
    await world.start();
    world.isStarting = false;
  }

  /** What happens next, as [when, what to do]. A file that was saved goes before anything else. */
  function nextEvent() {
    if (waiting.length) return [waiting[0].at, () => { const { path, text } = waiting.shift(); return panel.setFile(path, text); }];
    if (startAt !== null) return [startAt, () => { startAt = null; return start(); }];
    return [quarter, () => {
      const delay = day.delay(quarter);
      if (delay !== null) startAt = quarter + delay;
      quarter += QUARTER;
    }];
  }

  /** Lets time pass until `to`, with the starts of the app on the way. */
  async function until(to) {
    for (let [at, happen] = nextEvent(); at <= to; [at, happen] = nextEvent()) {
      await pass(Math.max(day.t, at));
      await happen();
    }
    await pass(to);
  }

  return Object.assign(day, {
    until,
    wait: (ms) => until(day.t + ms),
    sleep: async () => { await panel.sleep(); day.isAsleep = true; },
    wake: async () => { day.isAsleep = false; await panel.wake(day.t + ahead); },
    /** The Kins that are attached to the app now, and the list that the panel gets of them. */
    attach: async (kins, { shown = kins, current } = {}) => { world.kins = kins; await panel.setKins(shown, current); },
    /** Whether the panel has not got yet what the app saved. */
    isWaiting: () => waiting.length > 0,
    /** Changes a file as if it was damaged or saved by another device. */
    put: async (path, text) => { Map.prototype.set.call(world.files, path, text); await panel.setFile(path, text); },
    texts: (frame = panel.frame) => readTexts({ frame }),
    /** The quarter hours in which the app asked, as "10:15". */
    sends: () => [...new Set(world.asks.map(({ startedAt }) => clockOf(quarterOf(startedAt))))],
  });
}
