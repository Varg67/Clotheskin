// The stories of docs/guides/cenarios-relogio.md that have a side on the panel, on the real panel beside the real app, by
// their number. Written from the guide, not from the code. The others (2 to 4, 19, 22 and 24) are for the app alone.
import { FILES } from '../../src/core/saved.js';
import { MINUTE, QUARTER } from './model.mjs';
import { SECOND, green, openStories, tellStories } from './panel-story.mjs';
import { KINS } from './world.mjs';

const part = openStories(['1', ...Array.from({ length: 14 }, (_, i) => String(i + 5)), '20', '21', '23']);
const [, BO] = KINS;

const log = ({ panel }) => panel.frame.textContent('#log');
const every = async (s, minutes) => {
  await s.shows({ 'interval-value': minutes === 60 ? '1 hour' : `${minutes} minutes` });
  s.same('the saved interval', (await s.choices()).intervalMin, minutes);
};

const RHYTHM = {
  async 1(s) {
    await s.shows({ title: 'Running', next: '10:15' });
    await s.until('10:18');
    await s.shows({ last: '10:15', next: '10:45' });
    await s.until('10:48');
    await s.shows({ last: '10:45', next: '11:15' });
    await s.until('11:18');
    await s.sees(green('11:45'));
    s.sent('10:15', '10:45', '11:15');
  },
  async 5(s) {
    await s.until('23:50');
    await s.shows({ date: 'Thursday 31 December', last: '23:45', next: '1 Jan, 00:15' });
    await s.until('24:18');
    await s.shows({ date: 'Friday 1 January', last: '00:15', next: '00:45' });
    s.same('the send of last year in the list', (await log(s)).includes('31 Dec, 23:45'), true);
    s.sent('23:15', '23:45', '00:15');
  },
  async 7(s) {
    await s.until('10:50');
    await s.shows({ zone: 'UTC', time: s.onPhone('10:50'), next: '11:15' });
    s.world.tz = 'Asia/Tokyo';
    await s.until('11:18');
    await s.shows({ zone: 'Asia/Tokyo', time: s.onPhone('20:18'), last: '20:15', next: '20:45' });
    await s.until('11:48');
    s.sent('10:15', '10:45', '11:15', '11:45');
  },
};

const PERSON = {
  async 8(s) {
    await s.until('10:40');
    await s.shows({ next: '11:15' });
    await s.slide('Home');
    await every(s, 15);
    await s.shows({ next: '10:45' });
    await s.until('11:03');
    s.sent('10:15', '10:45', '11:00');
  },
  async 9(s) {
    await s.until('10:20');
    await s.shows({ next: '10:30' });
    await s.slide('End');
    await every(s, 60);
    await s.shows({ next: '11:15' });
    await s.until('11:18');
    s.sent('10:15', '11:15');
  },
  async 10(s) {
    await s.until('10:20');
    await s.slide('End', 'ArrowLeft', 'Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft');
    await every(s, 45);
    await s.shows({ next: '11:00' });
    await s.until('11:03');
    s.sent('10:15', '11:00');
  },
  async 11(s) {
    await s.until('10:20');
    const { page, frame } = s.panel;
    const finger = await page.context().newCDPSession(page);
    const { x, y, width, height } = await frame.locator('#track').boundingBox();
    const [from, middle] = [x + width * 0.9, y + height / 2];
    const touch = (type, dy) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from, y: middle + dy }] });
    await touch('touchStart', 0);
    for (let dy = -10; dy >= -200; dy -= 10) await touch('touchMove', dy);
    await touch('touchEnd');
    await s.day.wait(3 * SECOND);
    s.same('the page has scrolled', await frame.evaluate(() => globalThis.scrollY > 100), true);
    await every(s, 30);
    await s.shows({ next: '10:45' });
  },
  async 12(s) {
    await s.until('10:20');
    await s.tap('pause');
    await s.shows({ title: 'Paused' });
    await s.until('10:30');
    await s.tap('play');
    await s.shows({ title: 'Running', next: '10:45' });
    await s.until('10:48');
    s.sent('10:15', '10:45');
  },
  async 13(s) {
    await s.until('10:20');
    await s.tap('pause');
    await s.until('10:50');
    await s.tap('play');
    await s.shows({ next: '11:00' });
    await s.until('11:03');
    await s.shows({ next: '11:30' });
    s.same('a missed send in the list', /missed/i.test(await log(s)), false);
    await s.until('11:33');
    s.sent('10:15', '11:00', '11:30');
  },
  async 14(s) {
    await s.until('10:20');
    await s.tap('stop');
    await s.shows({ title: 'Stopped' });
    await s.until('10:50');
    await s.tap('play');
    await s.shows({ next: '11:00' });
    await s.until('11:33');
    await s.shows({ next: '12:00' });
    s.sent('10:15', '11:00', '11:30');
  },
  async 15(s) {
    await s.until('10:20');
    await s.panel.page.evaluate(() => { // the tap, and the panel is gone
      const { document } = globalThis;
      const frame = document.querySelector('iframe');
      frame.contentDocument.getElementById('stop').click();
      frame.remove();
    });
    s.day.isAsleep = true;
    await s.until('11:00');
    s.same('the saved choice', (await s.choices()).run, 'stopped');
    s.sent('10:15');
  },
  async 16(s) {
    await s.during('10:45', [FILES.RUN, { run: 'stopped' }], (panel) => panel.tap('stop'));
    await s.shows({ title: 'Stopped' });
    s.same('the saved choice', (await s.choices()).run, 'stopped');
    await s.until('11:20');
    s.sent('10:15', '10:45');
  },
  async 17(s) {
    const since = new Date(s.at('10:45:23')).toISOString();
    await s.during('10:45', [FILES.CHOSEN_KIN, { kinId: BO.id, since }], (panel) => panel.frame.selectOption('#kin', BO.id));
    await s.shows({ next: '11:00' });
    await s.until('11:03');
    s.sent('10:15', '10:45', '11:00');
    s.same('the one asked at 11:00', s.world.asks.at(-1).kinId, BO.id);
    await s.shows({ next: '11:30' });
  },
  async 18(s) {
    await s.until('10:20');
    const [first, second] = s.panel.frames;
    await s.panel.tap('stop', first);
    await s.panel.slide('End', second); // it still shows "Running"
    await s.day.wait(5 * SECOND);
    s.same('the saved choice', (await s.choices()).run, 'stopped');
    await s.until('10:23');
    for (const frame of [first, second]) {
      const { title, 'interval-value': shown } = await s.day.texts(frame);
      s.same('both panels', `${title}, ${shown}`, 'Stopped, 1 hour');
    }
    await s.until('11:20');
    s.sent('10:15');
  },
};

const TROUBLE = {
  async 20(s) {
    s.day.delay = (quarter) => (quarter >= s.at('10:45') && quarter <= s.at('13:30') ? null : 20 * SECOND);
    await s.until('10:52');
    await s.sees({ light: 'yellow', title: ['No sign of a start'] });
    await s.until('13:48');
    await s.sees(green('14:15'));
    s.same('6 sends missed in the list', (await log(s)).includes('6 sends missed'), true); // 10:45 to 13:15
    s.sent('10:15', '13:45');
  },
  async 21(s) {
    await s.until('10:44');
    s.kinIs(() => ({ kill: 'before' }));
    await s.until('10:50');
    s.kinIs(() => ({}));
    await s.until('11:03');
    s.same('"Not finished" in the list', (await log(s)).includes('10:45Not finished'), true);
    await s.sees(green('11:30'));
    s.sent('10:15', '10:45', '11:00');
  },
};

/**
 * Story 6: sends every 30 real minutes through a night in which the clocks change. `right`: each next send as it is shown. For
 * a fast phone the first one is over before the panel has seen a start.
 */
const night = (...right) => async (s) => {
  for (const [i, time] of right.entries()) {
    const next = i === 0 && s.ahead > 0 ? 'at the next start' : time;
    const { next: shown } = await s.day.texts();
    s.same('next', s.ahead ? shown.slice(-next.length) : shown, next); // the day of a wrong phone may be another one
    await s.day.wait(2 * QUARTER);
  }
  const starts = [...new Set(s.world.asks.map(({ startedAt }) => startedAt - (startedAt % QUARTER)))];
  s.same('minutes between sends', String([...new Set(starts.slice(1).map((start, i) => (start - starts[i]) / MINUTE))]), '30');
  s.same('sends', starts.length, right.length);
};

/** Story 23, one of the choices: nothing is sent, nothing is touched, and the panel asks for them. Then all goes on. */
async function choicesDamaged(s, path) {
  const damaged = '{"v":1,"run":';
  await s.until('10:20');
  await s.day.put(path, damaged);
  await s.until('10:50');
  s.same('the file', await s.panel.file(path), damaged);
  s.same('it asks to choose again', /choose/i.test((await s.day.texts())['notice-text']), true);
  s.sent('10:15');
  await s.panel.frame.selectOption('#kin', BO.id);
  await s.slide('End');
  await s.tap('play');
  await s.shows({ title: 'Running', next: '11:00', 'notice-text': '' });
  await s.until('11:03');
  s.sent('10:15', '11:00');
}

/** Story 23, the record: a copy is kept, and the app starts over. */
async function recordDamaged(s) {
  const damaged = '{"v":1,"failures":';
  await s.until('10:20');
  await s.day.put(FILES.STATE, damaged);
  await s.until('10:22');
  await s.shows({ title: 'The record is damaged' });
  await s.until('10:33');
  s.same('the copy', s.world.files.get(FILES.STATE_DAMAGED), damaged);
  await s.sees(green('11:00'));
  s.sent('10:15', '10:30');
}

const HOWS = {
  5: { date: '2026-12-31', play: '23:02' }, 8: { every: 60 }, 9: { every: 15 }, 18: { panels: 2 }, 11: { look: { hasTouch: true } },
};
const LONDON = { tz: 'Europe/London', look: { timezoneId: 'Europe/London' } }; // before its first start the panel has only the zone of the phone
const RUNS = [
  ...Object.entries({ ...RHYTHM, ...PERSON, ...TROUBLE }).map(([number, tell]) => [number, tell, HOWS[number]]),
  ['6', night('01:15', '01:45', '01:15', '01:45', '02:15'), { ...LONDON, date: '2026-10-25', play: '00:02' }],
  ['6', night('00:15', '00:45', '02:15', '02:45', '03:15'), { ...LONDON, date: '2027-03-28', play: '00:02' }],
  ...[FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN].map((path) => ['23', (s) => choicesDamaged(s, path)]), ['23', recordDamaged],
];
/** A wrong phone shows its own date, and a fast one is not corrected before the panel has seen a start: story 1 looks earlier. */
const NOT_WITH = { right: [], slow: ['5'], fast: ['1', '5'] };
const canTell = ([number]) => {
  if (number === '11' && part.engine !== 'chromium') return false; // only Chromium can be scrolled by a finger from here
  return !NOT_WITH[part.phone].includes(number);
};
const left = [...new Set(RUNS.filter((run) => !canTell(run)).map(([number]) => number))];
if (left.length) console.log(`  left out in ${part.engine}, with a phone that is ${part.phone}: ${left.join(' ')}`);
await tellStories(part, RUNS.filter(canTell));
