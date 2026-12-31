// The stories of v2/docs/guides/cenarios-sono.md through whole starts of the app, by their numbers. What happens in the panel (49
// to 53) is not here, nor the failures of sleep.json (39 to 43), which are in sleep.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE } from '../helpers/fake-kindroid.js';
import { at, resting, sleeper, until } from '../helpers/sleeper.js';

const NIGHT = 'Your last sleep was from about 23:15 to about 07:30.';

const KITCHEN = '{"place":"kitchen","action":"cooking","asleep":"no"}';
/** Awake at 22:15, where it says `place` and wears `outfit`, and then one hour for each of `replies` about the place. */
async function living(replies, { place = KITCHEN, outfit = undefined } = {}) {
  const world = sleeper();
  world.replies = { place: () => place, ...(outfit && { outfit: () => outfit }) };
  world.place = () => JSON.parse(world.files.get('place.json')).places.k1;
  await world.runUntil(at('22:20'));
  for (const [i, reply] of replies.entries()) {
    world.replies.place = () => reply;
    await world.runUntil(at(`${23 + i}:20`));
  }
  return world;
}

test('a normal night: who follows a send, the rest, the end and the note (stories 1 to 7)', async () => {
  const world = sleeper();
  assert.deepEqual(await until(world, at('23:20')), ['22:15 place outfit', '23:15 place hour']);
  assert.deepEqual([world.known(), world.restUntil()], [null, null], 'one yes gives no rest');
  assert.deepEqual(await until(world, at('00:20')), ['00:15 place outfit']);
  assert.equal(world.known(), 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
  assert.equal(world.restUntil(), '07:30');
  assert.deepEqual(await until(world, at('07:25')), []);
  assert.deepEqual(await until(world, at('07:35')), ['07:30 place dream']);
  assert.deepEqual([world.slept(), world.restUntil(), world.missed(), world.told()], [['23:15', '07:30'], null, [], null]);
  await world.runUntil(at('07:50'));
  assert.equal(world.told(), NIGHT);
  assert.deepEqual(await until(world, at('08:35')), ['08:30 place outfit']);
  assert.equal(world.known(), null);
  await world.runUntil(at('19:25', 23));
  assert.deepEqual([world.told(), world.tells.length], [NIGHT, 1]);
  await world.runUntil(at('19:35', 23));
  assert.deepEqual([world.told(), world.tells.length], [null, 2]);
});

test('every 15 minutes it rests from 23:30 on (story 8)', async () => {
  const world = sleeper({ intervalMin: 15 });
  assert.deepEqual((await until(world, at('07:20'))).slice(-2), ['23:15 place hour', '23:30 place outfit']);
  assert.equal(world.restUntil(), '07:30');
});

test('an hour between two quarters: the rest is longer, the sleep is not (story 9)', async () => {
  const world = await resting({ wakes: '07:20' });
  assert.equal(world.restUntil(), '07:30');
  await world.runUntil(at('07:35'));
  assert.deepEqual(world.slept(), ['23:15', '07:20']);
});

test('awake in the night, and asleep again soon: the same sleep, and the note is taken back (stories 10 and 11)', async () => {
  const world = sleeper({ says: [[at('23:15'), 'yes'], [at('00:15'), 'no'], [at('01:15'), 'yes'], [at('07:30'), 'no']] });
  await world.runUntil(at('00:20'));
  assert.deepEqual([world.newSends().at(-1), world.slept(), world.restUntil()], ['00:15 place outfit', ['23:15', '00:15'], null]);
  await world.runUntil(at('00:35'));
  assert.equal(world.told(), 'Your last sleep was from about 23:15 to about 00:15.');
  assert.deepEqual(await until(world, at('01:20')), ['01:15 place outfit']);
  assert.deepEqual([world.slept(), world.restUntil()], [['23:15', null], null]);
  await world.runUntil(at('01:35'));
  assert.equal(world.told(), null);
  assert.deepEqual(await until(world, at('07:20')), ['02:15 place']);
  assert.equal(world.restUntil(), '07:30');
});

// Of cenarios-roupa-lugar.md
test('up in a raincoat, and asleep again within 90 minutes: the outfit is asked once more, and the raincoat goes (story 84)', async () => {
  const world = sleeper({
    intervalMin: 30, from: at('21:47'), says: [[at('23:30'), 'yes'], [at('06:00'), 'no'], [at('07:00'), 'yes'], [at('10:00'), 'no']], wakes: '06:00',
  });
  const wears = (upper) => { world.replies.outfit = () => JSON.stringify({ same_outfit: 'no', upper, lower: 'none', shoes: 'none', accessories: 'none' }); };
  const worn = () => JSON.parse(world.files.get('outfit.json')).outfits.k1.upper;
  wears('nightgown');
  assert.deepEqual((await until(world, at('05:50'))).slice(-2), ['23:30 place hour', '00:00 place outfit']);
  wears('raincoat');
  world.wakes = '10:00';
  assert.deepEqual(await until(world, at('06:35')), ['06:00 place dream', '06:30 place outfit']);
  assert.equal(worn(), 'raincoat');
  wears('nightgown');
  assert.deepEqual(await until(world, at('09:50')), ['07:00 place hour', '07:30 place outfit']);
  assert.deepEqual([worn(), world.slept(), world.restUntil()], ['nightgown', ['23:30', null], '10:00']);
});

test('a night in pieces: one question about the outfit after each time that the Kin falls asleep (story 86)', async () => {
  const says = [['23:15', 'yes'], ['01:15', 'no'], ['02:15', 'yes'], ['03:15', 'no'], ['04:15', 'yes']].map(([time, said]) => [at(time), said]);
  const world = await resting({ says });
  world.jumpTo(at('01:02'));
  world.play({ intervalMin: 60 }); // without it the app rests until 07:30
  const sends = await until(world, at('07:20'));
  assert.deepEqual(sends, ['01:15 place outfit', '02:15 place outfit', '03:15 place dream', '04:15 place outfit', '05:15 place']);
  assert.equal(world.restUntil(), '07:30');
});

test('asleep again two hours later: another sleep (story 12)', async () => {
  const world = sleeper({ says: [[at('23:15'), 'yes'], [at('00:15'), 'no'], [at('02:15'), 'yes']] });
  await world.runUntil(at('02:20'));
  assert.deepEqual([world.newSends().at(-1), world.slept(), world.known()], ['02:15 place hour', ['02:15', null], null]);
});

test('still asleep at the hour: it is asked again, and the next yes gives a new rest (story 13)', async () => {
  const world = await resting({ says: [[at('23:15'), 'yes'], [at('09:00'), 'no']] });
  world.wakes = '09:00';
  assert.deepEqual(await until(world, at('07:35')), ['07:30 place hour']);
  assert.deepEqual([await until(world, at('08:50')), world.restUntil()], [['08:30 place'], '09:00']);
  assert.deepEqual([await until(world, at('09:05')), world.slept()], [['09:00 place dream'], ['23:15', '09:00']]);
});

test('never a usable hour: three questions, the outfit once, then only the place, and no rest (stories 14 and 16)', async () => {
  for (const wakes of ['unknown', '7', 'in the morning', '07:00-07:30', '7 or 07:30', '25:00']) {
    const world = sleeper({ says: [[at('23:15'), 'yes']], wakes });
    assert.deepEqual((await until(world, at('05:20'))).slice(1), ['23:15 place hour', '00:15 place hour', '01:15 place hour', '02:15 place outfit', '03:15 place', '04:15 place', '05:15 place']);
    assert.deepEqual([world.sleep().wakeQuestions, world.known()], [3, 'Your saved sleep: asleep since 23:15.']);
  }
});

test('always an hour that is over at the next send (story 14)', async () => {
  const world = sleeper({ says: [[at('23:15'), 'yes']], wakes: () => new Date(world.now() - 3 * 3600000 + 20 * 60000).toISOString().slice(11, 16) });
  assert.deepEqual((await until(world, at('04:20'))).slice(1), ['23:15 place hour', '00:15 place hour', '01:15 place hour', '02:15 place outfit', '03:15 place', '04:15 place']);
});

test('a nap (story 15), and a single yes by mistake (story 20)', async () => {
  const day = (time) => at(time, 22);
  const nap = sleeper({ says: [[day('14:15'), 'yes'], [day('15:15'), 'no']], wakes: '15:00', from: day('13:02') });
  assert.deepEqual(await until(nap, day('15:20')), ['13:15 place outfit', '14:15 place hour', '15:15 place outfit']);
  assert.deepEqual(nap.slept(), ['14:15', '15:00']);
  const mistake = sleeper({ says: [[day('15:15'), 'yes'], [day('16:15'), 'no']], wakes: '23:00', from: day('14:02') });
  assert.deepEqual(await until(mistake, day('16:35')), ['14:15 place outfit', '15:15 place hour', '16:15 place outfit']);
  assert.deepEqual([mistake.slept(), mistake.told()], [['15:15', '16:15'], 'Your last sleep was from about 15:15 to about 16:15.']);
});

test('what counts as an hour, and what is too far (stories 17, 18, 66 and 70)', async () => {
  for (const [wakes, hour] of [...['7:30', '07:30', '07:30 AM', '7:30 a.m.', '07:30.', '07:30:00', '07h30', '[07:30]', '[07:30.]',
    'about 07:30', 'tomorrow 07:30', '07:30 (alarm)', 'Wednesday, 07:30', '07:30 (7:30 AM)', '[07:30].'].map((text) => [text, '07:30']), ['7 AM', '07:00'], ['11:14', '11:15'], ['11:15', null]]) {
    const world = await resting({ says: [[at('23:15'), 'yes']], wakes });
    assert.equal(world.restUntil(), hour, wakes);
  }
});

test('a nap until 15:20 that is written as 3:20: asked again, and the second hour counts (story 54)', async () => {
  const day = (time) => at(time, 22);
  const world = sleeper({ says: [[day('14:15'), 'yes'], [day('15:30'), 'no']], wakes: '3:20', intervalMin: 30, from: day('14:02') });
  assert.deepEqual([await until(world, day('14:20')), world.sleep().wakeAt], [['14:15 place hour'], null]);
  world.wakes = '15:20';
  assert.deepEqual([await until(world, day('14:50')), world.restUntil()], [['14:45 place hour'], null]);
  assert.deepEqual([await until(world, day('15:20')), world.restUntil()], [['15:15 place outfit'], '15:30']);
  assert.deepEqual([await until(world, day('15:35')), world.slept()], [['15:30 place outfit'], ['14:15', '15:20']]);
});

test('no clear answer in the night: not confirmed, nothing follows, and the next yes begins the rest (story 19)', async () => {
  for (const unclear of [undefined, 'unknown', 'maybe']) {
    const world = sleeper({ says: [[at('23:15'), 'yes'], [at('00:15'), unclear], [at('01:15'), 'yes']] });
    await world.runUntil(at('00:20'));
    assert.deepEqual([world.newSends().at(-1), world.sleep().status, world.sleep().isAsleep, world.restUntil()], ['00:15 place', 'unconfirmed', true, null]);
    assert.deepEqual([await until(world, at('01:20')), world.restUntil()], [['01:15 place outfit'], '07:30']);
  }
});

test('a Kin that never says that it sleeps: sends, questions and notes are those of before the module (story 21)', async () => {
  for (const said of ['no', undefined, 'unknown']) {
    const world = sleeper({ says: [[at('22:00'), said]] });
    assert.deepEqual((await until(world, at('12:10', 23))).filter((send) => !/^\d\d:15 place outfit$/.test(send)), []);
    assert.equal(world.asks.length, 28);
    assert.deepEqual([world.tells, world.restUntil()], [[], null]);
    assert.equal(world.files.has('sleep.json'), said === 'no', 'nothing known, nothing saved');
  }
});

test('yes beside another place and an action that is no sleep: the yes counts (story 22)', async () => {
  const world = sleeper();
  world.replies.place = () => '{"same_place":"no","place":"kitchen","action":"cooking","asleep":"yes"}';
  await world.runUntil(at('23:20'));
  assert.deepEqual([world.slept(), world.restUntil()], [['22:15', null], '07:30']);
});

test('a full stop after an option, and brackets that are left from the template (stories 55 and 56)', async () => {
  const world = sleeper();
  world.replies.place = () => '{"same_place":"unknown","place":"[my bedroom]","action":"sleeping","asleep":"[yes]"}';
  await world.runUntil(at('22:20'));
  const place = () => JSON.parse(world.files.get('place.json')).places.k1.place;
  assert.deepEqual([world.sleep().isAsleep, place()], [true, 'my bedroom']);
  world.replies.place = () => '{"same_place":"No.","place":"kitchen","action":"cooking","asleep":"No."}';
  await world.runUntil(at('23:20'));
  assert.deepEqual([world.sleep().isAsleep, place()], [false, 'kitchen']);
});

test('Play in the rest: a send at the next quarter hour, and it rests again at once (stories 23 and 24)', async () => {
  const world = await resting();
  await world.runUntil(at('03:05'));
  world.play();
  assert.deepEqual(await until(world, at('07:20')), ['03:15 place']);
  assert.equal(world.restUntil(), '07:30');
});

test('Pause and the slider keep the rest; Play after its end sends at the next quarter hour (stories 25 to 27)', async () => {
  const paused = async (playAt) => {
    const world = await resting();
    await world.runUntil(at('03:05'));
    world.set({ run: 'paused' });
    await world.runUntil(playAt);
    world.resume();
    return [await until(world, at('09:20')), world.slept(), world.missed()];
  };
  assert.deepEqual(await paused(at('03:20')), [['07:30 place dream', '08:30 place outfit'], ['23:15', '07:30'], []]);
  assert.deepEqual(await paused(at('09:05')), [['09:15 place dream'], ['23:15', '07:30'], []]);
  const slid = await resting();
  await slid.runUntil(at('03:05'));
  slid.slide(15);
  assert.deepEqual(await until(slid, at('07:50')), ['07:30 place dream', '07:45 place outfit']);
});

test('awake at 07:30 but only asked at 13:45: a nap an hour later is another sleep (story 57)', async () => {
  const day = (time) => at(time, 23);
  const world = await resting({ says: [[at('23:15'), 'yes'], [at('07:30'), 'no'], [day('14:45'), 'yes']], intervalMin: 30 });
  world.set({ run: 'paused' });
  await world.runUntil(day('13:40'));
  world.resume();
  world.newSends();
  assert.deepEqual([await until(world, day('13:50')), world.slept()], [['13:45 place outfit'], ['23:15', '07:30']]);
  assert.deepEqual([(await until(world, day('14:50'))).at(-1), world.slept()], ['14:45 place hour', ['14:45', null]]);
});

test('Stop and Play ends the rest, and the question holds the saved sleep (story 28)', async () => {
  const world = await resting();
  await world.runUntil(at('03:05'));
  world.set({ run: 'stopped' });
  await world.runUntil(at('03:20'));
  world.play();
  assert.deepEqual(await until(world, at('07:20')), ['03:30 place']);
  assert.equal(world.known(), 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
});

test('another Kin is asked without the sleep of the first, which is there on the way back (stories 29 and 30)', async () => {
  const world = await resting();
  await world.runUntil(at('03:05'));
  world.play({ kinId: 'k2' });
  const { k1 } = JSON.parse(world.files.get('sleep.json')).sleeps;
  assert.deepEqual([await until(world, at('03:20')), world.known(), world.slept('k2')], [['03:15 place hour'], null, ['03:15', null]]);
  assert.deepEqual(world.sleep('k1'), k1);
  await world.runUntil(at('04:05'));
  world.play({ kinId: 'k1' });
  assert.deepEqual([await until(world, at('04:20')), world.known()], [['04:15 place'], 'Your saved sleep: asleep since 23:15, waking up at 07:30.']);
});

test('the sleep of a Kin that is not chosen is never told, and what the first was told is taken back from it', async () => {
  const world = await resting();
  await world.runUntil(at('07:50'));
  assert.equal(world.told('k1'), NIGHT);
  world.play({ kinId: 'k2' });
  world.says = [];
  await world.runUntil(at('10:20'));
  assert.deepEqual(world.seen(), {});
  assert.deepEqual(world.tells.map(({ kinId, text }) => [kinId, text]), [['k1', NIGHT], ['k1', null]]);
});

test('Play two days later: the old sleep is not in the question and is not told (story 31)', async () => {
  const world = await resting({ says: [[at('23:15'), 'yes'], [at('10:00', 25), undefined]] });
  await world.runUntil(at('03:05'));
  world.set({ run: 'stopped' });
  world.jumpTo(at('10:05', 25));
  world.play();
  assert.deepEqual(await until(world, at('10:50', 25)), ['10:15 place outfit']);
  assert.deepEqual([world.known(), world.tells], [null, []]);
});

test('Pause, Stop or another Kin while the send of 00:15 is out: thrown away, no rest, nothing saved, nothing asked (story 32)', async () => {
  for (const change of [{ run: 'stopped' }, { run: 'paused' }, { kinId: 'k2' }]) {
    const world = sleeper();
    await world.runUntil(at('23:20'));
    const saved = world.files.get('sleep.json');
    world.newSends();
    world.during = () => world.set(change);
    assert.deepEqual(await until(world, at('00:20')), ['00:15 place']);
    assert.deepEqual([world.files.get('sleep.json'), world.restUntil(), world.state().log[0].result], [saved, null, 'discarded']);
  }
});

test('Stop with the note in place: taken back at the next start (story 34)', async () => {
  const world = await resting();
  await world.runUntil(at('10:05'));
  world.set({ run: 'stopped' });
  assert.equal(world.told(), NIGHT);
  await world.runUntil(at('10:20'));
  assert.equal(world.told(), null);
});

test('the outfit of 00:15 that does not get through is not asked again in that sleep (story 36)', async () => {
  const world = sleeper();
  world.replies.outfit = () => { throw OFFLINE; };
  await world.runUntil(at('00:20'));
  assert.deepEqual([world.restUntil(), world.newSends().at(-1)], ['07:30', '00:15 place outfit']);
  await world.runUntil(at('03:05'));
  world.play();
  assert.deepEqual(await until(world, at('08:35')), ['03:15 place', '07:30 place dream', '08:30 place outfit'], 'awake it is asked as always');
});

test('the send that ends the rest fails: it is tried again as any other (story 37)', async () => {
  const world = await resting();
  world.replies.place = () => { throw OFFLINE; };
  await world.runUntil(at('08:20'));
  assert.deepEqual(world.newSends(), ['07:30 place place', '07:45 place place', '08:15 place place']);
  delete world.replies.place;
  await world.runUntil(at('09:20'));
  assert.deepEqual(world.slept(), ['23:15', '07:30']);
});

test('no start from 07:00 to 09:00: only what passed after 07:30 is missed (story 38)', async () => {
  const world = await resting();
  assert.deepEqual(await until(world, at('09:10'), { skip: (slot) => slot >= at('07:00') && slot < at('09:00') }), ['09:00 place dream']);
  assert.deepEqual([world.missed(), world.slept()], [[1], ['23:15', '07:30']]);
});

test('a damaged state.json in the rest: it sends at the next start, and rests again (story 44)', async () => {
  const world = await resting();
  await world.runUntil(at('03:05'));
  world.files.set('state.json', '{"v":1,');
  assert.deepEqual([await until(world, at('07:20')), world.restUntil()], [['03:15 place'], '07:30']);
});

test('a yes at the try of the safety lock: it lets go, and the usual rule holds for the rest (story 45)', async () => {
  const world = sleeper();
  await world.runUntil(at('23:20'));
  world.replies.place = () => { throw OFFLINE; };
  await world.runUntil(at('01:10'));
  assert.equal(world.state().failures, 3);
  delete world.replies.place;
  world.newSends();
  assert.deepEqual([await until(world, at('07:20')), world.state().failures, world.restUntil()], [['02:00 place outfit'], 0, '07:30']);
});

test('without a known time zone: no question about the hour, no rest, nothing in the question, nothing told (story 46)', async () => {
  const world = sleeper();
  world.tz = undefined;
  await world.runUntil(at('09:20'));
  assert.deepEqual(world.newSends().slice(1, 4), ['23:15 place outfit', '00:15 place', '01:15 place']);
  assert.deepEqual([world.known(), world.tells, world.state().tz], [null, [], null]);
  assert.equal(world.asks.some(({ question }) => /saved sleep/.test(question)), false);
});

test('the time zone is lost with the hour already saved: no rest until it is known again (story 58)', async () => {
  for (const isBack of [true, false]) {
    const world = sleeper();
    await world.runUntil(at('00:05'));
    world.newSends();
    world.tz = undefined;
    world.files.set('state.json', JSON.stringify({ ...world.state(), tz: null }));
    assert.deepEqual([await until(world, at('00:20')), world.restUntil()], [['00:15 place outfit'], null]);
    if (isBack) world.tz = 'America/Sao_Paulo';
    assert.deepEqual([await until(world, at('01:20')), world.restUntil()], [['01:15 place'], isBack ? '07:30' : null]);
  }
});

test('a night in which the clocks change: up at 07:30 of the wall clock (story 47)', async () => {
  // New York: 2027-03-14 02:00 becomes 03:00, and 2026-11-01 02:00 becomes 01:00
  for (const [play, asleep, awake] of [['2027-03-14T02:02:00.000Z', '2027-03-14T03:15:00.000Z', '2027-03-14T11:30:00.000Z'], ['2026-11-01T01:02:00.000Z', '2026-11-01T02:15:00.000Z', '2026-11-01T12:30:00.000Z']]) {
    const world = sleeper({ says: [[asleep, 'yes'], [awake, 'no']], from: play, tz: 'America/New_York' });
    await world.runUntil(awake);
    assert.equal(world.state().restUntil, awake);
    await world.runUntil(new Date(Date.parse(awake) + 20 * 60000).toISOString());
    assert.equal(world.sleep().until, awake);
    assert.match(world.told(), /^Your last sleep was from about 2\d:15 to about 07:30\.$/);
  }
});

test('the server is 3 days ahead for a while, and comes back: no long rest, and that sleep does not count (story 48)', async () => {
  const world = sleeper({ says: [[at('22:00'), 'yes']] });
  world.jumpTo(at('23:15', 25));
  await world.start();
  world.jumpTo(at('23:30', 25));
  world.play();
  world.jumpTo(at('23:45', 25));
  await world.start();
  assert.ok(world.state().restUntil > at('07:00', 26), 'it rests by that clock');
  world.jumpTo(at('22:50'));
  world.newSends();
  await world.runUntil(at('23:05'));
  assert.deepEqual([world.newSends(), world.known(), world.slept()], [['23:00 place hour'], null, ['23:00', null]]);
});

test('an explanation after yes or no does no harm (stories 63 and 64)', async () => {
  for (const [yes, no] of [['yes, sleeping', 'no, just resting'], ['yes (deeply)', 'No - awake']]) {
    const world = sleeper({ says: [[at('23:15'), yes], [at('07:30'), no]] });
    await world.runUntil(at('07:20'));
    assert.equal(world.restUntil(), '07:30', yes);
    await world.runUntil(at('07:50'));
    assert.deepEqual([world.slept(), world.told()], [['23:15', '07:30'], NIGHT], no);
  }
  const world = await living(['{"same_place":"no, I moved","place":"garden","action":"reading","asleep":"no"}']);
  assert.deepEqual([world.place().place, world.place().status], ['garden', 'confirmed']);
});

test('what is no clear answer leaves the sleep as it was, not confirmed (stories 65 and 75)', async () => {
  for (const unclear of ['yes, false', 'true, no', 'yes, no longer awake', 'yes, no, unknown', 'yes sleeping', 'no-one']) {
    const world = sleeper({ says: [[at('23:15'), 'yes'], [at('00:15'), unclear]] });
    await world.runUntil(at('00:20'));
    assert.deepEqual([world.sleep().status, world.sleep().isAsleep, world.restUntil()], ['unconfirmed', true, null], unclear);
  }
});

test('same for a part of the outfit is the saved part (story 67)', async () => {
  const world = await living([], { outfit: '{"upper":"shirt","lower":"jeans","shoes":"sneakers","accessories":"none"}' });
  world.replies.outfit = () => '{"same_outfit":"no","upper":"same","lower":"black skirt","shoes":"Same.","accessories":"none"}';
  await world.runUntil(at('23:20'));
  const { upper, lower, shoes, accessories } = JSON.parse(world.files.get('outfit.json')).outfits.k1;
  assert.deepEqual([upper, lower, shoes, accessories], ['shirt', 'black skirt', 'sneakers', 'none']);
  await world.runUntil(at('00:20'));
  assert.match(world.asks.at(-1).question, /Your saved outfit: shirt, black skirt, sneakers\./);
});

test('same for the place is the saved place, and without one it is not known (story 68)', async () => {
  const same = '{"same_place":"no","place":"same","action":"reading","asleep":"no"}';
  const world = await living([same]);
  const { place, since, checkedAt, status } = world.place();
  assert.deepEqual([place, status, since === checkedAt, since > at('23:15')], ['kitchen', 'confirmed', true, true]);
  const none = await living([], { place: same });
  assert.equal(none.place().place, null);
  none.newSends();
  await none.runUntil(at('23:20'));
  assert.doesNotMatch(none.asks.find(({ at: time }) => time > at('23:15')).question, /same_place|Your saved place/);
});

// Of cenarios-roupa-lugar.md
test('same with words that add nothing is what is saved, in the outfit and in the place (stories 87 to 97)', async () => {
  const wears = ([upper, lower, shoes, accessories = 'none'], same = 'no') => JSON.stringify({ same_outfit: same, upper, lower, shoes, accessories });
  const outfits = [
    [['white shirt', 'jeans', 'sneakers'], ['still the same', 'same jeans as before', 'none'], ['white shirt', 'jeans', 'none', 'none']],
    [['white shirt', 'jeans', 'sneakers'], ['same shirt, now wet', 'same outfit', 'same shoes'], ['same shirt, now wet', 'jeans', 'sneakers', 'none']],
    [['black jacket over white shirt', 'jeans', 'none', 'ring, watch'], ['same white shirt', 'jeans', 'none', 'same ring'], ['same white shirt', 'jeans', 'none', 'same ring']],
    [['red dress', 'one piece', 'sneakers'], ['same dress', 'same dress', 'none'], ['red dress', 'one piece', 'none', 'none']],
    [['red dress', 'one piece', 'sneakers'], ['none', 'same dress', 'none'], ['red dress', 'one piece', 'none', 'none']],
    [['red dress', 'one piece', 'sneakers'], ['unknown', 'same', 'none'], ['red dress', 'one piece', 'none', 'none']],
    [['white shirt', 'jeans', 'sneakers'], ['same shirt', 'jeans', 'sneakers'], ['white shirt', 'jeans', 'sneakers', 'none'], 'yes, still'],
  ];
  for (const [before, says, saved, same] of outfits) {
    const world = await living([], { outfit: wears(before) });
    world.replies.outfit = () => wears(says, same);
    await world.runUntil(at('23:20'));
    const { upper, lower, shoes, accessories, status } = JSON.parse(world.files.get('outfit.json')).outfits.k1;
    assert.deepEqual([upper, lower, shoes, accessories, status], [...saved, 'confirmed'], says.join());
  }
  const isIn = (place, action = 'reading') => JSON.stringify({ same_place: 'no', place, action, asleep: 'no' });
  for (const [before, says, saved] of [['kitchen', 'same room as before', 'kitchen'], ["bench outside Ana's house", 'same house', 'same house']]) {
    const world = await living([isIn(says, 'same as before')], { place: isIn(before) });
    const { place, action, since, checkedAt } = world.place();
    assert.deepEqual([place, action, since === checkedAt, since > at('23:15')], [saved, 'same as before', true, true]);
  }
  const first = await living([], { place: isIn('same as before', 'unknown'), outfit: wears(['same as before', 'same outfit', 'same as before']) });
  assert.deepEqual([first.files.get('place.json'), JSON.parse(first.files.get('outfit.json')).outfits], [undefined, {}], 'nothing is saved');
});

test('field names with a backslash or in other capitals, and a full stop after the brackets (stories 69 and 70)', async () => {
  for (const second of ['{"same\\_place":"no","Place":"[my bedroom].","action":"sleeping","ASLEEP":"yes"}', '{"Same\\\\_Place":"no","PLACE":"my bedroom","Action":"sleeping","Asleep":"yes"}']) {
    const world = await living([], { outfit: '{"upper":"shirt","lower":"jeans"}' });
    world.replies.place = () => second;
    world.replies.hour = () => '{"Wake\\_At":"[07:30]."}';
    world.replies.outfit = () => '{"same\\_outfit":"yes"}';
    await world.runUntil(at('00:20'));
    assert.deepEqual([world.place().place, world.restUntil()], ['my bedroom', '07:30'], second);
    const { status, since, checkedAt } = JSON.parse(world.files.get('outfit.json')).outfits.k1;
    assert.deepEqual([status, checkedAt > since], ['confirmed', true]);
  }
});

const CLOTHES = '{"upper":"shirt","lower":"jeans","shoes":"sneakers"}';
const outfitOf = (world) => JSON.parse(world.files.get('outfit.json')).outfits.k1;

test('a yes to the outfit whose explanation may take it back (stories 71 and 73)', async () => {
  const world = await living([], { outfit: CLOTHES });
  const first = outfitOf(world);
  world.replies.outfit = () => '{"same_outfit":"yes, but I took off my shoes","upper":"shirt","lower":"jeans","shoes":"none"}';
  await world.runUntil(at('23:20'));
  assert.deepEqual(outfitOf(world), { ...first, status: 'unconfirmed' });
  world.replies.outfit = () => '{"same_outfit":"yes, as before","upper":"Shirt.","lower":"same","accessories":"ring"}';
  await world.runUntil(at('00:20'));
  assert.match(world.asks.at(-1).question, /Your saved outfit: shirt, jeans, sneakers\.[^]*"same_outfit"/, 'it is asked again');
  const now = outfitOf(world);
  assert.deepEqual(now, { ...first, accessories: 'ring', checkedAt: now.checkedAt });
  assert.ok(now.checkedAt > at('00:15'));
});

test('a yes to the place, with an explanation and alone (stories 72 to 74)', async () => {
  const after = async (same, place) => {
    const world = await living([JSON.stringify({ same_place: same, place, action: 'reading', asleep: 'no' })]);
    const { place: saved, status, action, checkedAt } = world.place();
    return [saved, status, action, checkedAt > at('23:15')];
  };
  assert.deepEqual(await after('yes, just moved to the garden', 'garden'), ['kitchen', 'unconfirmed', 'reading', false]);
  for (const place of ['Kitchen', 'same', undefined, 'unknown']) assert.deepEqual(await after('yes, still here', place), ['kitchen', 'confirmed', 'reading', true], place);
  assert.deepEqual(await after('yes', 'garden'), ['kitchen', 'confirmed', 'reading', true]);
});

/** The answers of a normal night to the place and the hour, each written by `write` from its fields. The outfit is `outfit`. */
async function nightIn(write, { action = 'resting', outfit = null } = {}) {
  const world = sleeper();
  const asleep = () => (world.now() >= Date.parse(at('23:15')) && world.now() < Date.parse(at('07:30')) ? 'yes' : 'no');
  world.replies = { place: () => write({ place: "Isa's room", action, asleep: asleep() }), hour: () => write({ wake_at: '07:30' }), ...(outfit && { outfit: () => outfit }) };
  await world.runUntil(at('07:20'));
  assert.equal(world.restUntil(), '07:30');
  const { place, action: does } = JSON.parse(world.files.get('place.json')).places.k1;
  await world.runUntil(at('07:50'));
  assert.deepEqual([world.slept(), world.told(), place, does], [['23:15', '07:30'], NIGHT, "Isa's room", action]);
  return world;
}

test('a Kin that always writes the form wrong has a normal night (stories 76 to 80 and 84)', async () => {
  const row = (fields) => Object.entries(fields).map(([name, value]) => `"${name}":"${value}"`).join(',');
  const world = await nightIn((fields) => `{${row(fields)}}`, { action: 'reading "Dune" on the sofa', outfit: '{"upper":"white "NASA" shirt","lower":"jeans"}' });
  assert.equal(outfitOf(world).upper, 'white "NASA" shirt');
  const single = (fields) => `{${row(fields).replaceAll('"', "'")}}`;
  const bare = (fields) => `{${row(fields).replace(/"(\w+)":/g, '$1: ').replace('"yes"', 'true').replace('"no"', 'False')}}`;
  for (const write of [single, bare, (fields) => `${row(fields)}}`, (fields) => `{${row(fields)}`, row, (fields) => `{"answer":{${row(fields)}}}`]) await nightIn(write);
  await nightIn((fields) => `${JSON.stringify(Object.fromEntries(Object.keys(fields).map((name) => [name, name === 'asleep' ? '[yes|no|unknown]' : '[...]'])))}\n${single(fields)}`);
});

test('a reply that is cut off, is said twice or holds what does not fit: nothing is read (stories 81 to 83)', async () => {
  for (const reply of ['{"same_place":"no","place":"the gar', '{"same_place":"no","place":"garden"', '{"same_place":"no","place":"the "big" garden","place":"park","asleep":"no"}', "{'same_place':'no','place':'garden', oops, 'asleep':'no'}",
    '{"same_place":"no","asleep":"no","place":"garden"} {"same_place":"no","place":"park"']) {
    const world = await living([reply]);
    assert.deepEqual([world.place().place, world.place().status, world.sleep().isAsleep], ['kitchen', 'unconfirmed', false], reply);
  }
});
