// What the stories of the guides share: a day of the real panel beside the real app, from the moment that Play is pressed,
// with what the person does and what must be so afterwards.
import { FILES } from '../../src/core/saved.js';
import { ENGINES, savedIn } from './browser.mjs';
import { clockOf, openDay } from './day.mjs';
import { LOCK, TITLES } from './light-model.mjs';
import { MINUTE, Model, quarterOf } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, iso, openPart } from './part.mjs';
import { failure, loadApp } from './world.mjs';

export const SECOND = 1000;
const TOGETHER = 8; // stories at once: they mostly wait
const DATE = '2026-08-04';
/** How far the clock of a phone is ahead. */
export const AHEAD = { right: 0, slow: -20 * MINUTE, fast: 20 * MINUTE };

export const OFFLINE = () => ({ fails: failure({ offline: true }) });
export const GOOD = () => ({});

export const green = (next) => ({ light: 'green', title: TITLES.good, next });
export const DARK = { light: 'none' };

/**
 * A part of the battery that tells the stories of one guide, by their numbers. `--phone` gives them a phone whose clock is
 * 20 minutes slow or fast. Then Play was pressed while it was still right, and the app has started once since the hour.
 */
export const openStories = (numbers) => openPart({ app: APP, engine: ENGINES, story: ['all', ...numbers], phone: Object.keys(AHEAD) }, { shown: 48 });

/** The moment of a clock on a day: "10:15" or "10:15:30", and "24:15" for the day after it. */
function momentOf(date, clock) {
  const [hours, minutes, seconds = 0] = clock.split(':').map(Number);
  return Date.parse(date) + (hours * 60 + minutes) * MINUTE + seconds * SECOND;
}

/** One day. `report` hears of everything that is not as it should be, `count` of every check. */
class Story {
  constructor({ date, report, count }) { Object.assign(this, { date, report, count }); }

  async open(part, app, { play = '10:02', every = 30, isRunning = false, ahead = AHEAD[part.phone], ...how }) {
    const t = this.at(play);
    const choices = new Model({ every });
    if (isRunning || ahead) choices.play(t);
    const state = ahead ? JSON.stringify({ v: 1, lastStartAt: iso(quarterOf(t) + 20 * SECOND) }) : null;
    const onError = (message) => this.wrong(`an error in the page: ${message}`);
    this.day = await openDay(app, part.app, { t, choices: choices.files(), engine: part.engine, ahead, state, onError, ...how });
    Object.assign(this, { ahead, panel: this.day.panel, world: this.day.world });
    await this.day.wait(3 * SECOND); // the panel reads its files
    if (!isRunning && !ahead) await this.tap('play');
  }

  at(clock) { return momentOf(this.date, clock); }

  /** What the phone shows at that moment. */
  onPhone(clock) { return clockOf(this.at(clock) + this.ahead); }

  wrong(what) { this.report(`${this.day ? iso(this.day.t) : 'at the beginning'}: ${what}`); }

  same(name, said, right) {
    this.count();
    if (said !== right) this.wrong(`${name}: ${said}, right is ${right}`);
  }

  // What happens

  until(clock) { return this.day.until(this.at(clock)); }

  kinIs(onAsk) { this.world.onAsk = onAsk; }

  async tap(id) { await this.panel.tap(id); await this.day.wait(2 * SECOND); }

  async slide(...keys) {
    for (const key of keys) await this.panel.slide(key);
    await this.day.wait(3 * SECOND);
  }

  /**
   * A question that goes out at `clock` while the person changes something. The run goes ahead of the panel's clock, so it is
   * given the `change` that `act` makes to one of the files a moment later, on the panel. The Kin replies, for nothing.
   */
  async during(clock, [path, change], act) {
    await this.day.until(this.at(clock) - SECOND);
    this.kinIs(GOOD);
    const changed = JSON.stringify({ ...JSON.parse(await this.panel.file(path)), ...change });
    this.world.during = () => { this.world.save({ [path]: changed }); this.world.during = () => {}; };
    await this.day.wait(24 * SECOND); // the start comes after 20 s, the reply 4 s after the question
    this.same('a send is out', Boolean((await this.record()).sending), true);
    await act(this.panel);
    await this.day.wait(2 * MINUTE);
    const { reply, log } = await this.record();
    this.same('its result', log[0].result, 'discarded');
    this.same('its reply is kept', reply !== null && Date.parse(reply.at) > this.at(clock), false);
  }

  // What must be so

  async record() { return JSON.parse(await this.panel.file(FILES.STATE)); }

  /** What is saved of the choices: { run, intervalMin, kinId }. */
  async choices() { return savedIn(await this.panel.choices()); }

  sent(...right) { this.same('sends', String(this.day.sends()), String(right)); }

  /** Compares some of the texts on the panel, by the id of their element. */
  async shows(right) {
    const texts = await this.day.texts();
    for (const [id, text] of Object.entries(right)) this.same(id, texts[id], text);
  }

  /** The lock is told in the same words by the status and by the light. Without it, nothing may name it. */
  checkLock(isLocked, texts) {
    if (isLocked) this.same('the status', `${texts.title}: ${texts.sentence}`, `${texts['light-title']}: ${texts['light-sentence']}`);
    else this.same(`"${LOCK}" on the page`, Object.values(texts).some((text) => text.includes(LOCK)), false);
  }

  /** Compares the light, its words and the next send with what they should be. */
  async sees({ light, title, next, says = [] }, frame) {
    const texts = await this.day.texts(frame);
    this.checkLock(Boolean(title?.includes(LOCK)), texts);
    const [shown, sentence] = [texts['light-title'], texts['light-sentence']];
    const isRight = texts.light === light && (!title || title.includes(shown)) && says.every((text) => sentence.includes(text));
    this.count();
    if (!isRight) this.wrong(`${texts.light}, ${shown}: ${sentence} Right is ${light}, ${title?.join(' or ') ?? 'any title'}: ${says.join(' ')}`);
    if (next) this.same('next send', texts.next, next);
  }
}

/** Tells the stories: `runs` holds [number, what happens in it, how its day begins]. */
export async function tellStories(part, runs) {
  const app = await loadApp(part.app);
  const failed = new Set();
  let checks = 0;
  const chosen = runs.filter(([number]) => ['all', number].includes(part.story));
  await inParallel(chosen, async ([number, tell, { date = DATE, ...how } = {}]) => {
    const report = (what) => {
      if (!failed.has(number) || part.story !== 'all') part.note(null, `--story ${number}, ${what}`); // more of it only on request
      failed.add(number);
    };
    const story = new Story({ date, report, count: () => { checks += 1; } });
    await story.open(part, app, how);
    await tell(story).finally(story.panel.close);
  }, TOGETHER);
  part.finish({ stories: chosen.length, checks }, { 'of them wrong': [...failed].sort((a, b) => a - b).join(' ') || 'none' });
}
