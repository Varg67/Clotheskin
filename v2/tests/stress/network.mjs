// The real panel over real HTTP and by the real clock, on networks from good to none. Slow must be shown as slow and never
// as a lock, the light must come back, and no choice may be lost without a notice. A Kindroid that takes long for every read
// must be measured as slow as it is: the browser queues calls for one address, so a panel that asks twice makes it slower.
// In Chromium only: it slows the network down itself.
import { setTimeout as pause } from 'node:timers/promises';
import { inOneQuarter } from './app-process.mjs';
import { openNetPanel, readChoice, readTexts, savedIn } from './browser.mjs';
import { LOCK, TITLES } from './light-model.mjs';
import { MINUTE, Model, quarterOf } from './model.mjs';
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
const SAVED_MS = 1500; // a button on a good network: the panel shows it at the tap, the file has it a moment later
const A_READING_MS = MINUTE + 5000; // the panel reads by itself once a minute
const PRESSES = 8;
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
  'a slow Kindroid': { takes: 2500, light: SLOW },
  none: { conditions: OFF, light: OFFLINE },
};
const MORE_SHARE = 0.25; // a measured time may be so much longer than the real one
const SECOND = 1000;
const LONGEST_MS = 3 * MINUTE; // all the networks, side by side
const total = { networks: 0, choices: 0, 'lights read': 0, 'times measured': 0 };
const more = { 'choices saved in trouble': 0, 'choices with a notice': 0, 'notices of a choice that was saved': 0 };

/** The saved files of an app that sent well a moment ago and sends again within the hour. */
async function goodFiles() {
  const slot = quarterOf(Date.now());
  const choices = new Model({ every: 45 });
  choices.play(slot - 1);
  const world = createWorld(app, { t: slot, isWhole: true });
  world.save(choices.files());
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
    if (this.takes) this.platform.fault = ({ by }) => (by === 'panel' ? { ms: this.takes } : null);
    await this.setNetwork(this.conditions ?? FREE);
    await this.panel.comeBack();
    if (this.light) await this.shows(this.light, 'in trouble');
    if (this.takes) await this.measure();
    if (this.light) return;
    let isOff = false;
    for (const until = Date.now() + TROUBLE_MS; Date.now() < until; await pause(ON_AND_OFF_MS)) {
      isOff = !isOff;
      if (this.flips) await this.setNetwork(isOff ? OFF : FREE);
      if (this.random.is(0.2)) await this.panel.comeBack();
      this.neverLocks(await readTexts(this.panel));
      total['lights read'] += 1;
    }
  }

  /** The number beside the light, and the one of the connection test, are the time that a read really takes. */
  async measure() {
    const check = (what, text) => {
      total['times measured'] += 1;
      const ms = Number(text.match(/([\d.]+) s/)?.[1]) * SECOND;
      if (!(ms >= this.takes && ms <= this.takes * (1 + MORE_SHARE))) this.wrong(`a read takes ${this.takes} ms, and the ${what} says "${text}"`);
    };
    check('light', (await readTexts(this.panel)).ping);
    await this.panel.tap('test-panel');
    const result = () => this.panel.frame.textContent('#test-panel-result');
    for (const until = Date.now() + 3 * READ_MS; !/: \w+\./.test(await result()) && Date.now() < until; await pause(100)) {
      const texts = await readTexts(this.panel);
      if (texts.light === OFFLINE[0]) this.wrong(`every read has its answer, and during the test it says ${texts['light-title']}`);
    }
    check('test', await result());
  }

  /** The person presses this and that in the bad network. Returns what was wanted last. */
  async choose() {
    const wanted = this.saved();
    for (let n = 0; n < PRESSES; n += 1) {
      const what = this.random.pick(['play', 'pause', 'stop', 'slide', 'slide', 'kin']);
      if (what === 'slide') Object.assign(wanted, await this.slide());
      else if (what === 'kin') Object.assign(wanted, await this.chooseKin());
      else Object.assign(wanted, await this.press(what));
      await pause(this.random.pick([0, 200, 1500, 3000]));
      this.neverLocks(await readTexts(this.panel));
    }
    return wanted;
  }

  async press(id) {
    if (await this.panel.frame.getAttribute(`#${id}`, 'aria-disabled') === 'true') return {};
    await this.panel.tap(id);
    total.choices += 1;
    return { run: { play: 'running', pause: 'paused', stop: 'stopped' }[id] };
  }

  async slide() {
    const { every } = await readChoice(this.panel);
    const step = every === 15 || (every < 60 && this.random.is(0.5)) ? 1 : -1;
    await this.panel.slide(step > 0 ? 'ArrowRight' : 'ArrowLeft');
    total.choices += 1;
    return { every: every + step * 15 };
  }

  async chooseKin() {
    const kin = this.random.pick(KINS).id;
    if (await this.panel.frame.inputValue('#kin') === kin) return {};
    await this.panel.frame.selectOption('#kin', kin);
    total.choices += 1;
    return { kin };
  }

  saved() {
    const { run, intervalMin: every, kinId: kin } = savedIn(Object.fromEntries(this.platform.files));
    return { run, every, kin };
  }

  /** The last choice of each kind is saved, or the panel says which one is not, and saves it with "Try again". */
  async checkChoices(wanted) {
    const shown = { ...await readChoice(this.panel), kin: await this.panel.frame.inputValue('#kin') };
    const { 'notice-text': notice } = await readTexts(this.panel);
    const saved = this.saved();
    const lost = Object.keys(wanted).filter((name) => saved[name] !== wanted[name]);
    more['choices saved in trouble'] += Object.keys(wanted).length - lost.length;
    more['choices with a notice'] += lost.length;
    const what = `wanted ${JSON.stringify(wanted)}, saved ${JSON.stringify(saved)}`;
    if (JSON.stringify(shown) !== JSON.stringify(saved)) this.wrong(`it shows ${JSON.stringify(shown)}, ${what}`);
    const said = { run: { running: 'Play', paused: 'Pause', stopped: 'Stop' }[wanted.run], every: 'Every', kin: 'The chosen Kin' };
    const isTold = (name) => notice.includes('was not saved: Kindroid') && notice.includes(said[name]);
    if (!lost.every(isTold)) this.wrong(`${lost} was lost, and the notice says: ${notice} (${what})`);
    if (!notice.includes('not saved')) return;
    if (!lost.length) more['notices of a choice that was saved'] += 1; // known: docs/decisoes.md
    await this.panel.tap('retry');
    await pause(4000); // two saves, at most one a second
    if (JSON.stringify(this.saved()) !== JSON.stringify(wanted)) this.wrong(`"Try again" saved ${JSON.stringify(this.saved())}, ${what}`);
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
    await this.panel.tap('stop');
    await pause(SAVED_MS);
    await this.panel.tap('play');
    const until = Date.now() + SAVED_MS;
    await this.shows(NO_LIGHT, 'afterwards');
    while (this.saved().run !== 'running' && Date.now() < until) await pause(10);
    if (this.saved().run !== 'running') this.wrong('Play was not saved on the good network');
    await this.panel.close();
    this.platform.close();
    total.networks += 1;
  }
}

await inOneQuarter(LONGEST_MS); // a send that is due meanwhile would confuse it
const files = await goodFiles();
await Promise.all(Object.keys(NETWORKS).map((name, i) => new Case(name, files, part.seed + i).live()));
part.finish(total, more);
