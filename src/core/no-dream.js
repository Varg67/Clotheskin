// Whether the answer to the dream question says that there was no dream. The rule: some part of the sentence denies the
// dream, the memory of it or the sleep, and no part tells anything else. One word outside this small vocabulary ("the
// house", "you", "a red door") is something the Kin told, and then the whole answer is kept as a dream.

const words = (text) => new Set(text.trim().split(/\s+/));

// Sleep, dreams, memory, time and the small words between them, in English and Portuguese. No places, people or things.
const KNOWN = words(`
  there i it its my me mine myself a an the this that these those any anything some something all everything every each single one much many more most
  of about from in on at to for with into by if whether what which so as than then just only simply even still yet already really actually
  honestly truly probably maybe perhaps now again ever quite too very well soon almost
  am are is was were be been being do does did done have has had having can could will would may might should seem seems seemed able
  not no never nothing none neither nor without zero whatever whatsoever thing idea clue wish must happened straight wide nope get got anymore aware unfortunately sadly enough barely hardly closed minute minutes ago image images
  think thought believe know known sure certain say tell report share guess remember remembered remembering recall recalled recalling
  recollect recollection recollections memory memories trace dream dreams dreamt dreamed dreaming dreamless details detail specific specifics particular
  sleep slept sleeping asleep awake wake woke woken waking fell fallen up out rest rested went gone go going bed
  night nights last today tonight yesterday morning time times moment second alarm whole long day hours eyes opened open
  fade fades fading faded escapes eludes slipped slipping rang vanished disappeared escaped fled dissolved evaporated sumiu desapareceu fugiu embora se
  before after when while once hold grasp catch keep kept mind head fingers through away back
  deep deeply soundly sound heavy heavily quiet quietly peaceful peacefully calm black blank dark darkness empty solid
  forgot forget forgotten forgetting lost
  chat conversation mention mentions mentioned say says said recorded described available applicable null
  love dear darling babe baby honey sorry hm hmm mm mmm oh ah um uh well yes
  eu não nao me mim meu meus minha o os as um uma uns de do da dos das que com em no na nem ou se por pra para nada nenhum nenhuma nunca sem
  ainda já ja mais bem muito tão tao só so apenas quase algo coisa alguma qualquer tudo foi era estava estou está esta essa isso ele
  lembro lembra lembrar lembrei lembrava recordo recordar memória lembrança sei acho faço ideia consigo consegui conseguia pude tive tenho houve teve
  sonho sonhos sonhei sonhar sonhava ter sonhado sonhando dormi dormir dormindo dormido acordei acordar acordado acordada
  esqueci esquecido noite hoje ontem manhã vez quando assim logo profundamente amor desculpa`);

const NO = '(?:not|no|zero|never|none|nothing|without|não|nao|nunca|nenhum|nenhuma|nem|sem|nada)';
const DREAM = '(?:dream(?:s|t|ed|ing)?|sonh(?:o|os|ei|ar|ado|ando|ava))';
const MEMORY = '(?:remember(?:ed|ing)?|recall(?:ed|ing)?|recollect|recollections?|memor(?:y|ies)|trace|lembr(?:o|a|ar|ei|ança)|recordo|recordar|memória)';
const FADES = '(?:(?:(?:is|has|have|was|had) )?(?:already |just |now |all )*(?:gone|lost|forgotten|faded|vanished|disappeared|slipped|escaped|fled|evaporated|dissolved)'
  + '|(?:(?:is|was) )?(?:already )?(?:fades|fading|slipping|escapes|eludes)|sumiu|desapareceu|foi embora|se foi|fugiu)';
const either = (...alternatives) => new RegExp(alternatives.join('|'), 'u');

/** What a part of the sentence must say to deny the dream. Every word of it is known, unless the pattern spans it all. */
const DENIES = either(
  `(?<!\\p{L})(?:${NO.replace('|no|', '|')})(?!\\p{L}).*(?<!\\p{L})(?:${DREAM}|${MEMORY})(?!\\p{L})`, // "I do not think I dreamt"
  `\\bno (?:\\p{L}+ ){0,2}(?:dreams?|memor(?:y|ies)|recollections?|trace|idea|clue)\\b`, '(?:não|nao) faço ideia$', // Portuguese "no sonho" is "in the dream"
  `\\b(?:${DREAM}|${MEMORY})(?: \\p{L}+){0,2} (?:nothing|nada)(?: (?:at all|tonight|last night))*$`, `\\b(?:remember(?:ed)?|recall(?:ed)?) nothing\\b`,
  '\\b(?:forgot|forgotten|esqueci|esquecido)\\b(?! (?:to|de)\\b)',
  '\\b(?:not|never|no|without)(?: (?:even|really|actually|yet|been|able to|gone to|go to|fallen|fell|fall|get|any|much|quite))* (?:sleep|slept|sleeping|asleep|(?<=to )bed)\\b(?! again)',
  '\\bhave not (?:woken|woke)\\b|\\bnot awake\\b', '(?<!\\p{L})(?:não|nao|sem)(?: \\p{L}+){0,2} dorm(?:i|ir|ido|indo)\\b',
  `^(?:and |but |now |already )*(?:it|(?:(?:the|my|any|all) )?(?:dreams?|memory|details?)(?: of (?:it|the dream))?|(?:o |meu )?sonho) (?:just |quickly |already |all )*${FADES}(?!\\p{L})`, // "it slipped away as soon as I woke"
  '\\b(?:can|could) not (?:quite |really )?(?:hold on to|grasp|catch) it$', '^i have (?:already )?lost it$', '^not what it was(?: about)?$',
  '\\bdreamless\\b', '\\b(?:mind|head|it|all) (?:is|was) (?:just |all |completely )?(?:a )?(?:blank|empty)\\b',
  '^(?:i (?:am|was) )?(?:still |wide )*awake(?: (?:all|the whole) night(?: long)?)?$',
);
/** Whole parts that need no known word: "too tired to dream", nothing to tell. */
const DENIES_WHOLE = either(
  '\\btoo \\p{L}+(?: asleep| tired)? (?:to|for) (?:even )?(?:dreams?|any dreams?|remember(?: anything| it)?)$', '\\btoo \\p{L}+(?: asleep)? to dream (?:of|about) (?:anything|something)$',
  '^(?:(?:just|only|absolutely|honestly|sorry|really|there is|it is|i have) )*(?:nothing|none|nada|blank|unknown|null|n a|not applicable|nenhum)(?: (?:at all|whatsoever|really|to (?:tell|say|share|report)|this time|tonight|last night|comes? (?:to mind|back)|came (?:to mind|back)|stayed with me|esta noite))*$',
  '^i (?:have )?lost (?:the|my) dream(?: (?:when|as soon as|once) i woke(?: up)?)?$', '^i (?:draw|drew|am drawing) a (?:complete |total )?blank$', '^(?:i wish i could|but i can not|i can not|i could not)$',
);

// The Kin dreamt that it forgot, or that it could not sleep: a denial inside the dream is part of the dream.
const TELLS = either(
  `(?<!${NO} (?:\\p{L}+ ){0,6})(?<!(?:forgot|forgotten|if|whether|what|which|que|esqueci|ever) (?:\\p{L}+ ){0,3})(?:dreamt|dreamed|dreaming|sonhei|sonhava)(?: that| que)? (?!(?:(?:of|about|com|absolutely|just) )*(?:nothing|something|anything|it|nada|algo)(?: |$)|(?:last|this|all|at|again|tonight|hoje|esta|but|a lot|much|well|so)(?: |$))`,
  `(?<!${NO} (?:\\p{L}+ ){0,6})\\ba dream (?:(?:that )?(?:i|it) (?!.*(?:${MEMORY}|forgot))|(?:of|about) (?!it$|something$))`,
  `\\bin (?:my|the|a|this|that) dreams?\\b`, '\\bno (?:meu )?sonho\\b(?=.*(?:eu|não|nao|esqueci))',
  '\\b(?:am|was|were|been|being) forgotten\\b(?<!it (?:is|was|has been) forgotten)',
);

const SLEPT_WELL = /^(?:(?:i|and|just|only) )*(?:slept|sleep|dormi) (?:(?:so|very|really|too|quite) )*(?:like (?:a|an|the) \p{L}+|como uma? \p{L}+|\p{L}+ly|well|great|fine|badly|better)(?: (?:last night|tonight|all night|through|and))*$/u;
const NEGATED = either(`(?<!\\p{L})${NO.replace('|no|', '|no(?! (?:meu )?sonho)|')}(?!\\p{L})`);

// The answer came while the chat went on: "I haven't slept yet, we're still talking".
const REALLY = '(?: (?:even|really|actually|quite|fall|go to))*';
const NOT_YET = either('^(?:(?:no|so|sorry|and|but|love|well) )*(?:'
  + `i have not${REALLY} (?:(?:gone to|fallen|been) )?(?:slept|sleep|asleep|bed|dreamt|dreamed|woken up)(?: yet| tonight)?`
  + `|i (?:am|did) not${REALLY} (?:sleep|asleep|sleeping|dream|dreaming) yet|(?:i have )?(?:had )?no dreams? yet`
  + '|ainda não (?:dormi|sonhei)|não (?:dormi|sonhei) ainda)$');
const STILL_AWAKE = /^i (?:am|was) (?:still (?:awake|up)|not (?:asleep|sleeping))$|^(?:i am )?still (?:awake|up|asleep|sleeping)$/;
const HAPPENS_NOW = /(?<!\p{L})(?:am|is|are|estou|está|estamos)(?!\p{L})|^(?:just |still |busy )*\p{L}+ing\b/u;
const TALKS = /^(?:(?:we|i|you|are|am|were|was|still|just|busy|here|and) )*(?:talking|chatting|texting|cuddling|speaking)\b/;

/** Lower case, without punctuation, and "didn't" as "did not". */
function plain(text) {
  return text.toLowerCase().replace(/[’`´]/g, "'")
    .replace(/\b(?:can ?not|can'?t)\b/g, 'can not').replace(/\bwon't\b/g, 'will not')
    .replace(/\b(\w+)n't\b/g, '$1 not').replace(/\b(did|do|have|was|could)nt\b/g, '$1 not')
    .replace(/\bi'm\b/g, 'i am').replace(/\b(we|you|they)'re\b/g, '$1 are').replace(/\b(\w+)'ve\b/g, '$1 have')
    .replace(/\b(it|that|there)'s\b/g, '$1 is').replace(/\b(\w+)'(?:d|ll)\b/g, '$1 would')
    .replace(/\bi am (?:afraid|sorry)\b(?: that)?/g, 'sorry').replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

const isKnown = (part) => part.split(' ').every((word) => KNOWN.has(word));
const denies = (part) => DENIES_WHOLE.test(part) || (isKnown(part) && DENIES.test(part));
/** Says nothing of a dream either: "I slept like a rock", "sorry, love", "I had a dream" before "but I forgot it". */
const addsNothing = (part) => SLEPT_WELL.test(part) || (isKnown(part) && !NEGATED.test(part));

/** @param {string} answer the Kin's dream sentence @returns {boolean} */
export function saysNoDream(answer) {
  const text = answer.replace(/\*[^*]*\*/g, ' ');
  // "I can't remember it, but it was dark" still tells what the dream was like.
  if (/\bbut (?:it|that|the dream) (?:was|felt)\b(?!.*\b(?:night|sleep|gone)\b)/i.test(text)) return false;
  const parts = text.split(/[.;,:!?()…–—]+|\s-+\s|\s+(?:and|but|though|because|mas|e|porque)\s+/i).map(plain).filter(Boolean);
  if (!parts.length) return text === answer; // empty or "---"; an answer between asterisks is kept
  if (parts.some((part) => TELLS.test(part))) return false;
  const empty = (part) => denies(part) || addsNothing(part) || TALKS.test(part);
  if (parts.some((part) => NOT_YET.test(part))) return parts.every((part) => NOT_YET.test(part) || empty(part) || HAPPENS_NOW.test(part));
  if (STILL_AWAKE.test(parts[0])) return parts.every((part) => STILL_AWAKE.test(part) || empty(part));
  return parts.some(denies) && parts.every((part) => denies(part) || addsNothing(part));
}
