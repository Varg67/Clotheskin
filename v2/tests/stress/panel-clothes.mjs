// The stories 73 to 83 of docs/guides/cenarios-roupa-lugar.md, by their numbers: the cards of place and outfit on the real panel, beside
// the real app. Story 82, about the longest texts, is in panel-cards.mjs, with everything else that the cards can hold.
import { KEPT } from './kept-model.mjs';
import { quarterOf } from './model.mjs';
import { OFFLINE, SECOND, openStories, tellStories } from './panel-story.mjs';
import { OUTFIT, PLACE, topicOf } from './sleep-model.mjs';
import { KINS } from './world.mjs';

const [ISA, BO] = KINS;
const IN_KITCHEN = { same_place: 'yes', place: 'kitchen', action: 'cooking', asleep: 'no' };
const IN_SHIRT = { same_outfit: 'yes', upper: 'white shirt', lower: 'jeans', shoes: 'boots', accessories: 'ring' };
const IN_DRESS = { ...IN_SHIRT, upper: 'red dress', lower: 'one piece' };

/** What Isa replies from each time on: the fields, a whole text, or a way to fail. Bo is on the beach in a swimsuit. */
function lives(s, { place = {}, outfit = {} }) {
  const replies = { [PLACE]: { '09:15': IN_KITCHEN, ...place }, [OUTFIT]: { '09:15': IN_SHIRT, ...outfit } };
  const ofBo = { [PLACE]: { place: 'beach', action: 'swimming', asleep: 'no' }, [OUTFIT]: { ...IN_SHIRT, upper: 'swimsuit', lower: 'one piece' } };
  s.kinIs((n, question) => {
    const topic = topicOf(question);
    const latest = Object.entries(replies[topic]).findLast(([time]) => s.at(time) <= quarterOf(s.world.t))[1];
    const reply = s.world.asks.at(-1).kinId === ISA.id ? latest : ofBo[topic];
    return reply.fails || reply.text !== undefined ? reply : { text: JSON.stringify(reply) };
  });
}
const card = (topic, title, sentence) => ({ [`${topic}-title`]: title, [`${topic}-sentence`]: sentence });
const both = (how, sentence, again) => Object.assign({}, ...[['place', 'Place', 'at the next send'], ['outfit', 'Outfit', 'after the next reply']]
  .map(([topic, name, when]) => card(topic, `${name} ${how}`, `${sentence(topic)}${again ? ` The app asks again ${when}.` : ''}`)));

/** A day until 10:18, three minutes after the second send. */
async function second(s, replies) {
  lives(s, replies);
  await s.until('10:18');
}
const CHANGED = 'The new one is not known yet. This is the one from before. Last confirmed at 09:15.';
const LOST = 'The last outfit question did not get through. Last confirmed at 09:15.';
const FAILED_AT_TEN = { outfit: { '10:15': OFFLINE() } };

const STORIES = {
  async 73(s) {
    await second(s, {});
    await s.shows(both('confirmed', () => 'Confirmed at 10:15. The same since 09:15.'));
    await s.shows({ place: 'kitchen', action: 'cooking', 'action-note': 'at 10:15', upper: 'white shirt', lower: 'jeans', shoes: 'boots', accessories: 'ring' });
  },
  async 74(s) {
    const [nowhere, nothing] = [{ ...IN_KITCHEN, same_place: 'no', place: 'unknown' }, { same_outfit: 'no', upper: 'unknown', lower: 'unknown' }];
    await second(s, { place: { '10:15': nowhere }, outfit: { '10:15': nothing } });
    await s.shows(both('changed', () => CHANGED, true));
    await s.shows({ 'place-name': 'Place before', place: 'kitchen', 'upper-name': 'Upper before', 'accessories-name': 'Accessories before', upper: 'white shirt' });
  },
  async 75(s) {
    await second(s, { place: { '10:15': { ...IN_KITCHEN, same_place: 'unknown' } }, outfit: { '10:15': { ...IN_SHIRT, same_outfit: 'unknown' } } });
    const why = { place: 'The last reply was not clear about the place.', outfit: 'The last question had no clear answer.' };
    await s.shows(both('not confirmed', (topic) => `${why[topic]} Last confirmed at 09:15.`, true));
  },
  async 76(s) {
    lives(s, { outfit: { '09:15': IN_DRESS } });
    await s.until('09:18');
    await s.shows({ 'upper-name': 'Clothes', upper: 'red dress', 'lower-name': '', lower: '', 'shoes-name': 'Shoes' });
  },
  async 77(s) {
    await second(s, { outfit: { '10:15': { same_outfit: 'no', upper: 'robe', lower: 'unknown' } } });
    await s.shows({ ...card('outfit', 'Outfit confirmed', 'Confirmed at 10:15.'), upper: 'robe', lower: 'Not known', shoes: 'Not known', accessories: 'Not known' });
  },
  async 78(s) {
    lives(s, { place: { '10:15': { same_place: 'no', place: 'garden', action: 'digging', asleep: 'no' } } });
    await s.until('09:30');
    s.world.plan = (call, path) => (call === 'write' && path === KEPT.place.path ? OFFLINE() : {});
    await s.until('10:20');
    await s.shows({ ...card('place', 'Place not confirmed', 'The 10:15 reply could not be saved. This is from 09:15.'), place: 'kitchen' });
    s.world.plan = () => ({});
    await s.until('11:18');
    await s.shows({ ...card('place', 'Place confirmed', 'Confirmed at 11:15.'), place: 'garden' });
  },
  async 79(s) {
    await second(s, FAILED_AT_TEN);
    await s.shows({ ...card('outfit', 'Outfit not confirmed', `${LOST} The app asks again after the next reply.`), light: 'green' });
  },
  async 80(s) {
    await second(s, FAILED_AT_TEN);
    for (const button of ['pause', 'stop']) {
      await s.tap(button);
      await s.shows(card('outfit', 'Outfit not confirmed', LOST));
      await s.tap('play');
      await s.shows(card('outfit', 'Outfit not confirmed', `${LOST} The app asks again after the next reply.`));
    }
  },
  async 81(s) {
    lives(s, { outfit: { '09:15': { text: `${ISA.name} smiles.` } } });
    await s.until('09:18');
    const says = `${ISA.name} answered about the outfit, but not in a form the app can read. The app asks again after the next reply.`;
    await s.shows({ ...card('outfit', 'No outfit yet', says), upper: '' });
  },
  async 83(s) {
    await second(s, {});
    const ofIsa = ['kitchen', 'cooking', 'white shirt', 'jeans'];
    const shown = async (words) => { const texts = Object.values(await s.day.texts()); return words.filter((word) => texts.includes(word)).join(', '); };
    await s.panel.frame.selectOption('#kin', BO.id);
    await s.day.wait(2 * SECOND);
    s.same('what is shown of Isa', await shown(ofIsa), '');
    await s.shows({ 'place-title': 'No place yet', 'outfit-title': 'No outfit yet' });
    await s.until('10:33');
    await s.shows({ 'place-title': 'Place confirmed', place: 'beach', 'upper-name': 'Clothes', upper: 'swimsuit' });
    s.same('what is shown of Isa', await shown(ofIsa), '');
    await s.panel.frame.selectOption('#kin', ISA.id);
    await s.day.wait(2 * SECOND);
    s.same('what is shown of Isa again', await shown(ofIsa), ofIsa.join(', '));
    s.same('what is shown of Bo', await shown(['beach', 'swimsuit']), '');
  },
};

const part = openStories(Object.keys(STORIES));
await tellStories(part, Object.entries(STORIES).map(([number, tell]) => [number, tell, { play: '09:02', every: 60 }]));
