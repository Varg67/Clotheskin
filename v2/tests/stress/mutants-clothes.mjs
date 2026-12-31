// For mutants.mjs: the rules of the place and the outfit that are broken one at a time, beside those of what an answer means, which stand
// in its group `outfit`. A change is a file, what stands there once, and what it becomes.
const OUTFIT_MODEL = 'src/core/outfit/outfit.js';
const OUTFIT_WORDS = 'src/core/outfit/question.js';
const PLACE_MODEL = 'src/core/place/place.js';
const PLACE_WORDS = 'src/core/place/question.js';
const FIELD = 'src/core/field.js';
const CHECK = 'run/check-outfit.js';
const PLACE = 'run/place.js';
const SEND = 'run/send.js';
const FILES = 'run/files.js';
const SAVED_BY_KIN = 'run/saved-by-kin.js';
const CARDS = 'src/screen/cards.js';
const LAST_REPLY = 'src/screen/last-reply.js';

/** One piece, in all its forms. */
const OF_ONE_PIECE = [
  [OUTFIT_MODEL, 'saysOnePiece(upper) || saysOnePiece(lower)', 'saysOnePiece(lower)'],
  [OUTFIT_MODEL, 'saysOnePiece(upper) || saysOnePiece(lower)', 'saysOnePiece(upper)'],
  [OUTFIT_MODEL, '(isMarked || isSameText(top, bottom))', 'isMarked'],
  [OUTFIT_MODEL, '(isMarked || isSameText(top, bottom))', '(isMarked || top !== null)'], // a dress and tights
  [OUTFIT_MODEL, 'isGarment(piece) &&', 'piece !== null &&'], // none in both
  [OUTFIT_MODEL, 'piece\\.?$/iu', 'piece\\.?$/u'],
  [OUTFIT_MODEL, 'one[\\s\\p{Pd}]*piece', 'one piece'],
  [OUTFIT_MODEL, 'piece\\.?$/iu', 'piece/iu'], // "one-piece swimsuit"
  [OUTFIT_MODEL, '{ upper: piece, lower: ONE_PIECE }', '{ upper: top, lower: ONE_PIECE }'],
  [OUTFIT_MODEL, '(saysOnePiece(part) ? null : part)', 'part'],
  [OUTFIT_MODEL, 'said.lower === ONE_PIECE && !isSameText(said.upper, upper ?? lower)', 'false'],
  [OUTFIT_WORDS, 'isGarment(part) && part !== ONE_PIECE', 'isGarment(part)'],
];
/** What stays, what is filled in and what replaces it. */
const OF_WHAT_IS_KEPT = [
  [OUTFIT_MODEL, 'upper: upper ?? said.upper', 'upper: said.upper ?? upper'],
  [OUTFIT_MODEL, 'upper: upper ?? said.upper', 'upper'],
  [OUTFIT_MODEL, 'lower: lower ?? said.lower', 'lower: said.lower ?? lower'],
  [OUTFIT_MODEL, 'lower: lower ?? said.lower', 'lower'],
  [OUTFIT_MODEL, 'last.shoes ?? shoes', 'shoes ?? last.shoes'],
  [OUTFIT_MODEL, 'last.shoes ?? shoes', 'last.shoes'],
  [OUTFIT_MODEL, 'last.accessories ?? accessories', 'accessories ?? last.accessories'],
  [OUTFIT_MODEL, 'last.accessories ?? accessories', 'last.accessories'],
  [OUTFIT_MODEL, '{ ...worn, ...confirmedNow(at) }', '{ ...worn, shoes: shoes ?? last?.shoes ?? null, ...confirmedNow(at) }'],
  [OUTFIT_MODEL, '{ ...worn, ...confirmedNow(at) }', '{ ...worn, ...confirmedNow(at), since: last?.since ?? at }'],
  [OUTFIT_MODEL, 'upper !== null || lower !== null', 'upper !== null && lower !== null'],
  [OUTFIT_MODEL, 'if (same !== YES) return checked;', ''],
  [FIELD, "!isSameText(text, 'same')", "!isSameText(text, 'same') && !isSameText(text, 'same as before')"], // that stays as written
  [FIELD, 'saved !== null && saved.status !== ANSWER_STATUS.CHANGED', 'saved !== null'],
  [PLACE_MODEL, 'actionAt: action === null ? null : at', 'actionAt: at'],
  [PLACE_MODEL, 'const now = { action,', 'const now = { action: action ?? last?.action ?? null,'],
  [PLACE_MODEL, 'if (last === null && place === null && action === null) return null;', 'if (last === null && place === null) return null;'],
  [PLACE_MODEL, 'checkedAt: null, status: ANSWER_STATUS.UNCONFIRMED', 'checkedAt: null, status: ANSWER_STATUS.CONFIRMED'],
];
/** The words of both questions, and what they say of what is saved. */
const OF_THE_QUESTIONS = [
  [OUTFIT_WORDS, 'isCurrent(last) ? inWords(last) : null', 'last ? inWords(last) : null'],
  [OUTFIT_WORDS, 'isCurrent(last) ? inWords(last) : null', 'null'],
  [OUTFIT_WORDS, 'isGarment(part) && part', 'part !== null && part'], // "none"
  [OUTFIT_WORDS, "|| 'none'", "|| 'nothing'"],
  [OUTFIT_WORDS, "    '- If you wear none, write none.',\n", ''],
  [OUTFIT_WORDS, "    '- One piece covering both, like a dress: write it in upper, and write one piece in lower.',\n", ''],
  [OUTFIT_WORDS, "    '- Cannot tell: unknown.',\n", ''],
  [OUTFIT_WORDS, ' Any item added, removed or changed: no, and name every item in full, also those that stayed.', ''],
  [OUTFIT_WORDS, ', and name every item in full, also those that stayed', ''],
  [PLACE_WORDS, "    '- Cannot tell: unknown.',\n", ''],
  [PLACE_WORDS, ' No if you are only resting.', ''],
  [PLACE_WORDS, 'answer yes in same_place and copy it', 'answer yes and copy it'],
];
/** The two files: when they are read and saved, and what becomes of a damaged one. */
const OF_THE_FILES = [
  [SAVED_BY_KIN, 'if (!saved) await save(damagedPath, text, io);', ''],
  [SAVED_BY_KIN, 'if (!saved) await save(damagedPath, text, io);', 'if (!saved) await save(damagedPath, text, io).catch(() => {});'],
  [SAVED_BY_KIN, 'if (!saved) await save(damagedPath, text, io);', "if (!saved) throw new Error('damaged');"],
  [SAVED_BY_KIN, 'if (!saved) await save(damagedPath, text, io);', 'if (!saved) await save(damagedPath, changed, io);'],
  [SAVED_BY_KIN, 'saved?.[key][kinId] ?? null', 'Object.values(saved?.[key] ?? {})[0] ?? null'], // of another Kin
  [SAVED_BY_KIN, '.filter(([, value]) => value !== null)', ''],
  [FILES, 'return read(io, path);\n', 'return read(io, path).catch(() => null);\n'], // it cannot be read: saved over
  [FILES, 'return read(io, path);\n', "throw new Error('late');\n"],
  [SAVED_BY_KIN, 'io.elapsed() > LAST_SAVE_MS', 'false'], // the watchdog ends the run
  [FILES, 'io.elapsed() > LAST_READ_MS', 'false'],
  [CHECK, 'read(io, FILES.OUTFIT, LAST_ASK_MS)', 'read(io, FILES.OUTFIT, LAST_ASK_MS).catch(() => null)'],
  [SEND, 'await save(after);\n', 'if (isKept) await place.keep(text);\n  await save(after);\n'],
  [SEND, 'if (isKept) {', 'if (replied) {'], // after Pause, Stop or another Kin
  [PLACE, "key: 'places'", "key: 'placesNow'"],
];
/** The question about the outfit in the run, and what its log may say. */
const OF_THE_RUN = [
  [CHECK, 'question: outfit.question, once: true', 'question: outfit.question, once: false'],
  [CHECK, "io.log('the outfit waits for the next send');", 'throw new Error();'],
  [CHECK, 'await outfit.keep(reply);', 'await outfit.keep(reply);\n    io.log(String(reply));'],
  [CHECK, 'const { result, text: said } = await ask(', 'await io.wait(100);\n    if (io.elapsed() > 30000) return;\n    const { result, text: said } = await ask('],
  [SEND, 'io.log(`${result} after ${ms} ms`);', 'io.log(`${result} after ${ms} ms ${text}`);'],
];
export const OF_THE_CLOTHES = [...OF_ONE_PIECE, ...OF_WHAT_IS_KEPT, ...OF_THE_QUESTIONS, ...OF_THE_FILES, ...OF_THE_RUN];

/** The two cards: a changed word in each sentence, and each thing that decides which one is shown. */
export const OF_THE_CLOTHES_CARDS = [
  [CARDS, "none: 'No place yet'", "none: 'Place not known'"],
  [CARDS, "none: 'No outfit yet'", "none: 'Outfit not known'"],
  [CARDS, "damaged: 'The saved places are damaged'", "damaged: 'The saved place is damaged'"],
  [CARDS, "damaged: 'The saved outfits are damaged'", "damaged: 'The saved outfit is damaged'"],
  [CARDS, '`The next send asks ${kin} where', '`The next send asks where'],
  [CARDS, '`Right after a reply, the app asks', '`The next send asks'],
  [CARDS, "'The last reply was not clear about the place.'", "'The last question had no clear answer.'"],
  [CARDS, "'The last question had no clear answer.'", "'The last reply was not clear about the outfit.'"],
  [CARDS, "again: 'at the next send'", "again: 'after the next reply'"],
  [CARDS, "again: 'after the next reply'", "again: 'at the next send'"],
  [CARDS, 'The last outfit question did not get through.', 'The last question had no clear answer.'],
  [CARDS, 'but not in a form the app can read.', 'but not clearly.'],
  [CARDS, '`when ${view.kin ? view.kin.name :', '`when ${view.kin ? "the Kin" :'],
  [CARDS, 'isRunning(view) ? ` The app asks again', 'view ? ` The app asks again'],
  [CARDS, "isRunning(view) ? `, and asks again", "view ? `, and asks again"],
  [CARDS, 'hasFailed ? card.failed : card.unclear', 'card.unclear'],
  [CARDS, 'hasFailed ? `${why} ` : \'\'', "''"],
  [CARDS, 'if (checkedAt === null) return', 'if (checkedAt === undefined) return'],
  [CARDS, "since === checkedAt ? '' :", "since !== checkedAt ? '' :"],
  [CARDS, 'status === ANSWER_STATUS.UNCONFIRMED) return', 'status === ANSWER_STATUS.CONFIRMED) return'],
  [CARDS, '[LAST_QUESTION.FAILED]: card.failed, ', ''],
  [CARDS, '[LAST_QUESTION.UNREADABLE]: card.unreadable', '[LAST_QUESTION.READ]: card.unreadable'],
  [CARDS, 'last === LAST_QUESTION.FAILED }', 'last === LAST_QUESTION.UNREADABLE }'],
  [CARDS, 'const last = lastQuestion[kinId];', 'const last = Object.values(lastQuestion)[0];'],
  [CARDS, '(byKin && byKin[kinId]) || null', '(byKin && Object.values(byKin)[0]) || null'],
  [CARDS, 'unsaved: unsavedPlaceText', 'unsaved: () => null'],
  [CARDS, '[saved.checkedAt, saved.actionAt]', '[saved.checkedAt]'],
  [CARDS, '[`${card.name} not confirmed`, `${text} This', '[`${card.name} confirmed`, `${text} This'],
  [CARDS, '.hidden = !saved', '.hidden = false'],
  [CARDS, 'hidden = isOnePiece;', 'hidden = false;'],
  [CARDS, 'const isOnePiece = saved.lower === ONE_PIECE;', 'const isOnePiece = false;'],
  [CARDS, "isOnePiece ? 'Clothes' : 'Upper'", "'Upper'"],
  [CARDS, 'if (!isOnePiece) drawPart', 'if (isOnePiece) drawPart'],
  [CARDS, "text ?? 'Not known'", "text ?? 'none'"],
  [CARDS, '? `${name} before` : name', '? name : name'],
  [CARDS, "drawPart('action', 'Action', saved.action)", "drawPart('action', nameOf('Action', saved), saved.action)"],
  [CARDS, "saved.actionAt ? `at", "saved.checkedAt ? `at"],
  [CARDS, "drawPart('accessories', nameOf('Accessories', saved), saved.accessories)", "drawPart('accessories', nameOf('Accessories', saved), saved.shoes)"],
  // a Kin that says whether the place is the same without being asked: only the panel reads that field then
  [PLACE_MODEL, '(saved === null || same === NO', '(same === NO'],
  [LAST_REPLY, 'if (!last || !last.said || !byKin) return null;', 'if (!last || !byKin) return null;'],
  [LAST_REPLY, 'at !== null && at >= reply.at', 'false'],
  [LAST_REPLY, '? null : { reply, said }', '? { reply, said } : null'],
  ['screen/index.html', '<dd id="upper" dir="auto">', '<dd id="upper" dir="auto" style="white-space: nowrap">'],
  ['screen/clock.css', 'overflow-wrap: anywhere;', 'overflow-wrap: normal;'],
];
