// A phone on which a choice is made, and at once another one of the same kind. Kindroid saves the newer one well, but carries
// out the older one long after it, with or without an answer. The panel then saves the newer one again if it is not too late,
// and Kindroid may refuse or lose that. Another device may then make the choice of the older one too.
// When the older one took the newer one away, the notice must name the newer one, and "Try again" must save it. What the
// other device chose is no older choice of this panel (docs/modules/clock.md).
import { FILES } from '../../src/core/saved.js';
import { openPanel, readTexts, savedIn } from './browser.mjs';
import { MINUTE, Model, QUARTER } from './model.mjs';
import { iso } from './part.mjs';
import { SAID_OF } from './tap-model.mjs';
import { KINS } from './world.mjs';

const START = Date.parse('2026-08-01T10:02:00Z');
const SECOND = 1000;
const NEVER = 1e9; // an answer after eleven days
const LANDS = [2, 4, 5, 6, 7, 9, 9, 12, 20, 45].map((seconds) => seconds * SECOND); // after the tap of the older choice
const ANSWERED = [0, 0, 0, 2 * SECOND, NEVER, NEVER]; // after that
const BETWEEN = [0, 300, 1200, 3000]; // the two taps
const WATCHED = [...Array(14).fill(SECOND), ...Array(24).fill(5 * SECOND)]; // until long after it has landed and was read
const LATER = 2; // the step from which Kindroid treats a save that goes again as follows
const AGAIN = [{}, { fails: true }, { silent: true }];
const ELSEWHERE = [null, null, 2, 12, 20, 30]; // the step at which another device chooses
/** Two choices of each kind, by its key in its file, for a panel that shows Paused, 30 minutes and the first Kin. */
const TWO_CHOICES = {
  run: [FILES.RUN, 'since', [['running', (panel) => panel.tap('play')], ['stopped', (panel) => panel.tap('stop')]]],
  intervalMin: [FILES.INTERVAL, 'changedAt', [[60, (panel) => panel.slide('End')], [15, (panel) => panel.slide('Home')]]],
  kinId: [FILES.CHOSEN_KIN, 'since', [KINS[1], KINS[0]].map(({ id }) => [id, (panel) => panel.frame.selectOption('#kin', id)])],
};

/** What must not be left to chance: the older save is answered in time, and the newer one cannot be put back over it. */
export const CERTAIN = [{ fails: true }, { silent: true }].map((again) => ({
  lands: 6 * SECOND, answered: 0, between: 300, elsewhere: null, again,
}));

export const totals = { 'older saves that land late': 0, 'newer choices taken away': 0, 'not put back': 0, 'chosen elsewhere since': 0 };

export class LatePhone {
  /** `note(what)` hears of everything that is not as it should be. `certain`: one of CERTAIN, in place of chance. */
  constructor(random, { app, note, certain }) {
    const [key, [path, time, both]] = random.pick(Object.entries(TWO_CHOICES));
    const [older, newer] = key === 'kinId' || random.is(0.5) ? both : [...both].reverse(); // the first Kin is chosen already
    const picked = () => {
      const [lands, answered, between, elsewhere, again] = [LANDS, ANSWERED, BETWEEN, ELSEWHERE, AGAIN].map((some) => random.pick(some));
      return { lands, answered, between, elsewhere, again };
    };
    const { lands, answered, between, elsewhere, again } = certain ?? picked();
    Object.assign(this, { app, key, path, time, older, newer, lands, answered, between, elsewhere, again });
    const what = `${older[0]} lands after ${lands} ms, answered ${answered} ms later, ${newer[0]} ${between} ms after it, `
      + `then saves ${JSON.stringify(again)}, elsewhere at step ${elsewhere}`;
    this.wrong = (that) => note(`${what}: ${that}`);
  }

  async notice() { return (await readTexts(this.panel))['notice-text']; }

  async live() {
    const files = new Model({ run: 'paused', kin: KINS[0].id, since: [START - QUARTER, START - QUARTER] }).files();
    this.panel = await openPanel(this.app, { t: START, files, onError: (message) => this.wrong(`an error in the page: ${message}`) });
    await this.panel.pass(3 * SECOND);
    await this.choose();
    await this.watch();
    await this.check();
    await this.panel.close();
  }

  async choose() {
    const { panel, older: [, chooseOlder], newer: [, chooseNewer] } = this;
    await panel.setTrouble({ 'files.write': { ms: this.lands, late: this.answered } });
    await chooseOlder(panel);
    await panel.pass(0);
    this.mine = (await panel.heard()).find(({ kin }) => kin === 'files.write').body;
    this.theirs = JSON.stringify({ ...JSON.parse(this.mine), [this.time]: iso(START + MINUTE) }); // the same at a time of its own
    await panel.setTrouble({});
    await panel.pass(this.between);
    await chooseNewer(panel);
  }

  async watch() {
    const { panel, path } = this;
    this.wasTold = false; // before another device chose: such a notice stays until its choice is saved
    for (const [step, ms] of WATCHED.entries()) {
      if (step === LATER) await panel.setTrouble({ 'files.write': this.again });
      if (step === this.elsewhere) {
        this.wasTold = await this.notice() !== '';
        if (this.wasTold && await panel.file(path) !== this.mine) this.wrong(`a notice, and the older one had not landed: "${await this.notice()}"`);
        await panel.setFile(path, this.theirs);
      }
      await panel.pass(ms);
    }
  }

  async check() {
    const [text, notice, newer] = [await this.panel.file(this.path), await this.notice(), this.newer[0]];
    const saves = (await this.panel.heard()).filter(({ kin }) => kin === 'files.write').length;
    const isTaken = text === this.mine;
    totals['older saves that land late'] += 1;
    totals['newer choices taken away'] += isTaken;
    totals['not put back'] += isTaken && saves > 1;
    totals['chosen elsewhere since'] += text === this.theirs;
    if (!isTaken && !(this.wasTold && text === this.theirs)) {
      if (notice) this.wrong(`the file holds ${text}, and the notice is "${notice}"`);
      return;
    }
    if (!notice.startsWith(`${SAID_OF[this.key](newer)} was not saved: Kindroid did not confirm it`)) {
      this.wrong(`the older one took ${newer} away, and the notice is "${notice}"`);
      return;
    }
    await this.panel.setTrouble({});
    await this.panel.tap('retry');
    await this.panel.pass(2 * SECOND);
    const saved = savedIn(await this.panel.choices())[this.key];
    if (saved !== newer || await this.panel.frame.isVisible('#notice')) this.wrong(`"Try again" did not save it: the file holds ${saved}`);
  }
}
