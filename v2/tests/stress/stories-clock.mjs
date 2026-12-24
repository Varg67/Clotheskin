// The stories of docs/guides/cenarios-relogio.md that are about the app, by their numbers and with their times. Stories 10,
// 11, 15 and 18 are about the panel, and so are the words on it in the others. How one is lived is in stories.mjs.
import { FILES } from '../../src/core/saved.js';
import { KINS, failure } from './world.mjs';

const SECOND = 1000;
const HALF_HOUR = 30 * 60 * SECOND;
const SUMMER_TIME = { zone: 'America/New_York', nights: { '2026-03-08': '03:20', '2026-11-01': '02:20' } }; // Play is before 2 at night there
const TOO_MANY = (retryAfterMs) => failure({ status: 429, retryAfterMs });
const states = (call, path) => call === 'write' && path === FILES.STATE;

/** The results in the log that are no send. */
const missedOf = (story) => story.record().log.filter(({ result }) => result === 'missed').map(({ count }) => count);

export const CLOCK_STORIES = {
  1: async (story) => {
    await story.until('11:15');
    story.sends('10:15 10:45 11:15');
  },
  2: async (story) => {
    story.begin({ play: '10:15:30' });
    await story.startAt('10:16:30'); // the one of 10:15, that came late
    await story.until('10:45');
    story.sends('10:30');
  },
  3: async (story) => {
    const RHYTHMS = { 15: ['10:30', '10:15 10:30'], 30: ['10:45', '10:15 10:45'], 45: ['11:45', '10:15 11:00 11:45'], 60: ['11:15', '10:15 11:15'] };
    for (const [every, [end, sends]] of Object.entries(RHYTHMS)) {
      story.begin({ every: Number(every) });
      await story.until(end);
      story.sends(sends);
    }
  },
  4: async (story) => {
    await story.until('10:30');
    await story.startAt('10:47');
    story.sends('10:15 10:45');
    story.next('11:15');
    await story.until('11:15');
    story.sends('10:15 10:45 11:15');
  },
  5: async (story) => {
    story.begin({ day: '2026-12-31', play: '23:02' });
    await story.until('25:00');
    story.sends('23:15 23:45 00:15 00:45');
    story.same('the last day', story.record().lastSlot, '2027-01-01T00:45:00.000Z');
  },
  6: async (story) => {
    for (const [day, play] of Object.entries(SUMMER_TIME.nights)) {
      story.begin({ day, play, tz: SUMMER_TIME.zone });
      const [hours] = play.split(':');
      await story.until(`${Number(hours) + 8}:00`);
      const slots = story.record().log.map(({ slot }) => Date.parse(slot)).reverse();
      story.same('sends in the night', slots.length, 16);
      for (const [i, slot] of slots.entries()) if (i > 0) story.same('ms between two sends', slot - slots[i - 1], HALF_HOUR);
    }
  },
  7: async (story) => {
    await story.until('10:45');
    story.world.tz = 'Asia/Tokyo';
    await story.until('11:45');
    story.sends('10:15 10:45 11:15 11:45');
    story.same('time zone', story.record().tz, 'Asia/Tokyo');
  },
  8: async (story) => {
    story.begin({ every: 60 });
    await story.until('10:30');
    story.press('10:40', 'slide', 15);
    story.next('10:45');
    await story.until('11:00');
    story.sends('10:15 10:45 11:00');
  },
  9: async (story) => {
    story.begin({ every: 15 });
    await story.until('10:15');
    story.press('10:20', 'slide', 60);
    story.next('11:15');
    await story.until('11:15');
    story.sends('10:15 11:15');
  },
  12: async (story) => {
    await story.until('10:15');
    story.press('10:20', 'pause');
    story.press('10:30', 'play');
    story.next('10:45');
    await story.until('10:45');
    story.sends('10:15 10:45');
  },
  13: async (story) => {
    await story.until('10:15');
    story.press('10:20', 'pause');
    await story.until('10:45');
    story.press('10:50', 'play');
    story.next('11:00');
    await story.until('11:30');
    story.sends('10:15 11:00 11:30');
    story.same('missed sends', missedOf(story), '');
  },
  14: async (story) => {
    await story.until('10:15');
    story.press('10:20', 'stop');
    await story.until('10:45');
    story.press('10:50', 'play');
    await story.until('11:30');
    story.sends('10:15 11:00 11:30');
    story.same('missed sends', missedOf(story), '');
  },
  16: async (story) => {
    await story.until('10:30');
    const { reply } = story.record();
    await story.until('10:45', { during: () => story.press('10:45', 'stop') });
    story.same('reply that is kept', story.record().reply.at, reply.at);
    story.same('result', story.record().log[0].result, 'discarded');
    await story.until('12:00', { during: () => {} });
    story.same('questions', story.asks().length, 2);
  },
  17: async (story) => {
    await story.until('10:15', { during: () => story.press('10:15', 'choose', KINS[1].id) });
    story.same('reply that is kept', story.record().reply, null);
    story.next('10:30');
    await story.until('10:30', { during: () => {} });
    story.same('the Kins that were asked', story.asks().map(({ kinId }) => kinId), KINS.map(({ id }) => id));
    story.same('the Kin of the reply', story.record().reply.kinId, KINS[1].id);
  },
  19: async (story) => {
    await story.until('10:30');
    story.missesUntil('10:45');
    await story.until('11:00');
    story.same('questions', story.asks().length, 2);
    story.next('11:30');
    await story.until('11:30');
    story.sends('10:15 11:00 11:30');
  },
  20: async (story) => {
    await story.until('10:30');
    story.missesUntil('13:30');
    await story.until('13:45');
    story.same('questions', story.asks().length, 2);
    story.sends('10:15 13:45');
    story.same('missed sends', missedOf(story), 6);
    story.next('14:15');
  },
  21: async (story) => {
    await story.until('10:45', { onAsk: () => (story.asks().length === 2 ? { kill: 'before' } : {}) });
    await story.until('11:00');
    story.sends('10:15 10:45/ 11:00');
    story.same('questions', story.asks().length, 3);
    story.next('11:30');
  },
  22: async (story) => {
    await story.until('10:15', { onAsk: () => ({ ms: 74 * SECOND }) });
    story.same('ms of the reply', story.record().reply.ms, 74 * SECOND);
    await story.until('10:45', { onAsk: () => ({ ms: 76 * SECOND }) });
    story.same('result', story.record().log[0].result, 'slow');
    story.next('11:00');
    await story.until('11:00', { onAsk: () => ({}) });
    story.sends('10:15 10:45- 11:00');
    story.same('questions', story.asks().length, 3);
  },
  23: async (story) => {
    for (const path of [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN]) {
      story.begin();
      const { files } = story.world;
      await story.until('10:15');
      const chosen = files.get(path);
      files.set(path, 'broken');
      await story.until('10:45');
      story.same(`questions with ${path} broken`, story.asks().length, 1);
      story.same(path, files.get(path), 'broken');
      files.set(path, chosen);
      files.set(FILES.STATE, 'broken');
      await story.until('11:00');
      story.same('the copy', files.get(FILES.STATE_DAMAGED), 'broken');
      story.sends('11:00');
      story.next('11:30');
    }
  },
  24: async (story) => {
    for (const [day, waitMs] of [['2026-12-20', 1100], ['2026-12-21', 5000]]) {
      story.begin({ day });
      const saves = [];
      const plan = (call, path, n) => {
        if (states(call, path)) saves.push(story.world.t);
        return states(call, path) && n === 1 ? { fails: TOO_MANY(waitMs), ms: 0 } : {};
      };
      await story.until('10:15', { plan });
      story.sends('10:15');
      story.same('ms until the second try', saves[1] - saves[0], waitMs);
      await story.until('10:45', { plan: (...call) => (states(...call) && call[2] > 1 ? { fails: TOO_MANY(waitMs) } : {}) });
      story.same('a send without an end is open', story.record().sending?.slot.slice(11, 16), '10:45'); // the last save failed twice
      await story.until('11:00', { plan: () => ({}) });
      story.sends('10:15 10:45/ 11:00');
    }
  },
};
