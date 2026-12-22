import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReading } from '../src/core/outfit.js';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';

function session(name) {
  const k = fakeKindroid({kins: [{id:'k1', name}], settings: {kinId:'k1', tellLook:true}});
  async function read(fields) {
    k.answers.reading.splice(0, Infinity, typeof fields === 'string' ? fields : JSON.stringify(fields));
    const result = await runProgram({event:{trigger:'action',action:'update_status',input:{kin:'k1',op:'read'}},kin:k.kin,clock:k.clock,retryAfterMs:0});
    assert.ok(result.ok,result.message);
    k.advance(15);
    return k.entry().reading;
  }
  return {k,read};
}

test('another speaker never becomes a current observation or sends a look fact', async () => {
  const {k,read} = session('Élodie');
  const first = await read({pose:'standing', action:'making coffee', makeup:'red lipstick', topwear:['a blue shirt']});
  const count = k.tells().length;
  const next = await read({ action:'Marina smiles', makeup:'Marina wears no makeup', topwear:['Marina is wearing a red dress'] });
  assert.equal(next.doing,first.doing);
  assert.deepEqual(next.seen,first.seen);
  assert.equal(k.tells().length,count);
  assert.equal((await read({action:'Élodie is talking with Marina while she is reading'})).doing,'Standing, talking with Marina.');
});

test('partial motion preserves compatible observations and their separate timestamps', async () => {
  const {read} = session('Isa');
  const first = await read({ location: 'in the library', pose: 'sitting on a bench', action: 'reading a novel' });
  const pose = await read({ pose: 'standing by the window' });
  assert.equal(pose.doing, 'Standing by the window, reading a novel.');
  assert.equal(pose.motion.actionAt, first.at);
  assert.equal(pose.seen.doing, first.at);
  const action = await read({ action: 'writing a letter' });
  assert.equal(action.doing, 'Standing by the window, writing a letter.');
  assert.equal(action.motion.poseAt, pose.at);
  const moved = await read({ location: 'in the kitchen' });
  assert.equal(moved.doing, 'No pose or action described in the recent chat.', 'the old place keeps its motion');
  assert.equal(moved.seen.doing, undefined);
  assert.equal(moved.motion, undefined);
  assert.equal((await read({ action: 'making coffee' })).doing, 'Making coffee.');
});

test('conflicting location claims preserve the old location and accept independent observations', async () => {
  const {read} = session('Isa');
  const stable = await read({ location: 'in the library' });
  const array = await read({ location: ['in the kitchen', 'at the station'], hair: 'in a bun' });
  assert.equal(array.location, stable.location);
  assert.equal(array.seen.location, stable.at);
  assert.equal(array.hair, 'In a bun.');
  const duplicate = await read('{"location":"in the kitchen","location":"at the station","hair":"loose"}');
  assert.equal(duplicate.location, stable.location);
  assert.equal(duplicate.hair, 'Loose.');
  const equal = await read('{"location":"at the station","location":"at the station"}');
  assert.equal(equal.location, 'At the station.');
});

test('explicit stop retires only the named activity and keeps the old posture time', async () => {
  const {read}=session('Sam');
  const first = await read({pose:'sitting on the sofa',action:'reading a book'});
  assert.equal((await read({action:'stopped cooking'})).doing,first.doing);
  const next=await read({action:'stopped reading'});
  assert.equal(next.doing,'Sitting on the sofa.');
  assert.equal(next.seen.doing,first.seen.doing);
  assert.equal((await read({})).doing,next.doing);
});

test('subject is checked inside quotations, emphasis, wrapped documents and lists', () => {
  const parse = doc => parseReading(JSON.stringify(doc),'Isa');
  for (const action of ['Marina smiles','"Marina is sleeping"','*Marina is sleeping* "Morning!"','Marina is folding towels, and she is sleeping','My sister is sleeping']) {
    assert.equal(parse({action}).action,null,action);
  }
  assert.equal(parse({Marina:{action:'making coffee'}}).action,null);
  assert.equal(parse({Isa:{action:'making coffee'}}).action,'making coffee');
  assert.equal(parse({action:['Marina is sleeping','Isa is reading']}).action,'reading');
  assert.equal(parse({action:['reading',4]}).ok,false);
  assert.equal(parse({action:'*Isa is making coffee* "Morning!"'}).action,'making coffee');
});

test('partial wardrobe updates preserve other slots; an explicit removal survives silence', async () => {
  const {k,read}=session('Marina');
  await read({topwear:['a blue shirt'],bottomwear:['black jeans']});
  const earrings=await read({'ears-accessory':['silver earrings']});
  assert.match(earrings.outfit,/blue shirt and black jeans, with silver earrings/);
  assert.match(k.tells().at(-1)[1],/accessories: silver earrings\.$/);
  const change=await read({topwear:['a red blouse']});
  assert.doesNotMatch(change.outfit,/blue shirt/);
  assert.match(change.outfit,/black jeans/);
  const removed=await read({topwear:['a red blouse (removed)']});
  assert.doesNotMatch(removed.outfit,/red blouse/);
  assert.equal((await read({location:'at home'})).outfit,removed.outfit);
  const bare=await read({clothing:['naked']});
  assert.doesNotMatch(bare.outfit,/jeans|blouse/);
});

test('an explicit negative retires the matching location only', async () => {
  const {read}=session('Marina');
  const home=await read({location:'at home'});
  assert.equal((await read({location:'not at the station'})).seen.location,home.seen.location);
  const left=await read({location:'I am no longer at home'});
  assert.equal(left.location,'No location described in the recent chat.');
  assert.equal(left.seen.location,undefined);
  assert.equal((await read({action:'walking'})).location,left.location);
});

test('an older status with only a rendered outfit accepts an accessory update', async () => {
  const {k,read}=session('Marina');
  const before=await read({topwear:['a blue shirt'],bottomwear:['black jeans']});
  const persisted=k.status();
  delete persisted.kins.k1.reading.wardrobe;
  k.files.set('status.json',JSON.stringify(persisted));
  const next=await read({'ears-accessory':['silver earrings']});
  assert.ok(next.outfit.startsWith(before.outfit.slice(0,-1)));
  assert.match(next.outfit,/with silver earrings/);
});
