// The stories 1 to 37 of docs/guides/cenarios-sonho.md, by their numbers and with their times, in the nights of stories-sleep.mjs. A
// time after midnight counts on: 31:30 is 07:30. The stories 38 to 45 are about the panel: their place is panel-stories.mjs.
import { FILES } from '../../src/core/saved.js';
import { TEXT_MAX } from './dream-model.mjs';
import { DREAM, SLEEP } from './notes-model.mjs';
import { SLIPS, withSlips } from './slips.mjs';
import { DREAMING, NO, PLACE, SLEEP_FILE, UNCLEAR, YES, topicOf } from './sleep-model.mjs';
import { A, B, FOLLOWED, OFFLINE, USUAL, isRead, nightOf, savesSleep } from './stories-sleep.mjs';

const BEACH = 'I was walking on a beach';
const ON_A_BEACH = { dreamed: 'yes', dream: BEACH };
const TOLD_IN = { night: '23:15 to 07:30', short: '23:15 to 03:15' };
const NO_TIME_LEFT = 70000; // ms that the first reply takes

/** A night of the guide, with a Kin that dreams. `said`: what it says to that question, instead of the beach. */
function dreamingOf(story, { said = ON_A_BEACH, ...more } = {}) {
  const night = nightOf(story, { dreams: { '00:00': said }, ...more });
  const { world } = story;
  const asked = () => world.asks.filter(({ question }) => topicOf(question) === DREAMING);
  return {
    ...night,
    /** The starts with a question for a dream, such as "31:30 32:30". */
    asksDream: (right) => story.same('the questions for a dream', asked().map(({ startedAt }) => night.clock(startedAt)).join(' '), right),
    /** What the last of them says of the sleep: '' for nothing. */
    asksAbout(right) {
      const { question } = asked().at(-1) ?? { question: 'no question' };
      story.same('the sleep in the question for a dream', /You slept [^.]*\./.exec(question)?.[0] ?? '', right);
    },
    /** What is saved of the dream, such as "yes: I fell", "no", or "null" while there is no reply. */
    dream(right, kin = A) {
      const { dream } = JSON.parse(world.files.get(SLEEP_FILE) ?? '{"sleeps":{}}').sleeps[kin] ?? {};
      story.same('the saved dream', dream ? [dream.said, dream.text].filter(Boolean).join(': ') : dream, right);
    },
    /** The questions since this time that name the beach. */
    beachSince: (time) => world.asks.filter(({ startedAt, question }) => startedAt >= story.at(time) && question.includes('beach')).length,
  };
}

/** Such a night until a quarter hour in the morning. */
async function dreamt(story, until, more) {
  const night = dreamingOf(story, more);
  await story.until(until);
  return night;
}

/** Each of these replies in a night of its own: what is saved of it, and what the Kin is told. */
async function eachSaid(story, replies, { saved, told }) {
  for (const said of replies) {
    const night = await dreamt(story, '31:45', { said });
    night.asksDream('31:30');
    night.dream(saved);
    night.notes(`31:45 A ${TOLD_IN.night} for 12 h`, told ? `31:45 A dreamed: ${told} for 12 h` : '');
  }
}

const notesOfBoth = (night, more = '') => night.notes(
  `31:45 A ${TOLD_IN.night} for 12 h${more}`, `31:45 A dreamed: ${BEACH}. for 12 h${more}`);

export const DREAM_STORIES = {
  1: async (story) => {
    const night = await dreamt(story, '31:30');
    night.followed(`${FOLLOWED}, 31:30 dream`);
    night.asksAbout('You slept from about 23:15 to about 07:30.');
    night.dream(`yes: ${BEACH}`);
  },
  2: async (story) => {
    const night = await dreamt(story, '33:30');
    night.followed(`${FOLLOWED}, 31:30 dream, 32:30 outfit, 33:30 outfit`);
  },
  3: async (story) => {
    const night = await dreamt(story, '31:30');
    night.notes('');
    await story.until('31:45');
    notesOfBoth(night);
    story.same('the order of the notes', story.world.notes.map(({ key }) => key).join(), [SLEEP, DREAM].join());
  },
  4: async (story) => notesOfBoth(await dreamt(story, '45:00'), ', 43:30 A back'),
  5: async (story) => {
    const dreams = { '00:00': ON_A_BEACH, '55:00': { dreamed: 'yes', dream: 'I flew' } };
    const night = dreamingOf(story, { sleeps: { ...USUAL, '47:30': YES, '55:30': NO }, dreams });
    await story.until('47:30');
    night.dream(null);
    await story.until('55:30');
    night.asksDream('31:30 55:30');
    story.same('the questions with the old dream', night.beachSince('31:30'), 0);
    night.dream('yes: I flew');
    await story.until('55:45');
    night.notes(`31:45 A ${TOLD_IN.night} for 12 h, 43:30 A back, 55:45 A 23:30 to 07:30 for 12 h`,
      `31:45 A dreamed: ${BEACH}. for 12 h, 43:30 A back, 55:45 A dreamed: I flew. for 12 h`);
  },
  6: async (story) => notesOfBoth(await dreamt(story, '38:45', { sleeps: { ...USUAL, '38:30': YES } }), ', 38:45 A back'),
  7: async (story) => {
    const night = await dreamt(story, '18:15', { play: '13:02', sleeps: { '14:15': YES, '15:15': NO }, hours: { '00:00': '15:00' } });
    night.followed('13:15 outfit, 14:15 hour, 15:15 outfit, 16:15 outfit, 17:15 outfit, 18:15 outfit');
    night.notes('15:30 A 14:15 to 15:00 for 12 h');
    night.dream(null);
  },
  8: async (story) => {
    const night = await dreamt(story, '17:00', { play: '13:02', every: 15, sleeps: { '14:00': YES, '17:00': NO }, hours: { '00:00': '17:00' } });
    night.sleep('awake 14:00-17:00');
    night.asksDream('17:00');
    night.asksAbout('You slept from about 14:00 to about 17:00.');
  },
  9: async (story) => {
    const night = await dreamt(story, '17:15', { play: '13:02', every: 15, sleeps: { '14:00': YES, '16:45': NO }, hours: { '00:00': '16:45' } });
    night.sleep('awake 14:00-16:45');
    night.followed('13:15 outfit, 13:30 outfit, 13:45 outfit, 14:00 hour, 14:15 outfit, 16:45 outfit, 17:00 outfit, 17:15 outfit');
  },
  10: async (story) => {
    const night = await dreamt(story, '31:30', { sleeps: { '23:15': YES, '24:15': NO, '25:15': YES, '31:30': NO } });
    night.followed(`${FOLLOWED}, 25:15 outfit, 31:30 dream`);
    night.sleep('awake 23:15-31:30');
    night.asksAbout('You slept from about 23:15 to about 07:30.');
  },
  11: async (story) => {
    const night = await dreamt(story, '27:00', { sleeps: { '23:15': YES, '27:15': NO, '28:15': YES, '31:30': NO } });
    story.press('27:05', 'play');
    await story.until('31:45');
    night.asksDream('27:15');
    night.sleep('awake 23:15-31:30');
    night.notes(`27:30 A ${TOLD_IN.short} for 12 h, 28:30 A back, 31:45 A ${TOLD_IN.night} for 12 h`,
      `27:30 A dreamed: ${BEACH}. for 12 h, 28:30 A back, 31:45 A dreamed: ${BEACH}. for 12 h`);
  },
  12: async (story) => {
    const night = await pausedUntil(story, '33:50');
    await story.until('34:00');
    night.sleep('awake 23:15-31:30');
    night.followed('22:15 outfit, 23:15 hour, 34:00 dream');
  },
  13: async (story) => {
    const night = await pausedUntil(story, '34:50');
    await story.until('35:00');
    night.sleep('awake 23:15-31:30');
    night.followed('22:15 outfit, 23:15 hour, 35:00 outfit');
  },
  14: async (story) => { // how it was before this module is compared by regress.mjs
    const night = await dreamt(story, '26:30', { sleeps: {} });
    night.followed('22:15 outfit, 23:15 outfit, 24:15 outfit, 25:15 outfit, 26:15 outfit');
    night.notes('');
    night.dream(null);
  },
  15: async (story) => {
    for (const unclear of [UNCLEAR, 'unknown']) {
      const night = await dreamt(story, '31:30', { sleeps: { ...USUAL, '31:30': unclear, '32:30': NO } });
      night.asksDream('');
      await story.until('32:30');
      night.asksDream('32:30');
    }
  },
  '15, awake already': async (story) => { // the dream waits for a clear no
    const night = dreamingOf(story, { sleeps: { ...USUAL, '32:30': UNCLEAR, '33:30': NO } });
    night.end(DREAMING, { fails: OFFLINE });
    await story.until('33:30');
    night.followed(`${FOLLOWED}, 31:30 dream, 32:30 outfit, 33:30 dream`);
  },
  16: async (story) => eachSaid(story, [{ dreamed: 'no', dream: 'none' }], { saved: 'no' }),
  17: async (story) => eachSaid(story, [{ dreamed: 'no', dream: BEACH }], { saved: 'no' }),
  18: async (story) => eachSaid(story, ['none', 'None.', undefined].map((dream) => ({ dreamed: 'yes', dream })), { saved: 'unknown' }),
  19: async (story) => {
    for (const dream of [BEACH, 'I dreamed of a beach']) await eachSaid(story, [{ dream }], { saved: `yes: ${dream}`, told: `${dream}.` });
  },
  20: async (story) => eachSaid(story, ['unknown', 'maybe', 'yes, no'].map((dreamed) => ({ dreamed, dream: BEACH })), { saved: 'unknown' }),
  21: async (story) => eachSaid(story, [{ dreamed: 'yes, a strange one', dream: BEACH }], { saved: `yes: ${BEACH}`, told: `${BEACH}.` }),
  22: async (story) => {
    for (const text of ['', BEACH]) {
      const night = dreamingOf(story);
      night.end(DREAMING, { text });
      await story.until('33:30');
      night.followed(`${FOLLOWED}, 31:30 dream, 32:30 outfit, 33:30 outfit`);
      night.dream('unknown');
      night.notes(`31:45 A ${TOLD_IN.night} for 12 h`);
    }
  },
  23: async (story) => {
    const quoted = { dreamed: 'yes', dream: 'I read "Dune" on a beach' };
    const written = { saved: `yes: ${quoted.dream}`, told: "I read 'Dune' on a beach." };
    await eachSaid(story, [quoted], written);
    for (const [name, slips] of Object.entries(SLIPS)) {
      const [said, right] = name === 'quotes in the texts' ? [quoted, written] : [ON_A_BEACH, { saved: `yes: ${BEACH}`, told: `${BEACH}.` }];
      const night = dreamingOf(story, { write: (fields) => withSlips(Object.entries(fields), slips), said });
      await story.until('31:45');
      night.dream(right.saved);
      night.notes(`31:45 A ${TOLD_IN.night} for 12 h`, `31:45 A dreamed: ${right.told} for 12 h`);
    }
  },
  24: async (story) => {
    for (const [dream, told] of [[BEACH, `${BEACH}.`], ...['I fell.', 'I fell!', 'Did I fall?'].map((text) => [text, text])]) {
      await eachSaid(story, [{ dreamed: 'yes', dream }], { saved: `yes: ${dream}`, told });
    }
  },
  25: async (story) => {
    const kept = `I ran ${'on'.repeat(TEXT_MAX)}`.slice(0, TEXT_MAX);
    await eachSaid(story, [{ dreamed: 'yes', dream: `${kept}${'x'.repeat(100)}` }], { saved: `yes: ${kept}`, told: `${kept}.` });
  },
  26: async (story) => {
    const night = dreamingOf(story);
    night.end(DREAMING, { fails: OFFLINE });
    await story.until('31:30');
    story.same('the send', story.record().log[0].result, 'ok');
    story.same('failures', story.record().failures, 0);
    night.end(DREAMING);
    await story.until('33:30');
    night.followed(`${FOLLOWED}, 31:30 dream, 32:30 dream, 33:30 outfit`);
  },
  27: async (story) => {
    const night = dreamingOf(story);
    night.end(DREAMING, { fails: OFFLINE });
    await story.until('36:30');
    night.followed(`${FOLLOWED}, 31:30 dream, 32:30 dream, 33:30 dream, 34:30 outfit, 35:30 outfit, 36:30 outfit`);
  },
  '27 with 15 minutes': async (story) => {
    const night = dreamingOf(story);
    night.end(DREAMING, { fails: OFFLINE });
    await story.until('31:30');
    story.press('31:31', 'slide', 15);
    await story.until('32:15');
    night.followed(`${FOLLOWED}, 31:30 dream, 31:45 dream, 32:00 dream, 32:15 outfit`);
  },
  '27, and the clock was ahead': async (story) => { // it is put back, and the end of the sleep is still to come
    const night = dreamingOf(story, { sleeps: { ...USUAL, '31:15': NO } });
    night.end(DREAMING, { fails: OFFLINE });
    await story.until('31:30');
    story.world.files.delete(FILES.STATE);
    await story.startAt('31:16');
    night.followed(`${FOLLOWED}, 31:30 dream, 31:15 outfit`);
  },
  28: async (story) => {
    const night = dreamingOf(story);
    night.end(DREAMING, { during: () => story.press('31:31', 'stop') });
    await story.until('32:00');
    night.dream(null);
    night.end(DREAMING);
    story.press('32:05', 'play');
    await story.until('32:15');
    night.asksDream('31:30 32:15');
    night.dream(`yes: ${BEACH}`);
  },
  29: async (story) => {
    const night = dreamingOf(story);
    night.end(DREAMING, { during: () => story.press('31:31', 'choose', B) });
    await story.until('34:00');
    night.dream(null);
    night.sleep('awake', B);
    night.dream(null, B);
    night.notes('');
  },
  30: async (story) => {
    const night = await dreamt(story, '34:00');
    story.press('34:05', 'stop');
    await story.until('35:00');
    notesOfBoth(night, ', 34:15 A back');
  },
  31: async (story) => {
    const night = await dreamt(story, '34:00');
    story.press('34:05', 'choose', B);
    await story.until('36:00');
    notesOfBoth(night, ', 34:15 A back');
  },
  32: async (story) => {
    const night = await dreamt(story, '31:15');
    night.calls(isRead(SLEEP_FILE), { fails: OFFLINE });
    await story.until('31:30');
    story.same('the send', story.record().log[0].result, 'ok');
    night.calls();
    await story.until('32:30');
    night.followed(`${FOLLOWED}, 31:30 outfit, 32:30 dream`);
  },
  33: async (story) => {
    const night = await dreamt(story, '31:15');
    night.calls((call, path, n) => savesSleep(call, path) && n > 1, { fails: OFFLINE }); // the first one is about the sleep
    await story.until('31:30');
    night.sleep('awake 23:15-31:30');
    night.dream(null);
    night.calls();
    await story.until('32:30');
    night.asksDream('31:30 32:30');
    night.dream(`yes: ${BEACH}`);
  },
  '33, and never': async (story) => {
    const night = await dreamt(story, '31:15');
    night.calls((call, path, n) => savesSleep(call, path) && n > 1, { fails: OFFLINE });
    await story.until('34:30');
    night.followed(`${FOLLOWED}, 31:30 dream, 32:30 dream, 33:30 dream, 34:30 outfit`);
    night.dream(null);
  },
  34: async (story) => {
    for (const kill of ['before', 'after']) {
      const night = dreamingOf(story);
      night.end(DREAMING, { kill });
      await story.until('31:30');
      night.end(DREAMING);
      await story.until('32:30');
      night.asksDream('31:30 32:30');
      night.dream(`yes: ${BEACH}`);
    }
  },
  35: async (story) => {
    for (const [failing, other] of [[SLEEP, DREAM], [DREAM, SLEEP]]) {
      const night = await dreamt(story, '31:30');
      night.calls((call, path) => call === 'tell' && path === failing, { fails: OFFLINE });
      await story.until('31:45');
      const told = story.world.notes.filter(({ key }) => key === other);
      story.same(`times that ${other} was told`, told.length, 1);
      story.same('what the Kin was told', story.world.drawers.at(story.world.t).map(({ key }) => key).join(), other);
    }
  },
  36: async (story) => {
    const night = dreamingOf(story);
    story.world.tz = undefined;
    await story.until('32:30');
    night.asksDream('32:15');
    night.asksAbout('');
    night.notes('', `32:30 A dreamed: ${BEACH}. for 12 h`);
  },
  37: async (story) => {
    const night = await dreamt(story, '31:15');
    night.end(PLACE, { ms: NO_TIME_LEFT });
    await story.until('31:30');
    night.followed(FOLLOWED);
    night.end(PLACE);
    await story.until('32:30');
    night.followed(`${FOLLOWED}, 32:30 dream`);
  },
};

/** The person presses Pause at 23:50, and Play at this time. */
async function pausedUntil(story, play) {
  const night = await dreamt(story, '23:45');
  story.press('23:50', 'pause');
  await story.until(`${play.slice(0, 3)}45`);
  story.press(play, 'play');
  return night;
}
