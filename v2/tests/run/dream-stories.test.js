// The stories of v2/docs/guides/cenarios-sonho.md through whole starts of the app, by their numbers. What happens in the panel (38
// to 45, 52 to 55) is not here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE } from '../helpers/fake-kindroid.js';
import { at, resting, sleeper, until } from '../helpers/sleeper.js';

const FILE = 'sleep.json';
const BEACH = { dreamed: 'yes', dream: 'I was walking on a beach' };
const NIGHT = 'Your last sleep was from about 23:15 to about 07:30.';
const DREAM = 'Earlier, while you slept, you dreamed this: I was walking on a beach.';
const day = (time) => at(time, 22);
const next = (time) => at(time, 23);
const told = (world, kinId) => [world.told(kinId), world.toldDream(kinId)];

/** The night until 07:20, in which the Kin rests: it dreams of the beach. */
async function night(options) {
  const world = await resting({ dreams: BEACH, ...options });
  await world.runUntil(at('07:20'));
  world.newSends();
  return world;
}
/** The same Kin at 07:50, with both notes. */
async function morning() {
  const world = await night();
  await world.runUntil(at('07:50'));
  assert.deepEqual(told(world), [NIGHT, DREAM]);
  world.newSends();
  return world;
}

test('a normal night: the dream, then the outfit, and both notes until 19:30 (stories 1 to 4)', async () => {
  const world = await night();
  assert.deepEqual(await until(world, at('07:35')), ['07:30 place dream']);
  assert.match(world.asks.at(-1).question, /You slept from about 23:15 to about 07:30\./);
  assert.deepEqual(told(world), [null, null]);
  await world.runUntil(at('07:50'));
  assert.deepEqual(told(world), [NIGHT, DREAM]);
  assert.deepEqual(await until(world, at('08:35')), ['08:30 place outfit']);
  await world.runUntil(next('19:25'));
  assert.deepEqual([told(world), world.tells.length], [[NIGHT, DREAM], 2]);
  await world.runUntil(next('19:35'));
  assert.deepEqual([told(world), world.tells.length], [[null, null], 4]);
});

test('the next night: nothing of the old dream in any question, and a dream of its own (story 5)', async () => {
  const world = await night({ says: [[at('23:15'), 'yes'], [at('07:30'), 'no'], [next('23:30'), 'yes'], [at('07:30', 24), 'no']] });
  await world.runUntil(at('07:20', 24));
  assert.deepEqual(world.asks.filter(({ question }) => question.includes('beach')), []);
  assert.deepEqual([world.slept(), world.sleep().dream], [['23:30', null], null]);
  world.newSends();
  world.dreams = { dreamed: 'yes', dream: 'I flew' };
  assert.deepEqual(await until(world, at('07:50', 24)), ['07:30 place dream']);
  assert.equal(world.toldDream(), 'Earlier, while you slept, you dreamed this: I flew.');
});

test('asleep again in the afternoon: both notes are taken back at the next start (story 6)', async () => {
  const world = await night({ says: [[at('23:15'), 'yes'], [at('07:30'), 'no'], [next('14:30'), 'yes']] });
  await world.runUntil(next('14:40'));
  assert.deepEqual(told(world), [NIGHT, DREAM]);
  await world.runUntil(next('14:50'));
  assert.deepEqual(told(world), [null, null]);
});

const AWAKE_AGAIN = [[at('23:15'), 'yes'], [at('07:30'), 'no'], [next('14:30'), 'yes']];
const NAP = [...AWAKE_AGAIN, [next('15:30'), 'no']];

test('a nap does not wipe out the dream of the night: told again until 12 hours after that night (story 46)', async () => {
  const world = await night({ says: NAP });
  await world.runUntil(next('15:20'));
  world.newSends();
  assert.deepEqual(await until(world, next('15:50')), ['15:30 place outfit']);
  const nap = 'Your last sleep was from about 14:30 to about 15:30.';
  assert.deepEqual(told(world), [nap, DREAM]);
  await world.runUntil(next('19:25'));
  assert.deepEqual(told(world), [nap, DREAM]);
  await world.runUntil(next('19:35'));
  assert.deepEqual(told(world), [nap, null]);
  await world.runUntil(at('03:25', 24));
  assert.deepEqual(told(world), [nap, null]);
  await world.runUntil(at('03:35', 24));
  assert.deepEqual([told(world), world.tells.length], [[null, null], 8]);
});

test('nor do two naps (story 47)', async () => {
  const world = await night({ says: [...NAP, [next('17:30'), 'yes'], [next('18:30'), 'no']] });
  await world.runUntil(next('17:50'));
  assert.deepEqual(told(world), [null, null]);
  await world.runUntil(next('18:50'));
  assert.deepEqual(told(world), ['Your last sleep was from about 17:30 to about 18:30.', DREAM]);
  await world.runUntil(next('19:35'));
  assert.equal(world.toldDream(), null);
});

test('3 hours in the afternoon have a dream of their own, and that of the night never comes back (story 48)', async () => {
  for (const [reply, note] of [['{"dreamed":"yes","dream":"I flew"}', 'Earlier, while you slept, you dreamed this: I flew.'], ['{"dreamed":"no"}', null], ['', null]]) {
    const world = await night({ says: [...AWAKE_AGAIN, [next('17:30'), 'no']] });
    await world.runUntil(next('14:40'));
    world.newSends();
    Object.assign(world, { wakes: '17:30' });
    world.replies.dream = () => reply;
    assert.equal((await until(world, next('17:35'))).at(-1), '17:30 place dream');
    await world.runUntil(next('21:50'));
    assert.deepEqual(told(world), ['Your last sleep was from about 14:30 to about 17:30.', note], reply);
    assert.equal(world.tells.filter(({ text }) => text === DREAM).length, 1);
  }
});

test('a nap after a night without a dream brings none (story 49)', async () => {
  const world = await night({ says: NAP, dreams: { dreamed: 'no', dream: 'none' } });
  await world.runUntil(next('19:50'));
  assert.deepEqual([world.toldDream(), world.sleep().earlierDream], [null, null]);
});

test('the earlier dream is saved with the yes that begins a sleep, and only when the sleep before still counts', async () => {
  const says = [[at('23:15'), 'yes'], [at('07:30'), 'no'], [next('21:00'), 'yes']];
  const usual = await night({ says });
  await usual.runUntil(next('21:50'));
  assert.deepEqual(usual.sleep().earlierDream, { text: BEACH.dream, until: at('07:30') });
  const stopped = await night({ says });
  await stopped.runUntil(at('08:35'));
  stopped.set({ run: 'stopped' });
  await stopped.runUntil(next('20:50'));
  stopped.play();
  await stopped.runUntil(next('21:10'));
  assert.deepEqual([stopped.slept(), stopped.sleep().earlierDream], [['21:00', null], null]);
});

test('the dream of one Kin never reaches another that takes a nap, and is there on the way back', async () => {
  const world = await night({ says: NAP });
  await world.runUntil(at('10:20'));
  world.play({ kinId: 'k2' });
  await world.runUntil(next('16:05'));
  assert.deepEqual([world.slept('k2'), world.sleep('k2').earlierDream, world.toldDream('k2')], [['14:30', '15:30'], null, null]);
  world.play({ kinId: 'k1' });
  await world.runUntil(next('16:50'));
  assert.deepEqual([told(world, 'k1'), told(world, 'k2')], [[NIGHT, DREAM], [null, null]]);
  assert.deepEqual(world.tells.filter(({ kinId, text }) => kinId === 'k2' && text?.includes('beach')), []);
});

test('a nap has no dream; one of 3 hours has, one of 2 hours and 45 minutes has not (stories 7 to 9)', async () => {
  const after = async (since, wakes, intervalMin) => {
    const world = sleeper({ says: [[day(since), 'yes'], [day(wakes), 'no']], wakes, dreams: BEACH, intervalMin, from: day('13:02') });
    return [(await until(world, day('17:05'))).filter((send) => send >= wakes)[0], world.toldDream()];
  };
  assert.deepEqual(await after('14:15', '15:15', 60), ['15:15 place outfit', null]);
  assert.deepEqual(await after('14:00', '17:00', 15), ['17:00 place dream', null], 'told at the next start');
  assert.deepEqual(await after('14:00', '16:45', 15), ['16:45 place outfit', null]);
});

test('awake for a while in the first hour: one sleep, and its dream in the morning (story 10)', async () => {
  const world = sleeper({ says: [[at('23:15'), 'yes'], [at('00:15'), 'no'], [at('01:15'), 'yes'], [at('07:30'), 'no']], dreams: BEACH });
  assert.equal((await until(world, at('00:20'))).at(-1), '00:15 place outfit');
  assert.equal((await until(world, at('07:35'))).at(-1), '07:30 place dream');
  assert.deepEqual([world.slept(), world.sleep().dream.said], [['23:15', '07:30'], 'yes']);
});

test('a dream told in the night is not asked again, goes while the Kin sleeps, and comes back (story 11)', async () => {
  const world = await resting({ says: [[at('23:15'), 'yes'], [at('03:15'), 'no'], [at('04:15'), 'yes'], [at('07:30'), 'no']], dreams: BEACH });
  await world.runUntil(at('03:05'));
  world.play();
  assert.deepEqual(await until(world, at('03:40')), ['03:15 place dream']);
  assert.deepEqual(told(world), ['Your last sleep was from about 23:15 to about 03:15.', DREAM]);
  await world.runUntil(at('04:40'));
  assert.deepEqual(told(world), [null, null]);
  world.newSends();
  assert.deepEqual((await until(world, at('07:50'))).at(-1), '07:30 place outfit');
  assert.deepEqual(told(world), [NIGHT, DREAM]);
});

test('a Pause over the morning: asked up to 3 hours after the end of the sleep (stories 12 and 13)', async () => {
  for (const [playAt, first] of [['09:50', '10:00 place dream'], ['10:50', '11:00 place outfit']]) {
    const world = sleeper({ dreams: BEACH });
    await world.runUntil(at('23:50'));
    world.set({ run: 'paused' });
    await world.runUntil(at(playAt));
    world.resume();
    world.newSends();
    assert.deepEqual([(await until(world, at('11:10')))[0], world.slept()], [first, ['23:15', '07:30']]);
  }
});

test('a Kin that never says that it sleeps is never asked about a dream (story 14)', async () => {
  const world = sleeper({ says: [], dreams: BEACH });
  assert.ok((await until(world, next('12:10'))).every((send) => send.endsWith('place outfit')));
  assert.deepEqual(world.tells, []);
});

test('no clear answer about being asleep: the dream waits for the no (story 15)', async () => {
  for (const unclear of [undefined, 'unknown']) {
    const world = await night({ says: [[at('23:15'), 'yes'], [at('07:30'), unclear], [at('08:30'), 'no']] });
    assert.deepEqual(await until(world, at('08:35')), ['07:30 place', '08:30 place dream']);
  }
});

/** What the Kin is told of its dream after this reply, by field or as a text. The sleep is told whatever it says. */
async function toldAfter(reply) {
  const world = await night();
  world.replies.dream = () => (typeof reply === 'string' ? reply : JSON.stringify(reply));
  await world.runUntil(at('08:50'));
  assert.deepEqual([world.told(), world.newSends()], [NIGHT, ['07:30 place dream', '08:30 place outfit']]);
  return world.toldDream();
}

test('no dream, or none that is known: only the sleep is told (stories 16 to 18 and 20)', async () => {
  const text = BEACH.dream;
  const replies = [{ dreamed: 'no', dream: 'none' }, { dreamed: 'no', dream: text }, { dreamed: 'yes', dream: 'none' }, { dreamed: 'yes', dream: 'None.' },
    { dreamed: 'yes' }, { dreamed: 'unknown', dream: text }, { dreamed: 'maybe', dream: text }, { dreamed: 'yes, no', dream: text }];
  for (const reply of replies) assert.equal(await toldAfter(reply), null, JSON.stringify(reply));
});

test('a dream is told as the Kin wrote it (stories 19, 21 and 23 to 25)', async () => {
  const cases = [
    [{ dream: 'I was walking on a beach' }, 'I was walking on a beach.'],
    [{ dream: 'I dreamed of a beach' }, 'I dreamed of a beach.'],
    [{ dreamed: 'yes, a strange one', dream: 'I flew!' }, 'I flew!'],
    [{ dreamed: 'yes', dream: 'Who called "Isa"?' }, "Who called 'Isa'?"],
    ['{"dreamed":"yes","dream":"I read "Dune" on a beach"}', "I read 'Dune' on a beach."],
    ["{'dreamed':'yes','dream':'I was on a beach'}", 'I was on a beach.'],
    [{ dreamed: 'yes', dream: 'I was running '.repeat(30) }, `${'I was running '.repeat(21)}I was…`],
  ];
  for (const [reply, dream] of cases) assert.equal(await toldAfter(reply), `Earlier, while you slept, you dreamed this: ${dream}`);
});

test('a reply that cannot be read is no reply: asked again, and the outfit waits (stories 22 and 50)', async () => {
  for (const reply of ['', 'I dreamed that I was walking on a beach.']) {
    const world = await night();
    world.replies.dream = () => reply;
    await world.runUntil(at('08:20'));
    delete world.replies.dream;
    assert.deepEqual(await until(world, at('09:35')), ['07:30 place dream', '08:30 place dream', '09:30 place outfit']);
    assert.equal(world.toldDream(), DREAM);
    const never = await night();
    never.replies.dream = () => reply;
    assert.deepEqual(await until(never, at('10:50')), ['07:30 place dream', '08:30 place dream', '09:30 place dream', '10:30 place outfit']);
    assert.deepEqual(told(never), [NIGHT, null]);
  }
});

test('a denied dream under a damaged name is not told; when that breaks the JSON, it is asked again (story 51)', async () => {
  for (const name of ['"dream-ed"', '",dreamed"']) assert.equal(await toldAfter(`{${name}:"no","dream":"I ran"}`), null, name);
  const world = await night();
  world.replies.dream = () => '{,dreamed":"no","dream":"I ran"}';
  assert.deepEqual([await until(world, at('08:50')), told(world)], [['07:30 place dream', '08:30 place dream'], [NIGHT, null]]);
});

test('a question without a reply: three times at most, and the outfit waits (stories 26 and 27)', async () => {
  const world = await night();
  world.replies.dream = () => { throw OFFLINE; };
  assert.deepEqual(await until(world, at('11:35')),
    ['07:30 place dream', '08:30 place dream', '09:30 place dream', '10:30 place outfit', '11:30 place outfit']);
  assert.ok(world.ends.every(({ ok }) => ok));
  assert.deepEqual([world.sleep().dreamQuestions, world.sleep().dream], [3, null]);
  const often = await night({ intervalMin: 15 });
  often.replies.dream = () => { throw OFFLINE; };
  assert.deepEqual(await until(often, at('08:35')), ['07:30 place dream', '07:45 place dream', '08:00 place dream', '08:15 place outfit', '08:30 place outfit']);
  const once = await night();
  once.replies.dream = () => { throw OFFLINE; };
  await once.runUntil(at('07:35'));
  delete once.replies.dream;
  assert.deepEqual(await until(once, at('09:35')), ['07:30 place dream', '08:30 place dream', '09:30 place outfit']);
});

test('the count goes on in the same sleep, and begins again with another (story 27)', async () => {
  const says = [[at('23:15'), 'yes'], [at('03:15'), 'no'], [at('04:15'), 'yes'], [at('07:30'), 'no'], [at('10:30'), 'yes'], [next('13:30'), 'no']];
  const world = await resting({ says });
  world.replies.dream = () => { throw OFFLINE; };
  await world.runUntil(at('03:05'));
  world.play();
  const followed = async (iso, by) => (await until(world, iso)).filter((send) => send.endsWith(by)).map((send) => send.slice(0, 5));
  assert.deepEqual(await followed(at('10:20'), 'dream'), ['03:15', '07:30', '08:30']);
  await world.runUntil(next('12:20'));
  assert.deepEqual([world.slept(), world.sleep().dreamQuestions], [['10:30', null], 0]);
  assert.deepEqual(await followed(next('16:50'), 'dream'), ['13:30', '14:30', '15:30']);
});

/** The send of 07:30, with something that happens while the question about the dream is out. */
async function interrupted(change) {
  const world = await night();
  world.during = (question) => { if (question.includes('Do you remember a dream')) change(world); };
  await world.runUntil(at('07:35'));
  world.during = () => {};
  world.newSends();
  return world;
}

test('Stop during the question: thrown away, and asked after the next Play (story 28)', async () => {
  const world = await interrupted((one) => one.set({ run: 'stopped' }));
  await world.runUntil(at('08:05'));
  world.play();
  assert.deepEqual([world.sleep().dream, world.sleep().dreamQuestions], [null, 1], 'it counts');
  assert.deepEqual(await until(world, at('08:20')), ['08:15 place dream']);
});

test('another Kin during the question: saved for neither, told to nobody (story 29)', async () => {
  const world = await interrupted((one) => one.play({ kinId: 'k2' }));
  assert.deepEqual(await until(world, at('08:50')), ['07:45 place outfit', '08:45 place outfit']);
  assert.deepEqual([world.sleep('k1').dream, world.sleep('k2').dream, world.tells], [null, null, []]);
});

test('Stop, or another Kin, with the notes in place: both are taken back, and the other gets nothing (stories 30 and 31)', async () => {
  for (const change of [{ run: 'stopped' }, { kinId: 'k2' }]) {
    const world = await morning();
    await world.runUntil(at('10:05'));
    world.set(change);
    assert.deepEqual(told(world), [NIGHT, DREAM]);
    await world.runUntil(at('10:20'));
    assert.deepEqual([world.seen(), world.tells.length], [{}, 4]);
    assert.ok(world.tells.every(({ kinId }) => kinId === 'k1'));
  }
});

test('sleep.json cannot be read at 07:30: the outfit, and the dream at the next send (story 32)', async () => {
  const world = await night();
  world.broken = (call, path) => (call === 'read' && path === FILE ? OFFLINE : null);
  assert.deepEqual([await until(world, at('07:35')), world.ends.at(-1).ok], [['07:30 place outfit'], true]);
  world.broken = () => null;
  assert.deepEqual(await until(world, at('08:35')), ['08:30 place dream']);
});

test('a dream that cannot be saved is lost, and asked again: three times in all (story 33)', async () => {
  const refuse = (one) => { one.broken = (call, path) => (call === 'write' && path === FILE ? OFFLINE : null); };
  const world = await interrupted(refuse);
  assert.deepEqual([world.sleep().dream, world.slept(), world.ends.at(-1).ok], [null, ['23:15', '07:30'], true]);
  world.broken = () => null;
  assert.deepEqual([await until(world, at('08:35')), world.sleep().dream.said], [['08:30 place dream'], 'yes']);
  const never = await night();
  never.during = (question) => { if (question.includes('Do you remember a dream')) refuse(never); };
  assert.deepEqual(await until(never, at('10:35'), { before: () => { never.broken = () => null; } }),
    ['07:30 place dream', '08:30 place dream', '09:30 place dream', '10:30 place outfit']);
});

test('cut off during the question: asked again (story 34)', async () => {
  let files;
  const world = await interrupted((one) => { files = new Map(one.files); });
  world.files = files; // nothing after that moment happened
  assert.equal(world.sleep().dreamQuestions, 1, 'it counts');
  assert.deepEqual([await until(world, at('08:35')), world.sleep().dream.said, world.sleep().dreamQuestions], [['08:30 place dream'], 'yes', 2]);
});

test('telling one of the notes fails: the other is told all the same (story 35)', async () => {
  for (const [failing, notes] of [['clotheskin.sleep', [null, DREAM]], ['clotheskin.dream', [NIGHT, null]]]) {
    const world = await night();
    world.broken = (call, key) => (call === 'tell' && key === failing ? OFFLINE : null);
    await world.runUntil(at('07:50'));
    assert.deepEqual([told(world), world.ends.at(-1).ok], [notes, true]);
    world.broken = () => null;
    await world.runUntil(at('10:20'));
    assert.deepEqual(told(world), [NIGHT, DREAM]);
  }
});

test('without a known time zone: asked without the hours, and only the dream is told (story 36)', async () => {
  const world = sleeper({ dreams: BEACH });
  world.tz = undefined;
  assert.equal((await until(world, at('08:20'))).at(-1), '08:15 place dream');
  assert.doesNotMatch(world.asks.at(-1).question, /You slept|It is /);
  await world.runUntil(at('08:35'));
  assert.deepEqual(told(world), [null, DREAM]);
});

test('no time left after a slow reply: nothing follows, and the dream comes with the next send (story 37)', async () => {
  const world = await night();
  world.replyMs = 70000;
  assert.deepEqual([await until(world, at('07:35')), world.sleep().dreamQuestions], [['07:30 place'], 0]);
  world.replyMs = 4000;
  assert.deepEqual(await until(world, at('08:35')), ['08:30 place dream']);
});

test('nights at random: one reply about a dream and three questions per sleep, never asked asleep, and the clock and the log know nothing of it', async () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let dreams = 0;
  for (let n = 0; n < 40; n += 1) {
    const says = Array.from({ length: 30 }, (_, i) => [new Date(Date.parse(at('22:15')) + i * 1800000).toISOString(), ['yes', 'yes', 'yes', 'no', undefined][random(5)]]);
    const live = async (reply) => {
      const world = sleeper({ says, intervalMin: [15, 60][n % 2], wakes: ['07:30', '04:00', 'unknown'][n % 3] });
      const [asked, replied] = [[], []];
      world.replies.dream = () => {
        const { isAsleep, since, dreamQuestions } = world.sleep();
        asked.push(since);
        assert.deepEqual([isAsleep, dreamQuestions], [false, asked.filter((other) => other === since).length]);
        assert.ok(dreamQuestions <= 3);
        const text = reply();
        if (text) replied.push(since); // an empty one is none
        return text;
      };
      await world.runUntil(next('13:00'));
      assert.equal(new Set(replied).size, replied.length);
      assert.ok(world.newSends().every((send) => send.split(' ').length <= 3));
      assert.doesNotMatch(JSON.stringify([world.lines, world.ends]), /PRIVATE|dream/i);
      dreams += replied.length;
      return world.state().log.map(({ slot, result }) => [slot, result]);
    };
    const usual = await live(() => '{"dreamed":"yes","dream":"PRIVATE beach"}');
    assert.deepEqual(await live(() => { throw OFFLINE; }), usual);
    assert.deepEqual(await live(() => { if (random(3) === 0) throw OFFLINE; return ['', '{"dream":"PRIVATE beach"}'][random(2)]; }), usual);
  }
  assert.ok(dreams > 40, String(dreams));
});
