// The panel under load, in Chromium: files at their largest, many panels at once, a slow phone, and a panel that stays open
// for a week. Nothing may be wrong, slow to answer a tap, or grow.
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { DREAM_LINE, openPanel, readTexts } from './browser.mjs';
import { appAt, clockOf } from './day.mjs';
import { MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, iso, openPart } from './part.mjs';
import { createWorld, loadApp } from './world.mjs';

const part = openPart({ app: APP });
const app = await loadApp(part.app);

const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FROM = Date.parse('2026-08-03T10:02:00Z');
const LOG = 24; // entries, from docs/modules/clock.md, and so many sends fill it
const KINS = 100;
const NAME_LENGTH = 200;
const LONGEST = 300; // of what a Kin writes for one field, and in the language that takes the most bytes
/**
 * state.json keeps a reply as it came. Kindroid promises about 1,900 characters, so one word is no longer than that: with a
 * word of 10,000 letters Chromium itself needs a second for the lines, with 100,000 half a minute.
 */
const REPLY = 'W'.repeat(1900).padEnd(100000, ' and more');

const PANELS = 20;
const SLOWDOWN = 6; // Chromium's own measure for a cheap phone
/** From a tap to the changed picture. 200 ms is what web.dev calls good for "Interaction to Next Paint", at the 75th percentile. */
const TAP_MS = 200;
const TAPS = 24;

const DAYS = 7;
const LOOK_EVERY = 3 * MINUTE; // the clock of the week goes in steps of this, as in a page that the browser holds back
const WARM = DAY; // what the page needs once is there by then
/** The most that may be added over the rest of the week. `entries`: what its Maps hold; one has the messages without an answer. */
const GROWTH = { JSHeapUsedSize: 300000, Nodes: 200, JSEventListeners: 0, entries: 5 };

const checked = { 'files at their largest': 0, panels: 0, taps: 0, 'looks in a week': 0, questions: 0 };
const more = {};
const wrong = (what) => part.note(null, what);
const onError = (message) => wrong(`an error in the page: ${message}`);

const nameOf = (n) => `Kin ${n} ${'wide name '.repeat(NAME_LENGTH / 10)}`.slice(0, NAME_LENGTH);
const kinsOf = (count) => Array.from({ length: count }, (_, i) => ({ id: `k${i + 1}`, name: nameOf(i + 1) }));
const longText = (word) => word.repeat(LONGEST).slice(0, LONGEST - 1).concat('.');
const answerOf = (question) => JSON.stringify(question.includes('"upper"')
  ? { upper: longText('Seide'), lower: longText('スカート'), shoes: longText('ботинки '), accessories: longText('m') }
  : { place: longText('شارع طويل '), action: longText('W'), asleep: 'no' });

const rowsOver = ({ frame }) => frame.evaluate(() => {
  const { document, innerWidth } = globalThis;
  const isOver = (element) => element.getBoundingClientRect().right > innerWidth + 1;
  return [...document.querySelectorAll('main *')].filter(isOver).map(({ id, tagName }) => id || tagName);
});

/** A night that is over, with the longest dream. */
const sleepOf = (dream) => ({
  isAsleep: false, status: 'confirmed', checkedAt: iso(quarterOf(FROM)), since: iso(FROM - 9 * HOUR), until: iso(FROM - HOUR), wakeAt: null,
  wakeQuestions: 1, isOutfitAsked: true, dream: { said: 'yes', text: dream }, dreamQuestions: 1, earlierDream: null,
});

/** Every file as large as it can be: 100 Kins with long names, each with its place, its outfit and its dream, and a full log. */
async function largest() {
  const kins = kinsOf(KINS);
  const world = await appAt(app, FROM, { kins, sends: LOG, onAsk: (n, question) => ({ text: answerOf(question) }) });
  for (const [path, key] of [[FILES.PLACE, 'places'], [FILES.OUTFIT, 'outfits']]) {
    const file = JSON.parse(world.files.get(path));
    file[key] = Object.fromEntries(kins.map(({ id }) => [id, file[key].k1]));
    world.files.set(path, JSON.stringify(file));
  }
  const dream = longText('Traumreise durch die Nacht ');
  world.files.set(FILES.SLEEP, JSON.stringify({ v: 1, sleeps: Object.fromEntries(kins.map(({ id }) => [id, sleepOf(dream)])) }));
  const files = Object.fromEntries(world.files);
  if (JSON.parse(files[FILES.STATE]).log.length !== LOG) wrong('the log is not full');
  const reply = { kinId: 'k1', at: iso(FROM - MINUTE), ms: 9000, text: REPLY };
  const unread = JSON.stringify({ ...JSON.parse(files[FILES.STATE]), reply });
  for (const state of [files[FILES.STATE], unread]) {
    const name = state === unread ? 'a reply that cannot be read' : 'the usual reply';
    const panel = await openPanel(part.app, { t: FROM, files: { ...files, [FILES.STATE]: state }, kins, onError });
    await panel.pass(3000);
    const texts = await readTexts(panel);
    if (texts.light !== 'green') wrong(`with ${name} the light is ${texts.light}: ${texts['light-sentence']}`);
    if (texts.upper.length !== LONGEST || texts.place.length !== LONGEST) wrong(`with ${name} the cards do not show the whole texts`);
    if (texts[DREAM_LINE] !== dream) wrong(`with ${name} the line of the dream is ${JSON.stringify(texts[DREAM_LINE])}`);
    if (texts['reply-text'].length !== (state === unread ? REPLY.length : 0)) wrong(`with ${name} it shows ${texts['reply-text'].length} characters of it`);
    const over = await rowsOver(panel);
    if (over.length) wrong(`with ${name} these go over the edge: ${over}`);
    await panel.close();
    checked['files at their largest'] += 1;
  }
  return { files, kins };
}

/** Twenty panels beside each other on the same files. What one saves, all show within a minute. */
async function together() {
  const world = await appAt(app, FROM, { kins: kinsOf(2) });
  const panel = await openPanel(part.app, { t: FROM, files: Object.fromEntries(world.files), kins: kinsOf(2), panels: PANELS, onError });
  await panel.pass(5000);
  await panel.tap('stop');
  await panel.pass(MINUTE + 1000);
  const all = await Promise.all(panel.frames.map((frame) => readTexts({ frame })));
  const [first] = all;
  if (first.title !== 'Stopped') wrong(`after Stop it shows ${first.title}`);
  const others = all.filter((texts) => ['title', 'light-title', 'last', 'next', 'time'].some((id) => texts[id] !== first[id]));
  if (others.length) wrong(`${others.length} of ${PANELS} panels show something else than the first`);
  const heard = (await panel.heard()).length;
  more['messages of 20 panels in a minute'] = heard;
  checked.panels += all.length;
  await panel.close();
}

/** Real taps on a slow phone with the largest files, by the browser's own measure, and whether its clock keeps up. */
async function slowPhone({ kins }) {
  const now = Date.now();
  const world = await appAt(app, now, { kins, sends: LOG, onAsk: (n, question) => ({ text: answerOf(question) }) });
  const panel = await openPanel(part.app, { files: Object.fromEntries(world.files), kins, hasRealClock: true, onError });
  const phone = await panel.page.context().newCDPSession(panel.page);
  await phone.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });
  await panel.frame.evaluate(() => {
    globalThis.taps = [];
    const note = ({ name, duration }) => { if (name === 'click') globalThis.taps.push(duration); };
    new globalThis.PerformanceObserver((list) => list.getEntries().forEach(note)).observe({ type: 'event', durationThreshold: 16 });
  });
  await pause(3000);
  for (let n = 0; n < TAPS; n += 1) {
    const id = ['pause', 'play', 'stop', 'play'][n % 4];
    await panel.tap(id);
    if (await panel.frame.getAttribute(`#${id}`, 'aria-pressed') !== 'true') wrong(`a tap on ${id} does not show`);
    await pause(400);
    await checkClock(panel);
  }
  // A tap that took less than 16 ms is not in the list.
  const slow = (await panel.frame.evaluate(() => globalThis.taps)).sort((a, b) => b - a);
  const percentile = slow[Math.floor(TAPS / 4)] ?? 0;
  if (percentile > TAP_MS) wrong(`one tap in four takes ${percentile} ms or more, on a phone ${SLOWDOWN} times slower`);
  more['ms for the tap at the 75th percentile'] = percentile;
  checked.taps += TAPS;
  await panel.close();
}

/** The digital time, and the countdown to the send that is shown, against the clock of the page. Both change once a second. */
async function checkClock(panel) {
  const [now, time, next, countdown] = await panel.frame.evaluate(() => {
    const text = (id) => globalThis.document.getElementById(id).textContent;
    return [Date.now(), text('time') + text('seconds'), text('next'), text('countdown')];
  });
  const late = (now - Date.parse(`${iso(now).slice(0, 'YYYY-MM-DD'.length)}T${time}Z`)) / 1000;
  if (!(late >= 0 && late < 2.5)) wrong(`${iso(now)}: it shows ${time}`);
  const [, minutes = 0, seconds] = /^in (?:(\d+) min )?(\d+) s$/.exec(countdown) ?? [];
  if (!seconds) return; // nothing is planned, or it is due now
  const planned = now - late * 1000 + (minutes * 60 + Number(seconds)) * 1000;
  const [shown] = /\d\d:\d\d$/.exec(next);
  if (![-1000, 0, 1000].some((off) => clockOf(planned + off) === shown)) wrong(`${iso(now)}: the send is at ${next}, and that is ${countdown}`);
}

/** The sizes of the Maps in the panel, by the debugger. One of them holds the messages that wait for an answer. */
async function mapsOf(phone) {
  const contexts = [];
  phone.on('Runtime.executionContextCreated', ({ context }) => { if (context.auxData.isDefault) contexts.push(context.id); });
  await phone.send('Runtime.enable');
  for (const contextId of contexts) {
    const { result: map } = await phone.send('Runtime.evaluate', { contextId, expression: 'window === top ? null : Map.prototype' });
    if (!map.objectId) continue; // the page around the panel
    const { objects: { objectId } } = await phone.send('Runtime.queryObjects', { prototypeObjectId: map.objectId });
    const functionDeclaration = 'function () { return this.map(({ size }) => size); }';
    return (await phone.send('Runtime.callFunctionOn', { objectId, returnByValue: true, functionDeclaration })).result.value;
  }
  return [];
}

/** What the page holds now, after the garbage is gone. */
async function heldBy(page) {
  const phone = await page.context().newCDPSession(page);
  await phone.send('HeapProfiler.collectGarbage');
  await phone.send('Performance.enable');
  const { metrics } = await phone.send('Performance.getMetrics');
  const maps = await mapsOf(phone);
  if (!maps.length) wrong('the messages that wait for an answer were not found');
  await phone.detach();
  return { ...Object.fromEntries(metrics.map(({ name, value }) => [name, value])), entries: maps.reduce((sum, size) => sum + size, 0) };
}

/** A panel that stays open for a week, beside the app. In every sixth hour Kindroid does not answer the panel. */
async function week() {
  const world = createWorld(app, { t: FROM, tz: 'UTC', isWhole: true });
  const choices = new Model({ every: 15 });
  choices.play(FROM - MINUTE);
  world.save(choices.files());
  const panel = await openPanel(part.app, { t: FROM, files: Object.fromEntries(world.files), onError });
  let warm = null;
  for (let t = FROM; t < FROM + DAYS * DAY; t += LOOK_EVERY) {
    if (t % QUARTER < LOOK_EVERY) {
      world.t = t;
      await world.start();
      for (const path of [FILES.STATE, FILES.PLACE, FILES.OUTFIT]) await panel.setFile(path, world.files.get(path));
    }
    if (t % HOUR < LOOK_EVERY) {
      const isAway = Math.floor(t / HOUR) % 6 === 0;
      await panel.setTrouble(isAway ? { 'files.read': { silent: true }, kins: { silent: true } } : {});
      await panel.heard(); // so the page around the panel does not grow either
      await checkClock(panel);
    }
    if (!warm && t - FROM >= WARM) warm = await heldBy(panel.page);
    await panel.page.clock.fastForward(LOOK_EVERY);
    await pause(3); // the answers
    checked['looks in a week'] += 1;
  }
  await panel.setTrouble({});
  await panel.pass(MINUTE + 5000);
  const held = await heldBy(panel.page);
  for (const [name, most] of Object.entries(GROWTH)) {
    more[`more ${name}`] = Math.round(held[name] - warm[name]);
    if (held[name] - warm[name] > most) wrong(`${name} grew from ${warm[name]} to ${held[name]} in ${DAYS - 1} days`);
  }
  const texts = await readTexts(panel);
  if (texts.light !== 'green') wrong(`after a week it shows ${texts.light}, ${texts['light-title']}: ${texts['light-sentence']}`);
  checked.questions += world.asks.length;
  await panel.close();
}

const files = await largest();
await Promise.all([together(), slowPhone(files), week()]);
part.finish(checked, more);
