// The real panel over real HTTP and by the real clock, on networks from good to none. Slow must be shown as slow and never
// as a lock, the light must come back to green, and no choice may be lost without a notice. In Chromium only: it slows the
// network down itself.
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { openNetPanel, readChoice, readTexts } from './browser.mjs';
import { LOCK, TITLES } from './light-model.mjs';
import { MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, openPart } from './part.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { KINS, createWorld, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1 });
const app = await loadApp(part.app);

const KBIT = 1024 / 8; // bytes a second
const net = (latency, kbits, offline = false) => (
  { offline, latency, downloadThroughput: kbits * KBIT, uploadThroughput: (kbits * KBIT) / 2 });
const FREE = { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
const OFF = net(0, 0, true);
const ON_AND_OFF_MS = 1000;
const TROUBLE_MS = 20000; // how long each of the bad ones lasts
const GIVEN_UP_MS = 21000; // longer than the panel waits for two saves
const READ_MS = 10000; // one reading, even when it has no answer
const A_READING_MS = MINUTE + 5000; // the panel reads by itself once a minute
const LOST_SHARE = 0.3;
const LOSSES = ['reset', 'never', 'lost', 'cut'].map((name) => FAULTS[name]);
const GREEN = ['green', TITLES.good];
const SLOW = ['yellow', TITLES.slow_read];
const OFFLINE = ['red', TITLES.panel_lost];
const NO_LIGHT = ['none', ['Not known yet']]; // a new count that has not sent yet

/** The networks, as WebPageTest has them, and the light that each must give. Without one, any that fits the moment. */
const NETWORKS = {
  '4G': { conditions: net(170, 9000), light: GREEN },
  '3G': { conditions: net(300, 1600), light: GREEN },
  '2G': { conditions: net(800, 280), light: GREEN },
  'a very slow one': { conditions: net(2500, 50), light: SLOW },
  'one that comes and goes': { flips: true },
  'one that loses 30%': { loses: LOST_SHARE },
  none: { conditions: OFF, light: OFFLINE },
};
const total = { networks: 0, choices: 0, 'lights read': 0 };
const more = { 'choices saved in trouble': 0, 'choices with a notice': 0 };

/** The saved files of an app that sent well a moment ago and sends again within the hour. */
async function goodFiles() {
  const slot = quarterOf(Date.now());
  const choices = new Model({ every: 45 });
  choices.play(slot - 1);
  const world = createWorld(app, { t: slot, withOutfit: true });
  world.save(choices.file());
  await world.start();
  return Object.fromEntries(world.files);
}

/** One panel on one network. */
class Case {
  constructor(name, files, seed) {
    Object.assign(this, { name, files, random: chance(seed), ...NETWORKS[name] });
  }

  wrong(what) { part.note(part.seed, `${this.name}: ${what}`); }

  async open() {
    this.platform = await openPlatform({ files: this.files, kins: KINS });
    this.panel = await openNetPanel(part.app, this.platform, { onError: (message) => this.wrong(`an error in the page: ${message}`) });
    this.network = await this.panel.page.context().newCDPSession(this.panel.page);
    await this.network.send('Network.enable');
    await this.shows(GREEN, 'before');
  }

  setNetwork(conditions) { return this.network.send('Network.emulateNetworkConditions', conditions); }

  /** Reads the light until it is the right one, at most for the time of a reading. */
  async shows([light, titles], when, limitMs = READ_MS) {
    const until = Date.now() + limitMs;
    let texts = await readTexts(this.panel);
    while ((texts.light !== light || !titles.includes(texts['light-title'])) && Date.now() < until) {
      await pause(100);
      texts = await readTexts(this.panel);
    }
    total['lights read'] += 1;
    this.neverLocks(texts);
    if (texts.light !== light) this.wrong(`${when} it shows ${texts.light}, ${texts['light-title']}: ${texts['light-sentence']} Right is ${light}, ${titles[0]}`);
  }

  neverLocks(texts) { if (Object.values(texts).some((text) => text.includes(LOCK))) this.wrong(`"${LOCK}"`); }

  /** The network is bad for a while, and every second or so its light is looked at. */
  async trouble() {
    if (this.loses) this.platform.fault = ({ by }) => (by === 'panel' && this.random.is(this.loses) ? this.random.pick(LOSSES) : null);
    await this.setNetwork(this.conditions ?? FREE);
    await this.panel.comeBack();
    if (this.light) { await this.shows(this.light, 'in trouble'); return; }
    let isOff = false;
    for (const until = Date.now() + TROUBLE_MS; Date.now() < until; await pause(ON_AND_OFF_MS)) {
      isOff = !isOff;
      if (this.flips) await this.setNetwork(isOff ? OFF : FREE);
      if (this.random.is(0.2)) await this.panel.comeBack();
      this.neverLocks(await readTexts(this.panel));
      total['lights read'] += 1;
    }
  }

  /** The person changes both choices in the bad network. Returns them. */
  async choose() {
    const wanted = this.random.is(0.5) ? { run: 'paused', every: 30 } : { run: 'stopped', every: 60 };
    await this.panel.slide(wanted.every === 60 ? 'ArrowRight' : 'ArrowLeft');
    await pause(this.random.below(1500));
    await this.panel.tap({ paused: 'pause', stopped: 'stop' }[wanted.run]);
    total.choices += 2;
    return wanted;
  }

  saved() {
    const { run, intervalMin: every } = JSON.parse(this.platform.files.get(FILES.SETTINGS));
    return { run, every };
  }

  /** Every choice is saved, or the panel says which one is not and can save it. */
  async checkChoices(wanted) {
    const [shown, { 'notice-text': notice }] = [await readChoice(this.panel), await readTexts(this.panel)];
    const saved = this.saved();
    const lost = Object.keys(wanted).filter((name) => saved[name] !== wanted[name]);
    more['choices saved in trouble'] += Object.keys(wanted).length - lost.length;
    more['choices with a notice'] += lost.length;
    if (JSON.stringify(shown) !== JSON.stringify(saved)) this.wrong(`it shows ${JSON.stringify(shown)}, saved is ${JSON.stringify(saved)}`);
    if (!lost.length) return;
    if (!notice.includes('was not saved')) this.wrong(`${lost} was lost, and the notice says: ${notice}`);
    await this.panel.tap('retry');
    await pause(4000); // two saves, at most one a second
    if (JSON.stringify(this.saved()) !== JSON.stringify(wanted)) this.wrong(`"Try again" saved ${JSON.stringify(this.saved())}`);
  }

  /** Without a tap or a look the panel must find out by itself that the network is back. */
  async findOut() {
    const until = Date.now() + A_READING_MS;
    while ((await readTexts(this.panel)).light === 'red' && Date.now() < until) await pause(500);
    if (Date.now() >= until) this.wrong('it is still red, a minute after the network came back');
  }

  async live() {
    await this.open();
    await this.trouble();
    const wanted = await this.choose();
    await pause(GIVEN_UP_MS);
    await this.setNetwork(FREE);
    this.platform.fault = () => null;
    if (this.conditions === OFF) await this.findOut();
    else await this.panel.comeBack();
    await pause(3000);
    await this.checkChoices(wanted);
    await this.panel.tap('play');
    await this.shows(wanted.run === 'stopped' ? NO_LIGHT : GREEN, 'afterwards');
    await this.panel.close();
    this.platform.close();
    total.networks += 1;
  }
}

if (QUARTER - (Date.now() % QUARTER) < 2 * MINUTE) await pause(2 * MINUTE); // a send that is due meanwhile would confuse it
const files = await goodFiles();
await Promise.all(Object.keys(NETWORKS).map((name, i) => new Case(name, files, part.seed + i).live()));
part.finish(total, more);
