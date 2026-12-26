// The record of a start and what the panel promises by it, against the rules of the clock in model.mjs.
import { LOG_LENGTH } from './model.mjs';
import { PRIVATE, settingsIn } from './world.mjs';

const time = (value) => (value === null ? null : Date.parse(value));

/** A send that is still open, or should be. */
function compareOpen({ sending, lastSlot }, { cut, cutKin }, wrong) {
  const said = [time(sending?.slot ?? null), sending?.kinId, time(lastSlot)];
  const right = [cut, cutKin, cut];
  if (said.join() !== right.join()) wrong(`the open send, its Kin and the last send are ${said}, the rules say ${right}`);
}

/** What the record holds and what the panel promises, against the model. */
export function compareRecord(app, world, { model, state }, wrong) {
  if (state.log.length > LOG_LENGTH) wrong(`a log of ${state.log.length}`);
  if (JSON.stringify(state.log).includes(PRIVATE)) wrong('the reply is in the log');
  if (state.sending !== null || model.cut !== null) {
    compareOpen(state, model, wrong);
    return;
  }
  const promised = app.nextSlot(settingsIn(app, world.files), state, new Date(world.t));
  const said = [time(state.lastSlot), state.failures, time(state.restUntil ?? null), time(promised)];
  const right = [model.last, model.failures, model.rest, model.next()];
  if (said.join() !== right.join()) wrong(`last send, failures, end of the rest and next send are ${said}, the rules say ${right}`);
  if (app.isLocked && app.isLocked(state) !== model.isLocked) wrong(`locked: ${app.isLocked(state)}, the rules say ${model.isLocked}`);
}
