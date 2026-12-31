// For kill.mjs: a send that is killed while the Kin tells another place and another outfit than the saved ones. Each file is whole then,
// holds the record of before or the new one and never a part of either, and what is saved of another Kin stays word for word.
import { KEPT, READ, keptIn } from './kept-model.mjs';
import { iso } from './part.mjs';
import { OUTFIT, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE } from './world.mjs';

const [KIN, OTHER] = KINS.map(({ id }) => id);
const LONG_AGO = iso(Date.parse('2026-01-01T00:00:00Z'));
const OLD = { since: LONG_AGO, checkedAt: LONG_AGO, status: 'confirmed' };
const [PLACE_NOW, WORN_NOW] = [
  { place: `${PRIVATE} garden`, action: `${PRIVATE} digging` }, { upper: `${PRIVATE} robe`, lower: 'none', shoes: 'none', accessories: 'none' }];
const NEW = { place: PLACE_NOW, outfit: WORN_NOW };
const oldOf = {
  place: (kin) => ({ place: `${PRIVATE} kitchen of ${kin}`, action: null, actionAt: null, ...OLD }),
  outfit: (kin) => ({ upper: `${PRIVATE} dress of ${kin}`, lower: 'one piece', shoes: null, accessories: null, ...OLD }),
};
const oldFile = (topic) => JSON.stringify({
  v: 1, [KEPT[topic].key]: Object.fromEntries([KIN, OTHER].map((kin) => [kin, oldOf[topic](kin)])), ...(topic === 'outfit' && { lastQuestion: { [OTHER]: READ } }),
});

const isOutfitAsked = (calls) => calls.some(([call, ...words]) => call === 'ask' && topicOf(words.at(-1)) === OUTFIT);
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
/** Whether a record is the new one, given and confirmed by the same answer. */
const isNew = (record, topic) => (
  record.status === 'confirmed' && record.since === record.checkedAt && record.since > LONG_AGO && Object.entries(NEW[topic]).every(([name, text]) => record[name] === text));

/** What the runs so far left of both files, `file(name)` being the text of one. */
function check(file, calls, wrong) {
  for (const [topic, { path, copy }] of Object.entries(KEPT)) {
    const kept = keptIn(file(path), topic);
    if (kept === null) { wrong(`${path} holds ${file(path)}`); continue; }
    if (file(copy) !== null) wrong(`${path} was copied as damaged`);
    const { [KIN]: own, [OTHER]: other } = kept.byKin;
    if (!same(other, oldOf[topic](OTHER))) wrong(`${path} changed for another Kin: ${JSON.stringify(other)}`);
    if (!own || !(same(own, oldOf[topic](KIN)) || isNew(own, topic))) wrong(`${path} holds ${JSON.stringify(own)}`);
    if (topic === 'outfit' && own && isNew(own, topic) && !isOutfitAsked(calls)) wrong('an outfit that the Kin never told');
  }
}

export const CLOTHES_KIND = {
  calls: 16,
  answer: () => JSON.stringify({ same_place: 'no', ...PLACE_NOW, asleep: 'no', same_outfit: 'no', ...WORN_NOW }),
  files: Object.fromEntries(Object.entries(KEPT).map(([topic, { path }]) => [path, oldFile(topic)])),
  moments: [isOutfitAsked],
  check,
};
