// The stories of docs/guides/cenarios-roupa-lugar.md, by their numbers and with their times. A time after midnight counts on: 31:30 is
// 07:30. How one is lived is in stories.mjs. The stories 73 to 83 are about the panel: their place is panel-clothes.mjs.
import { KEPT, inQuestion, tidied } from './kept-model.mjs';
import { QUARTER, quarterOf } from './model.mjs';
import { TEXT_MAX } from './reading.mjs';
import { DREAMING, OUTFIT, PLACE, WAKING, topicOf } from './sleep-model.mjs';
import { KINS, failure } from './world.mjs';

const [A, B] = KINS.map(({ id }) => id);
const OFFLINE = failure({ offline: true });
const SLOW = 72000;

const IN_KITCHEN = { place: 'kitchen', action: 'cooking' };
const IN_SHIRT = { upper: 'white shirt', lower: 'jeans', shoes: 'sneakers', accessories: 'none' };
const IN_DRESS = { upper: 'red dress', lower: 'one piece', shoes: 'heels', accessories: 'necklace' };
const IN_NOTHING = { upper: 'none', lower: 'none', shoes: 'none', accessories: 'none' };
const UNKNOWN_CLOTHES = { upper: 'unknown', lower: 'unknown', shoes: 'unknown', accessories: 'unknown' };
const WITHOUT_SHOES = { ...IN_SHIRT, shoes: 'unknown' };
const SAME = { [PLACE]: { same_place: 'yes', ...IN_KITCHEN }, [OUTFIT]: { same_outfit: 'yes', ...IN_SHIRT } };
const FIRST = { [PLACE]: IN_KITCHEN, [OUTFIT]: IN_SHIRT };
/** What is saved after the first send, when nothing else is said. */
const [KITCHEN, SHIRT] = [{ ...IN_KITCHEN, status: 'confirmed', since: '09:15' }, { ...IN_SHIRT, status: 'confirmed', since: '09:15' }];

/**
 * A day as the guide begins it. `place` and `outfit`: what a Kin replies, by the time from which it does: the fields, a whole text, or
 * another end of the question. `hours`: when A wants to wake up. The rest is as the guide says: the first time both are told, and
 * after that they are the same.
 */
function dayOf(story, { place = {}, outfit = {}, hours = {}, ofB = {}, ...begin } = {}) {
  story.begin({ play: '09:02', every: 60, isWhole: true, ...begin });
  const { world } = story;
  const replies = { [A]: { [PLACE]: { '09:15': FIRST[PLACE], '10:15': SAME[PLACE], ...place }, [OUTFIT]: { '09:15': FIRST[OUTFIT], '10:15': SAME[OUTFIT], ...outfit } }, [B]: { [PLACE]: {}, [OUTFIT]: {}, ...ofB } };
  const inTime = (list) => Object.entries(list).sort(([one], [other]) => story.at(one) - story.at(other));
  const latest = (list, t) => inTime(list).findLast(([time]) => story.at(time) <= quarterOf(t))?.[1];
  const others = () => ({ [WAKING]: { wake_at: latest(hours, world.t) ?? '07:30' }, [DREAMING]: { dreamed: 'no', dream: 'none' } });
  const inThis = {}; // what the person does during a question, by its topic
  world.onAsk = (n, question) => {
    const topic = topicOf(question);
    const reply = others()[topic] ?? latest(replies[world.asks.at(-1).kinId]?.[topic] ?? {}, world.t) ?? FIRST[topic];
    if (typeof reply === 'string') return { text: reply };
    if (reply.fails || reply.ms || reply.kill) return { text: JSON.stringify(SAME[topic]), ...reply };
    return { text: JSON.stringify(topic === PLACE ? { asleep: 'no', ...reply } : reply) };
  };
  world.during = (question) => inThis[topicOf(question)]?.();
  const at = (time) => story.at(time);
  const startOf = (time) => (value) => new Date(value) >= at(time) && new Date(value) < at(time) + QUARTER;
  const recordOf = (topic, kin) => JSON.parse(world.files.get(KEPT[topic].path) ?? '{}')[KEPT[topic].key]?.[kin] ?? null;
  const day = {
    /** Every such call goes so from now on, or as always again. */
    calls(call, path, how, nth) { world.plan = (one, file, n) => (one === call && file === path && (!nth || n === nth) ? how : {}); },
    wellAgain() { world.plan = () => ({}); },
    during(topic, act) { inThis[topic] = () => { act(); delete inThis[topic]; }; },
    /** Compares the fields that `right` names: `since`, `checkedAt` and `actionAt` with the start of a time. Null: nothing is saved. */
    holds(topic, right, kin = A) {
      const record = recordOf(topic, kin);
      if (right === null) { story.same(`the ${topic} of ${kin}`, JSON.stringify(record), 'null'); return; }
      for (const [name, value] of Object.entries(right)) {
        const isTime = ['since', 'checkedAt', 'actionAt'].includes(name) && value !== null;
        story.same(`${name} of the ${topic} of ${kin}${isTime ? `, ${record?.[name]}, is of ${value}` : ''}`, isTime ? startOf(value)(record?.[name]) : record?.[name], isTime ? true : value);
      }
    },
    place: (right, kin) => day.holds('place', right, kin),
    outfit: (right, kin) => day.holds('outfit', right, kin),
    lastQuestion: (right, kin = A) => story.same('the last question', JSON.parse(world.files.get(KEPT.outfit.path) ?? '{}').lastQuestion?.[kin] ?? 'none', right),
    /** What the questions of this start say of the saved place and of the saved outfit: '' for nothing, and null when it was not asked. */
    asked(time, { place: ofPlace, outfit: ofOutfit }) {
      for (const [topic, name, right] of [[PLACE, 'place', ofPlace], [OUTFIT, 'outfit', ofOutfit]]) {
        if (right === undefined) continue;
        const ask = world.asks.findLast(({ question, startedAt }) => topicOf(question) === topic && startOf(time)(startedAt));
        const said = ask && (new RegExp(`Your saved ${name}: (.*?)\\.(?= Your saved |\\n)`).exec(tidied(ask.question))?.[1] ?? '');
        story.same(`the ${name} in the question of ${time}`, ask ? said : null, right);
        if (ask) story.same(`"same_${name}" in the question of ${time}`, ask.question.includes(`"same_${name}"`), right !== '');
      }
    },
    /** The topics of all questions of a start, in their order. */
    topics: (time, ...right) => story.same(`the questions of ${time}`, world.asks.filter(({ startedAt }) => startOf(time)(startedAt)).map(({ question }) => topicOf(question)).join(', '), right.join(', ')),
    question: (time, topic) => world.asks.find(({ question, startedAt }) => topicOf(question) === topic && startOf(time)(startedAt))?.question ?? '',
  };
  return day;
}
/** A day until its second send, in which the Kin gives this reply. */
async function second(story, replies) {
  const day = dayOf(story, Object.fromEntries(Object.entries(replies).map(([topic, reply]) => [topic, { '10:15': reply }])));
  await story.until('10:15');
  return day;
}
/** The same day once for each of these replies. */
async function each(story, topic, replies, compare) {
  for (const reply of replies) compare(await second(story, { [topic]: reply }), reply);
}
/** The first send alone, with this outfit. */
async function dressed(story, outfit) {
  const day = dayOf(story, { outfit: { '09:15': outfit } });
  await story.until('09:15');
  return day;
}
const SURE = (time) => ({ status: 'confirmed', since: time, checkedAt: time });
/** What stays of the first send, seen at 10:15. */
const [STAYS, AGAIN] = [{ status: 'unconfirmed', since: '09:15', checkedAt: '09:15' }, { status: 'confirmed', since: '09:15', checkedAt: '10:15' }];
const ORDINARY = {
  1: async (story) => {
    const day = dayOf(story);
    await story.until('09:15');
    day.place({ ...IN_KITCHEN, ...SURE('09:15'), actionAt: '09:15' });
    day.outfit({ ...IN_SHIRT, ...SURE('09:15') });
    day.asked('09:15', { place: '', outfit: '' });
    day.topics('09:15', PLACE, OUTFIT);
    day.lastQuestion('read');
  },
  2: async (story) => {
    const day = await second(story, { place: { same_place: 'yes', place: 'kitchen', action: 'reading' } });
    day.asked('10:15', { place: 'kitchen', outfit: 'white shirt, jeans, sneakers' });
    day.place({ place: 'kitchen', ...AGAIN, action: 'reading', actionAt: '10:15' });
    day.outfit({ ...IN_SHIRT, ...AGAIN });
  },
  3: async (story) => {
    const suit = { upper: 'grey blazer', lower: 'grey trousers', shoes: 'black shoes', accessories: 'watch' };
    const day = await second(story, { place: { same_place: 'no', place: 'office', action: 'working' }, outfit: { same_outfit: 'no', ...suit } });
    day.place({ place: 'office', action: 'working', ...SURE('10:15') });
    day.outfit({ ...suit, ...SURE('10:15') });
  },
  4: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'no', ...IN_DRESS } });
    day.outfit({ ...IN_DRESS, ...SURE('10:15') });
    await story.until('11:15');
    day.asked('11:15', { outfit: 'red dress, heels, necklace' });
  },
  5: async (story) => {
    const day = await second(story, { place: { same_place: 'no', place: 'bathroom', action: 'bathing' }, outfit: { same_outfit: 'no', ...IN_NOTHING } });
    day.outfit({ ...IN_NOTHING, ...SURE('10:15') });
    await story.until('11:15');
    day.asked('11:15', { place: 'bathroom', outfit: 'none' });
  },
  6: async (story) => {
    const robe = { ...IN_NOTHING, upper: 'bathrobe' };
    const day = dayOf(story, { outfit: { '10:15': { same_outfit: 'no', ...IN_NOTHING }, '11:15': { same_outfit: 'no', ...robe }, '12:15': { same_outfit: 'yes', ...robe } } });
    await story.until('12:15');
    day.outfit({ ...robe, since: '11:15' });
    day.asked('12:15', { outfit: 'bathrobe' });
  },
  7: async (story) => {
    const day = dayOf(story, { play: '19:02', place: { '20:15': { same_place: 'no', place: 'bar', action: 'dancing' } }, outfit: { '20:15': { same_outfit: 'no', upper: 'leather jacket', lower: 'same', shoes: 'same', accessories: 'none' } } });
    await story.until('20:15');
    day.outfit({ ...IN_SHIRT, upper: 'leather jacket', ...SURE('20:15') });
    day.place({ place: 'bar', since: '20:15' });
  },
  8: async (story) => {
    const day = dayOf(story, { tz: 'America/Sao_Paulo', place: { '10:15': { same_place: 'no', place: 'airport', action: 'waiting' }, '11:15': { same_place: 'no', place: 'hotel in Lisbon', action: 'unpacking' } } });
    await story.until('10:15');
    day.place({ place: 'airport', since: '10:15' });
    story.same('the hour before', day.question('10:15', PLACE).includes(', 07:1'), true);
    await story.until('11:15', { tz: 'Europe/Lisbon' });
    day.place({ place: 'hotel in Lisbon', since: '11:15' });
    for (const topic of [PLACE, OUTFIT]) story.same(`the hour in Lisbon, ${topic}`, day.question('11:15', topic).includes(', 11:1'), true);
  },
  9: async (story) => {
    const day = await second(story, { place: { same_place: 'yes', place: 'kitchen', action: 'talking with a friend' } });
    day.place({ place: 'kitchen', ...AGAIN, action: 'talking with a friend' });
    day.outfit({ ...IN_SHIRT, ...AGAIN });
  },
  10: async (story) => {
    const pyjamas = { ...IN_NOTHING, upper: 'pyjama top', lower: 'pyjama trousers' };
    const inBed = { place: 'bed', action: 'resting' };
    const day = dayOf(story, {
      place: { '10:15': { same_place: 'no', ...inBed }, '11:15': { same_place: 'yes', ...inBed } }, outfit: { '10:15': { same_outfit: 'no', ...pyjamas }, '11:15': { same_outfit: 'yes', ...pyjamas } },
    });
    for (const time of ['11:15', '12:15', '13:15', '14:15']) {
      await story.until(time);
      day.place({ ...inBed, status: 'confirmed', since: '10:15', checkedAt: time });
      day.outfit({ ...pyjamas, status: 'confirmed', since: '10:15', checkedAt: time });
    }
  },
  11: async (story) => {
    const asleep = { same_place: 'yes', ...IN_KITCHEN, asleep: 'yes' };
    const pyjamas = { ...IN_NOTHING, upper: 'pyjamas', lower: 'one piece' };
    const day = dayOf(story, { play: '22:02', place: { '23:15': asleep, '31:30': SAME[PLACE] }, outfit: { '24:15': { same_outfit: 'no', ...pyjamas }, '32:30': SAME[OUTFIT] } });
    await story.until('32:30');
    day.topics('23:15', PLACE, WAKING);
    day.topics('24:15', PLACE, OUTFIT);
    day.topics('31:30', PLACE, DREAMING);
    day.topics('32:30', PLACE, OUTFIT);
    day.asked('32:30', { outfit: 'pyjamas' });
    day.outfit({ ...pyjamas, status: 'confirmed', since: '24:15', checkedAt: '32:30' });
  },
  12: async (story) => {
    const day = dayOf(story);
    await story.until('10:00');
    story.press('10:05', 'stop');
    story.missesUntil('57:00');
    story.press('57:05', 'play');
    await story.until('57:15');
    day.asked('57:15', { place: 'kitchen', outfit: 'white shirt, jeans, sneakers' });
    day.outfit({ ...IN_SHIRT, status: 'confirmed', since: '09:15', checkedAt: '57:15' });
  },
};

const OF_THE_PLACE = {
  13: async (story) => {
    const day = await second(story, { place: { same_place: 'yes', place: 'garden', action: 'digging' } });
    day.place({ place: 'kitchen', ...AGAIN, action: 'digging' });
  },
  14: (story) => each(story, 'place', ['Kitchen.', 'unknown'].map((place) => ({ same_place: 'yes, still here', place, action: 'eating' })), (day) => day.place({ place: 'kitchen', ...AGAIN, action: 'eating' })),
  15: async (story) => {
    const day = await second(story, { place: { same_place: 'yes, just moved to the garden', place: 'garden', action: 'digging' } });
    day.place({ place: 'kitchen', ...STAYS, action: 'digging', actionAt: '10:15' });
  },
  16: async (story) => {
    const day = await second(story, { place: { same_place: 'no', place: 'garden', action: 'digging' } });
    day.place({ place: 'garden', action: 'digging', ...SURE('10:15') });
  },
  17: async (story) => {
    const nowhere = { place: 'unknown', action: 'walking' };
    const day = dayOf(story, { place: { '10:15': { same_place: 'no', ...nowhere }, '11:15': nowhere, '12:15': { place: 'garden', action: 'digging' } } });
    for (const time of ['10:15', '11:15']) {
      await story.until(time);
      day.place({ place: 'kitchen', status: 'changed', since: '09:15', checkedAt: '09:15', action: 'walking', actionAt: time });
    }
    await story.until('12:15');
    for (const time of ['11:15', '12:15']) day.asked(time, { place: '' });
    day.place({ place: 'garden', action: 'digging', ...SURE('12:15') });
  },
  18: (story) => each(story, 'place', ['KITCHEN.', '  kitchen '].map((place) => ({ place, action: 'eating' })), (day) => day.place({ place: 'kitchen', ...AGAIN, action: 'eating' })),
  19: async (story) => {
    const day = await second(story, { place: { place: 'garden', action: 'digging' } });
    day.place({ place: 'garden', ...SURE('10:15') });
  },
  20: async (story) => {
    const day = await second(story, { place: { action: 'digging' } });
    day.place({ place: 'kitchen', ...STAYS, action: 'digging' });
  },
  21: (story) => each(story, 'place', ['same place', 'same-place', 'samePlace'].map((name) => ({ [name]: 'no', place: 'garden', action: 'digging' })), (day) => day.place({ place: 'kitchen', ...STAYS, action: 'digging' })),
  22: (story) => each(story, 'place', ['unknown', 'maybe', '[yes|no|unknown]'].map((said) => ({ same_place: said, place: 'garden', action: 'digging' })), (day) => day.place({ place: 'kitchen', ...STAYS })),
  23: async (story) => {
    const day = await second(story, { place: { same_place: 'no', place: 'same', action: 'eating' } });
    day.place({ place: 'kitchen', ...SURE('10:15') });
  },
  24: async (story) => {
    const day = await second(story, { place: { same_place: 'yes', place: 'kitchen', action: 'unknown' } });
    day.place({ place: 'kitchen', ...AGAIN, action: null, actionAt: null });
  },
  25: async (story) => {
    const day = dayOf(story, { place: { '09:15': { place: 'unknown', action: 'cooking' }, '10:15': { place: 'unknown', action: 'reading' } } });
    await story.until('09:15');
    day.place({ place: null, since: null, checkedAt: null, status: 'unconfirmed', action: 'cooking', actionAt: '09:15' });
    await story.until('10:15');
    day.asked('10:15', { place: '' });
    day.place({ place: null, action: 'reading' });
  },
  26: async (story) => {
    const day = await second(story, { place: 'I am in the garden, digging.' });
    day.place({ place: 'kitchen', ...STAYS, action: null });
    day.topics('10:15', PLACE, OUTFIT);
    story.sends('09:15 10:15');
  },
};

const OF_THE_OUTFIT = {
  27: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'yes', ...IN_DRESS } });
    day.outfit({ ...IN_SHIRT, ...AGAIN });
  },
  28: async (story) => {
    const day = dayOf(story, { outfit: { '09:15': WITHOUT_SHOES, '10:15': { same_outfit: 'yes', ...IN_SHIRT, upper: 'blue shirt', shoes: 'boots' } } });
    await story.until('10:15');
    day.asked('10:15', { outfit: 'white shirt, jeans' });
    day.outfit({ ...IN_SHIRT, shoes: 'boots', ...AGAIN });
  },
  29: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'yes, as always', upper: 'White  Shirt', lower: 'JEANS', shoes: 'sneakers.', accessories: 'None' } });
    day.outfit({ ...IN_SHIRT, ...AGAIN });
  },
  30: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'yes, but I took off my shoes', ...IN_SHIRT, shoes: 'none' } });
    day.outfit({ ...IN_SHIRT, ...STAYS });
    day.lastQuestion('read');
  },
  31: async (story) => {
    const day = dayOf(story, { outfit: { '09:15': WITHOUT_SHOES, '10:15': { same_outfit: 'yes, still', ...IN_SHIRT, shoes: 'boots' } } });
    await story.until('10:15');
    day.outfit({ ...IN_SHIRT, shoes: 'boots', ...AGAIN });
  },
  32: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'no', upper: 'robe', lower: 'unknown', shoes: 'unknown' } });
    day.outfit({ upper: 'robe', lower: null, shoes: null, accessories: null, ...SURE('10:15') });
  },
  33: async (story) => {
    const day = dayOf(story, { outfit: { '10:15': { same_outfit: 'no', ...UNKNOWN_CLOTHES, shoes: 'boots' }, '11:15': IN_DRESS } });
    await story.until('10:15');
    day.outfit({ ...IN_SHIRT, status: 'changed', since: '09:15', checkedAt: '09:15' });
    await story.until('11:15');
    day.asked('11:15', { outfit: '' });
    day.outfit({ ...IN_DRESS, ...SURE('11:15') });
  },
  34: async (story) => {
    const day = await second(story, { outfit: { upper: 'White Shirt', lower: 'jeans.' } });
    day.outfit({ ...IN_SHIRT, ...AGAIN });
  },
  35: async (story) => {
    const day = await second(story, { outfit: { ...IN_SHIRT, shoes: 'boots' } });
    day.outfit({ ...IN_SHIRT, shoes: 'boots', ...SURE('10:15') });
  },
  36: async (story) => {
    const day = await second(story, { outfit: { accessories: 'watch' } });
    day.outfit({ ...IN_SHIRT, ...STAYS });
  },
  37: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'unknown', ...IN_DRESS } });
    day.outfit({ ...IN_SHIRT, ...STAYS });
  },
  38: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'no', upper: 'same', lower: 'skirt', shoes: 'Same.', accessories: 'none' } });
    day.outfit({ ...IN_SHIRT, lower: 'skirt', ...SURE('10:15') });
  },
  39: async (story) => {
    const day = await dressed(story, { upper: 'same', lower: 'same', shoes: 'same', accessories: 'same' });
    day.outfit(null);
    await story.until('10:15');
    day.asked('10:15', { outfit: '' });
  },
  40: async (story) => {
    const day = await second(story, { outfit: { same_outfit: 'no', upper: 'same', lower: 'same', shoes: 'same', accessories: 'same' } });
    day.outfit({ ...IN_SHIRT, ...SURE('10:15') });
  },
};

const ONE = { upper: 'red dress', lower: 'one piece' };
const ONE_PIECE = {
  async 41(story) {
    for (const lower of ['one piece', 'one-piece', 'One Piece', 'ONE PIECE.']) (await dressed(story, { ...IN_DRESS, lower })).outfit(ONE);
  },
  42: async (story) => { (await dressed(story, { ...IN_DRESS, lower: 'red dress' })).outfit(ONE); },
  43: async (story) => { (await dressed(story, { ...IN_DRESS, upper: 'one piece', lower: 'red dress' })).outfit(ONE); },
  44: async (story) => { (await dressed(story, { ...IN_DRESS, lower: 'tights' })).outfit({ upper: 'red dress', lower: 'tights' }); },
  45: async (story) => { (await dressed(story, IN_NOTHING)).outfit({ upper: 'none', lower: 'none' }); },
  async 46(story) {
    (await dressed(story, { ...IN_NOTHING, upper: 'one piece' })).outfit({ upper: null, lower: 'none' });
    (await dressed(story, { ...IN_NOTHING, lower: 'one piece' })).outfit({ upper: 'none', lower: null });
  },
  async 47(story) {
    for (const [upper, lower] of [['one piece', 'unknown'], ['unknown', 'one piece'], ['one piece', 'one piece']]) (await dressed(story, { ...IN_DRESS, upper, lower })).outfit(null);
  },
  48: async (story) => { (await dressed(story, { ...IN_NOTHING, upper: 'one-piece swimsuit' })).outfit({ upper: 'one-piece swimsuit', lower: 'none' }); },
  async 49(story) {
    const day = dayOf(story, { outfit: { '09:15': IN_DRESS, '10:15': { same_outfit: 'no', upper: 'blue dress', lower: 'same', shoes: 'same', accessories: 'none' } } });
    await story.until('10:15');
    day.outfit({ upper: 'blue dress', lower: 'one piece', shoes: 'heels', accessories: 'none', ...SURE('10:15') });
  },
  async 50(story) {
    const day = await second(story, { outfit: { same_outfit: 'yes, still', ...IN_SHIRT, ...ONE } });
    day.outfit({ ...IN_SHIRT, ...STAYS });
  },
};

const OF_B = { [PLACE]: { '09:15': { place: 'beach', action: 'swimming' } }, [OUTFIT]: { '09:15': { ...IN_NOTHING, upper: 'bikini top', lower: 'bikini bottom' } } };
const NOT_CHANGED = (day) => { day.place(KITCHEN); day.outfit(SHIRT); };
const PEOPLE = {
  async 51(story) {
    const day = dayOf(story, { ofB: OF_B });
    await story.until('09:30');
    story.press('09:35', 'choose', B);
    await story.until('09:45');
    day.asked('09:45', { place: '', outfit: '' });
    day.place({ place: 'beach', ...SURE('09:45') }, B);
    day.outfit({ upper: 'bikini top', ...SURE('09:45') }, B);
    NOT_CHANGED(day);
  },
  async 52(story) {
    const day = dayOf(story, { ofB: OF_B });
    await story.until('09:30');
    story.press('09:35', 'choose', B);
    await story.until('10:30');
    story.press('10:35', 'choose', A);
    await story.until('10:45');
    day.asked('10:45', { place: 'kitchen', outfit: 'white shirt, jeans, sneakers' });
    day.place({ place: 'beach' }, B);
    day.outfit({ ...IN_SHIRT, status: 'confirmed', since: '09:15', checkedAt: '10:45' });
  },
  async 53(story) {
    const day = dayOf(story, { place: { '10:15': { same_place: 'no', place: 'garden', action: 'digging' } } });
    await story.until('10:00');
    day.during(PLACE, () => story.press('10:16', 'choose', B));
    await story.until('10:15');
    day.topics('10:15', PLACE);
    NOT_CHANGED(day);
    day.place(null, B);
  },
  async 54(story) {
    for (const press of [['choose', B], ['pause'], ['stop']]) {
      const day = dayOf(story, { place: { '10:15': { same_place: 'no', place: 'garden', action: 'digging' } }, outfit: { '10:15': `{"same_outfit":"no","upper":"robe` } });
      await story.until('10:00');
      day.during(OUTFIT, () => story.press('10:16', ...press));
      await story.until('10:15');
      day.topics('10:15', PLACE, OUTFIT);
      day.place({ place: 'garden', ...SURE('10:15') });
      day.outfit({ ...SHIRT, checkedAt: '09:15' });
      day.lastQuestion('read');
      day.outfit(null, B);
    }
  },
  async 55(story) {
    const day = dayOf(story, { place: { '10:15': { same_place: 'no', place: 'garden', action: 'digging' } } });
    await story.until('10:00');
    day.during(PLACE, () => story.press('10:16', 'stop'));
    await story.until('10:15');
    NOT_CHANGED(day);
    story.press('10:20', 'play');
    await story.until('10:30');
    day.asked('10:30', { place: 'kitchen', outfit: 'white shirt, jeans, sneakers' });
  },
  async 56(story) {
    const kins = ['x1', 'x2', 'x3'];
    const day = dayOf(story);
    story.world.kins = kins.map((id) => ({ id, name: id }));
    story.world.onAsk = (n, question) => {
      const { kinId } = story.world.asks.at(-1);
      const said = topicOf(question) === PLACE ? { same_place: 'yes', place: `home of ${kinId}`, action: 'resting', asleep: 'no' } : { same_outfit: 'yes', ...IN_SHIRT, upper: `shirt of ${kinId}` };
      return { text: JSON.stringify(said) };
    };
    const TIMES = ['09:15', '10:15', '11:15', '12:15', '13:15', '14:15'];
    for (const [n, time] of TIMES.entries()) {
      const kin = kins[n % kins.length];
      story.press(time.replace(':15', ':05'), 'choose', kin);
      await story.until(time);
      day.asked(time, n < kins.length ? { place: '', outfit: '' } : { place: `home of ${kin}`, outfit: `shirt of ${kin}, jeans, sneakers` });
    }
    kins.forEach((kin, n) => {
      const right = { status: 'confirmed', since: TIMES[n], checkedAt: TIMES[n + kins.length] };
      day.place({ place: `home of ${kin}`, ...right }, kin);
      day.outfit({ upper: `shirt of ${kin}`, ...right }, kin);
    });
  },
};

const GARDEN = { same_place: 'no', place: 'garden', action: 'digging' };
const TROUBLE = {
  async 57(story) {
    const day = dayOf(story, { place: { '10:15': { place: 'garden', action: 'digging' } } });
    await story.until('10:00');
    day.calls('read', KEPT.place.path, { ms: 7900 }, 1);
    await story.until('10:15');
    day.asked('10:15', { place: '' });
    day.place({ place: 'garden', ...SURE('10:15') });
  },
  async 58(story) {
    const day = dayOf(story, { place: { '10:15': { place: 'unknown', action: 'digging' } } });
    await story.until('10:00');
    day.calls('read', KEPT.place.path, { ms: 7900 }, 1);
    await story.until('10:15');
    day.asked('10:15', { place: '' });
    day.place({ place: 'kitchen', ...STAYS, action: 'digging', actionAt: '10:15' });
  },
  async 59(story) {
    const day = dayOf(story, { place: { '10:15': GARDEN } });
    await story.until('10:00');
    day.calls('read', KEPT.place.path, { fails: OFFLINE });
    await story.until('10:15');
    day.place(KITCHEN);
    day.asked('10:15', { place: '', outfit: 'white shirt, jeans, sneakers' });
    day.wellAgain();
    await story.until('11:15');
    day.place({ place: 'garden', ...SURE('11:15') });
  },
  async 60(story) {
    const day = dayOf(story, { place: { '10:15': { place: 'garden', action: 'digging' } } });
    await story.until('10:00');
    story.world.files.set(KEPT.place.path, '{"v":1,"places":');
    await story.until('10:15');
    story.same('the copy', story.world.files.get(KEPT.place.copy), '{"v":1,"places":');
    day.asked('10:15', { place: '' });
    day.place({ place: 'garden', ...SURE('10:15') });
  },
  async 61(story) {
    const day = dayOf(story, { outfit: { '10:15': IN_DRESS } });
    await story.until('10:00');
    story.world.files.set(KEPT.outfit.path, '[]');
    await story.until('10:15');
    story.same('the copy', story.world.files.get(KEPT.outfit.copy), '[]');
    day.asked('10:15', { outfit: '' });
    day.outfit({ ...IN_DRESS, ...SURE('10:15') });
  },
  async 62(story) {
    const day = dayOf(story);
    await story.until('10:00');
    day.calls('read', KEPT.outfit.path, { fails: OFFLINE });
    await story.until('10:15');
    day.topics('10:15', PLACE);
    day.outfit({ ...SHIRT, checkedAt: '09:15' });
    day.wellAgain();
    await story.until('11:15');
    day.outfit({ ...IN_SHIRT, status: 'confirmed', since: '09:15', checkedAt: '11:15' });
  },
  async 63(story) {
    const day = dayOf(story, { outfit: { '10:15': { fails: OFFLINE }, '11:15': SAME[OUTFIT] } });
    await story.until('10:15');
    day.topics('10:15', PLACE, OUTFIT);
    day.outfit({ ...IN_SHIRT, ...STAYS });
    day.lastQuestion('failed');
    story.sends('09:15 10:15');
    story.next('11:15');
    await story.until('11:15');
    day.asked('11:15', { outfit: 'white shirt, jeans, sneakers' });
    day.outfit({ status: 'confirmed', since: '09:15', checkedAt: '11:15' });
    day.lastQuestion('read');
  },
  async 64(story) {
    const day = dayOf(story, { place: { '10:15': { fails: failure({ status: 500 }) }, '10:30': GARDEN } });
    await story.until('10:15');
    NOT_CHANGED(day);
    day.topics('10:15', PLACE, PLACE); // the second try of the send
    await story.until('10:30');
    day.place({ place: 'garden', ...SURE('10:30') });
    day.topics('10:30', PLACE, OUTFIT);
    day.outfit({ checkedAt: '10:30' });
  },
  async 65(story) {
    const day = await dressed(story, '');
    day.outfit(null);
    day.lastQuestion('unreadable');
    await story.until('10:15');
    day.topics('10:15', PLACE, OUTFIT);
  },
  async 66(story) {
    const day = dayOf(story, { place: { '10:15': GARDEN } });
    await story.until('10:00');
    day.calls('write', KEPT.place.path, { fails: OFFLINE });
    await story.until('10:15');
    day.place(KITCHEN);
    day.wellAgain();
    await story.until('11:15');
    day.asked('11:15', { place: 'kitchen' });
    day.place({ place: 'garden', ...SURE('11:15') });
  },
  async 67(story) {
    const day = dayOf(story, { place: { '10:15': GARDEN } });
    await story.until('10:00');
    day.calls('write', KEPT.place.path, { kill: 'before' });
    await story.until('10:15');
    day.place(KITCHEN);
    day.topics('10:15', PLACE);
    day.wellAgain();
    await story.until('11:15');
    day.place({ place: 'garden', ...SURE('11:15') });
  },
  async 68(story) {
    const day = dayOf(story, { outfit: { '10:15': { kill: 'after' } } });
    await story.until('10:15');
    day.outfit({ ...SHIRT, checkedAt: '09:15' });
    day.lastQuestion('read');
    day.place({ checkedAt: '10:15' });
    story.sends('09:15 10:15');
  },
  async 69(story) {
    const day = dayOf(story, { place: { '10:15': { ms: SLOW }, '11:15': SAME[PLACE] } });
    await story.until('10:15');
    day.topics('10:15', PLACE);
    day.place({ status: 'confirmed', checkedAt: '10:15' });
    day.outfit({ ...SHIRT, checkedAt: '09:15' });
    await story.until('11:15');
    day.outfit({ checkedAt: '11:15' });
  },
  async 70(story) {
    const day = dayOf(story, { tz: undefined });
    story.world.tz = undefined; // begin() has a usual one
    await story.until('10:15');
    for (const topic of [PLACE, OUTFIT]) story.same(`an hour in the question about the ${topic}`, /It is |\d:\d\d/.test(day.question('10:15', topic)), false);
    day.asked('10:15', { place: 'kitchen', outfit: 'white shirt, jeans, sneakers' });
    day.outfit({ ...IN_SHIRT, ...AGAIN });
  },
};

const TEXTS = {
  async 71(story) {
    const words = 'the old kitchen behind the garden '.repeat(12);
    const day = await second(story, { place: { same_place: 'no', place: words, action: 'cooking' } });
    const place = JSON.parse(story.world.files.get(KEPT.place.path)).places[A].place;
    story.same('its length', [...place].length <= TEXT_MAX && [...place].length > TEXT_MAX - 10, true);
    story.same('whole words and the sign', /^[a-z ]+[a-z]…$/.test(place) && `${words} `.startsWith(`${place.slice(0, -1)} `), true);
    day.place(SURE('10:15'));
  },
  async 72(story) {
    const place = 'the <red> room {upstairs} [now]';
    const day = await second(story, { place: { same_place: 'no', place, action: 'cooking' } });
    day.place({ place });
    await story.until('11:15');
    day.asked('11:15', { place: inQuestion(place) });
    story.same('those signs', /<red>|\{upstairs\}|\[now\]/.test(day.question('11:15', PLACE)), false);
  },
};

/** How many questions about this topic began between two times. */
function countOf(story, topic, from, to) {
  const isIn = (t) => t >= story.at(from) && t < story.at(to);
  return story.asks().filter(({ question, startedAt }) => topicOf(question) === topic && isIn(startedAt)).length;
}
/** A sleep that is broken goes on, and the outfit is asked once more each time that the Kin falls asleep again. */
const SAME_NIGHT = {
  async 84(story) {
    const [raincoat, pyjamas] = ['raincoat', 'pyjamas'].map((upper) => ({ ...IN_NOTHING, upper }));
    const [asleep, awake] = ['yes', 'no'].map((said) => ({ ...SAME[PLACE], asleep: said }));
    const day = dayOf(story, {
      play: '22:02', every: 30, hours: { '23:30': '06:00', '31:00': '10:00' }, place: { '22:15': FIRST[PLACE], '22:30': awake, '23:30': asleep, '30:00': awake, '31:00': asleep, '34:00': awake },
      outfit: { '22:15': IN_SHIRT, '22:30': SAME[OUTFIT], '30:30': { same_outfit: 'no', ...raincoat }, '31:30': { same_outfit: 'no', ...pyjamas }, '34:00': { same_outfit: 'yes', ...pyjamas } },
    });
    await story.until('33:45');
    day.topics('30:00', PLACE, DREAMING);
    day.topics('30:30', PLACE, OUTFIT);
    day.topics('31:00', PLACE, WAKING);
    day.topics('31:30', PLACE, OUTFIT);
    story.same('questions from 07:45 to 09:45', countOf(story, PLACE, '31:45', '34:00'), 0);
    day.outfit({ ...pyjamas, ...SURE('31:30') });
    await story.until('34:00');
    day.topics('34:00', PLACE, OUTFIT);
    day.outfit({ ...pyjamas, status: 'confirmed', since: '31:30', checkedAt: '34:00' });
  },
  async 85(story) {
    const [asleep, awake] = ['yes', 'no'].map((said) => ({ ...SAME[PLACE], asleep: said }));
    const day = dayOf(story, {
      play: '21:02', place: { '21:15': FIRST[PLACE], '22:15': awake, '23:15': asleep, '31:30': awake },
      outfit: { '21:15': IN_SHIRT, '22:15': SAME[OUTFIT], '24:15': { fails: OFFLINE }, '32:30': SAME[OUTFIT] },
    });
    await story.until('31:30');
    day.topics('24:15', PLACE, OUTFIT);
    day.topics('31:30', PLACE, DREAMING);
    day.outfit({ ...IN_SHIRT, status: 'unconfirmed', since: '21:15', checkedAt: '22:15' });
    day.lastQuestion('failed');
    await story.until('32:30');
    day.outfit({ ...IN_SHIRT, status: 'confirmed', since: '21:15', checkedAt: '32:30' });
  },
  // By sleep.md and dream.md, where the guide leaves two things out: after 00:15 the app rests until 07:30, so without a Play there is no
  // send at 01:15. And at 03:15 the sleep has lasted 4 hours, so the dream is asked in place of the outfit.
  async 86(story) {
    const [asleep, awake] = ['yes', 'no'].map((said) => ({ ...SAME[PLACE], asleep: said }));
    const day = dayOf(story, {
      play: '21:02', place: { '21:15': FIRST[PLACE], '22:15': awake, '23:15': asleep, '25:15': awake, '26:15': asleep, '27:15': awake, '28:15': asleep },
      outfit: { '21:15': IN_SHIRT, '22:15': SAME[OUTFIT] },
    });
    await story.until('24:45');
    story.press('25:02', 'play');
    await story.until('30:45');
    day.topics('23:15', PLACE, WAKING);
    for (const time of ['24:15', '25:15', '26:15', '28:15']) day.topics(time, PLACE, OUTFIT);
    day.topics('27:15', PLACE, DREAMING);
    story.same('questions about the outfit from 23:15 to 06:45', countOf(story, OUTFIT, '23:15', '30:45'), 4);
  },
};

export const CLOTHES_STORIES = {
  ...ORDINARY, ...OF_THE_PLACE, ...OF_THE_OUTFIT, ...ONE_PIECE, ...PEOPLE, ...TROUBLE, ...TEXTS, ...SAME_NIGHT,
};
