// What a tap on the panel may save, written a second time from docs/modules/clock.md ("Every choice at once, and no older one
// back"). Files are texts by name, as Kindroid holds them. It imports nothing of the app.
const NAMES = { run: 'run.json', every: 'interval.json', kin: 'chosen-kin.json' };
const KEYS = { run: 'run', every: 'intervalMin', kin: 'kinId' };
const DEFAULTS = { run: 'stopped', every: 30, kin: null };
export const KINDS = Object.keys(NAMES);

export const nameOf = (kind) => NAMES[kind];

const SAID = { running: 'Play', paused: 'Pause', stopped: 'Stop' };
/** What the notice calls a choice that is not saved, by its key in the file. */
export const SAID_OF = {
  run: (value) => SAID[value], intervalMin: (value) => `Every ${value === 60 ? '1 hour' : `${value} minutes`}`, kinId: () => 'The chosen Kin',
};

const OURS = '"ours"';
/** Files after the panel has saved these choices, by kind. Such a file is known by its choice alone. */
export const withSaved = (files, choices) => ({
  ...files, ...Object.fromEntries(Object.entries(choices).map(([kind, value]) => [NAMES[kind], `{${OURS}:1,"${KEYS[kind]}":${JSON.stringify(value)}}`])),
});

/** Whether a file holds what it must: of the panel's own saves the choice, and of anything else every letter. */
export function isRight(kind, { files, right }) {
  const [text, expected] = [files, right].map((all) => all[NAMES[kind]]);
  if (!expected?.includes(OURS)) return text === expected;
  return text !== undefined && !holds(files, kind).isDamaged && holds(files, kind).value === holds(right, kind).value;
}

/** One choice in some files: { value, isDamaged }. A file that is not there holds the default, and so does a damaged one. */
function holds(files, kind) {
  const text = files[NAMES[kind]];
  if (text === undefined) return { value: DEFAULTS[kind], isDamaged: false };
  try { return { value: JSON.parse(text)[KEYS[kind]], isDamaged: false }; } catch { return { value: DEFAULTS[kind], isDamaged: true }; }
}

/** What a panel that has read these files shows, opened from the chat with the Kin `current`. `isUsable`: the app can go by them. */
export function shownOf(files, current) {
  const [run, every, kin] = KINDS.map((kind) => holds(files, kind));
  const isUsable = ![run, every, kin].some(({ isDamaged }) => isDamaged) && !(run.value === 'running' && kin.value === null);
  return { run: isUsable ? run.value : 'stopped', every: every.value, kin: kin.value ?? current, isUsable, hasKin: kin.value !== null };
}

/** The other choices that a tap of `kind` saves when the panel has `seen` these files, as it shows them. */
function goAlong(seen, { kind, value, current }) {
  const shown = shownOf(seen, current);
  const isPlay = kind === 'run' && value === 'running';
  const others = shown.isUsable ? [] : KINDS.filter((other) => other !== kind);
  if (isPlay && !shown.hasKin && !others.includes('kin')) others.push('kin');
  return Object.fromEntries(others.map((other) => [other, other === 'kin' && !isPlay ? holds(seen, 'kin').value : shown[other]]));
}

/** Whether a file still needs what goes along with a tap of `kind`, when a reading finds `files`. */
function needs(files, other, { seen, kind, value }) {
  const { value: held, isDamaged } = holds(files, other);
  if (isDamaged) return true;
  if (other === 'every') return false;
  if (other === 'kin') return kind === 'run' && value === 'running' && held === null;
  const isAsSeen = files[NAMES.run] === seen[NAMES.run];
  return (held !== 'stopped' && isAsSeen) || (held === 'running' && kind !== 'kin' && holds(files, 'kin').value === null);
}

/**
 * What may go out besides the tapped choice, by kind. `seen`: the files as the panel read them last. `isFresh`: a short while
 * ago, and no newer reading failed. `found`: the files as it reads them after the tap, or null when it does not get that far.
 */
export function savedAlong(tap, { seen, isFresh, found }) {
  const along = goAlong(seen, tap);
  if (isFresh) return along;
  if (!found) return {};
  return Object.fromEntries(Object.entries(along).filter(([other]) => needs(found, other, { ...tap, seen })));
}

/** What the notice is about. */
export const TOLD = { LOST: 'was not saved', DAMAGED: 'are damaged', UNREAD: 'did not give the panel the latest', NOTHING: '' };

/**
 * What the notice must be about after a tap, by what the panel knows of the files. `isLost`: they were not read in time. Then
 * what went along was not saved for as long as a file needs it: a Play without its Kin is the Play that failed, until the files
 * hold another one, and a file that is still damaged is told as damaged, because the person never chose its default.
 * `knownThen`: the files as the panel knew them when it gave up. What they did not need is forgotten, whatever comes later.
 */
export function toldAbout(tap, { seen, known, knownThen = known, isLost, isUnread }) {
  const isPlay = tap.kind === 'run' && tap.value === 'running';
  if (isLost) {
    const [neededThen, neededNow] = [knownThen, known].map((found) => Object.keys(savedAlong(tap, { seen, isFresh: false, found })));
    const needed = neededNow.filter((kind) => neededThen.includes(kind));
    const isOtherPlay = isPlay && !shownOf(seen, null).hasKin && holds(known, 'run').value !== 'running';
    if (isOtherPlay || needed.some((kind) => !holds(known, kind).isDamaged || (kind === 'kin' && isPlay))) return TOLD.LOST;
  }
  if (isUnread) return TOLD.UNREAD;
  return KINDS.some((kind) => holds(known, kind).isDamaged) ? TOLD.DAMAGED : TOLD.NOTHING;
}
