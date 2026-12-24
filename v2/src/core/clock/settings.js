// What the person chose: one file for each kind of choice, so none is ever saved over another, and the settings they make
// together.
import { hasShape, isIso, isOneOf, isText, orNull, read } from '../saved.js';
import { FIRST_INTERVAL, INTERVALS, RUN } from './config.js';

const isRun = hasShape({ v: isOneOf([1]), run: isOneOf(Object.values(RUN)), since: orNull(isIso), changedAt: orNull(isIso) });
const isInterval = hasShape({ v: isOneOf([1]), intervalMin: isOneOf(INTERVALS), changedAt: orNull(isIso) });
const isChosenKin = hasShape({ v: isOneOf([1]), kinId: orNull(isText), since: orNull(isIso) });

// Each takes the text of its file (null: no file yet), and throws DamagedFile.

/** The buttons. `since`: the last Play after a Stop. `changedAt`: the last Play after a Pause. */
export const readRun = (text) => read(text, { v: 1, run: RUN.STOPPED, since: null, changedAt: null }, isRun);

/** The slider. `changedAt`: when it was moved. */
export const readInterval = (text) => read(text, { v: 1, intervalMin: FIRST_INTERVAL, changedAt: null }, isInterval);

/** The Kin. `since`: when it was chosen. */
export const readChosenKin = (text) => read(text, { v: 1, kinId: null, since: null }, isChosenKin);

/**
 * The settings that schedule.js decides with. `since` starts a new count, `changedAt` keeps it; two files know a time of each.
 * Without a Kin nobody can be asked, so running is stopped until one is saved.
 */
export const joined = ({ run, interval, chosenKin }) => ({
  run: run.run === RUN.RUNNING && chosenKin.kinId === null ? RUN.STOPPED : run.run,
  intervalMin: interval.intervalMin,
  kinId: chosenKin.kinId,
  since: [run.since, chosenKin.since],
  changedAt: [run.changedAt, interval.changedAt],
});
