// The second reading of a reply that is not quite JSON, written from the section "A reply that is not quite JSON" of
// docs/modules/communication.md: which right JSON a badly written reply stands for, if any. It imports nothing of the app.

const KINDS = ['"', "'", '“”', '‘’']; // of quotes: either sign of a kind opens and closes, never one of another kind
const ESCAPED = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const NAME = /\s*(?:"([^"\n]*)"|'([^'\n]*)'|[“”]([^“”\n]*)[“”]|[‘’]([^‘’\n]*)[‘’]|([\p{L}\p{N}_]+))\s*:/uy;
/** Several words before a colon, or one with a backslash: whether that is a name without quotes is not said. */
const WORDS = /\s*[\p{L}\p{N}_][\p{L}\p{N}_\\ -]*:/uy;
const CLOSED = /\s*(,?)\s*\}/y;
const LINE_ENDS = /[ \t]*(?:\r?\n|```|$)/y;
const ONE_TICK = /[ \t]*`(?!``)/y; // whether that ends a code block is not said
const LITERAL = /\s*(true|false|null)(?![\p{L}\p{N}_])/iuy;
const WORD = /^[\p{L}\p{N}_]+$/u;
/** A quote inside a text of its kind with a comma, a colon, or a word and a colon behind it, or a colon before it: a sign is wrong. */
const BEHIND_A_QUOTE = Object.fromEntries(KINDS.map((own) => (
  [own, new RegExp(`[${own}]\\s*(?:[,:]|[\\p{L}\\p{N}_]+\\s*:)|:\\s*[${own}]`, 'u')])));

const matchAt = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

/** Without the backslashes of Markdown, that never cost an answer. */
const withoutMarkdown = (reply) => reply.replace(/\\{1,2}_/g, '_');

/** How often a reply names a field with a colon behind it, in any form. */
export const timesNamed = (reply, name) => (
  [...withoutMarkdown(reply).matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${name}(?:\\\\?["'“”‘’])?\\s*:`, 'giu'))].length);

/** How often a quote stands only behind the name, as when what stood before is cut off: whether that names the field is not said. */
const timesHalfNamed = (reply, name) => (
  [...withoutMarkdown(reply).matchAll(new RegExp(`(?<![\\p{L}\\p{N}_"'“”‘’])${name}\\\\?["'“”‘’]\\s*:`, 'giu'))].length);

/** With a backslash right before a name as a letter of it: by the known limits of the document it does not count as named then. */
const withoutBackslashed = (text) => text.replace(/\\(?=[\p{L}\p{N}_])/gu, '_');

/** One reading of a text. `isOpen`: something stood in the way of which the document does not say what it is. */
class Row {
  constructor(text, last) { Object.assign(this, { text, last, isOpen: false }); }

  doubt() { this.isOpen = true; }

  /** The name that begins at a place, as { name, end }, or null. */
  nameAt(at) {
    const match = matchAt(NAME, this.text, at);
    if (!match) {
      if (matchAt(WORDS, this.text, at)) this.doubt();
      return null;
    }
    const name = match.slice(1).find((one) => one !== undefined);
    if (!WORD.test(name.replace(/^\\/, '')) || /^\d/.test(name)) this.doubt();
    return { name: name.toLowerCase(), end: NAME.lastIndex };
  }

  /** What stands behind a value: `}`, the comma before the `next` name, the end of the `line`, or null. With its `end`. */
  behind(at) {
    const { text } = this;
    if (matchAt(CLOSED, text, at)) return { how: '}', end: CLOSED.lastIndex };
    const comma = /\s*,/y;
    if (matchAt(comma, text, at) && this.nameAt(comma.lastIndex)) return { how: 'next', end: comma.lastIndex };
    if (matchAt(ONE_TICK, text, at)) this.doubt();
    return matchAt(LINE_ENDS, text, at) ? { how: 'line', end: LINE_ENDS.lastIndex } : null;
  }

  /** The sign that a backslash at a place stands for, as { sign, end }. */
  escapedAt(at) {
    const sign = this.text[at + 1];
    const [, hex] = /^u([\da-f]{4})/i.exec(this.text.slice(at + 1, at + 6)) ?? [];
    if (hex) return { sign: String.fromCharCode(parseInt(hex, 16)), end: at + 6 };
    if (sign === "'" || sign in ESCAPED) return { sign: ESCAPED[sign] ?? sign, end: at + 2 };
    this.doubt(); // no escape of JSON
    return { sign: `\\${sign ?? ''}`, end: at + 2 };
  }

  /** Whether a text ended in the wrong place, by the quotes that it holds. `raw`: as it is written, with its escapes. */
  isMisread(value, raw, kind) {
    const has = (text, doubles = text) => doubles.split('"').length % 2 === 0 || BEHIND_A_QUOTE[kind].test(text);
    const isIt = has(raw.replace(/\\./gs, '')); // an escaped quote ends nothing
    const straight = value.replace(/[“”]/g, '"');
    const isItWithCurly = has(kind === '“”' ? value : straight, straight);
    if (isIt !== has(value) || isItWithCurly !== has(value)) this.doubt(); // whether an escaped or a curly one counts is not said
    return isIt;
  }

  /** A text that begins behind its first quote, as { value, how, end }, or null. */
  textAt(from, kind, isLast) {
    const { text } = this;
    const closed = (value, at, behind) => (this.isMisread(value, text.slice(from, at), kind) ? null : { value, ...behind });
    let value = '';
    let [quotes, hasEscaped] = [0, false]; // of its own kind, inside
    for (let at = from; at < text.length;) {
      if (text[at] === '\\') {
        const { sign, end } = this.escapedAt(at);
        value += sign;
        hasEscaped ||= kind.includes(sign);
        at = end;
        continue;
      }
      if (kind.includes(text[at])) {
        const behind = this.behind(at + 1);
        if (behind && behind.how !== 'line') return closed(value, at, behind);
        if (behind && isLast && this.endsAt(kind, { quotes, hasEscaped })) return closed(value, at, behind);
        quotes += 1;
      }
      if (text[at] < ' ' && !'\n\r\t'.includes(text[at])) this.doubt();
      value += text[at];
      at += 1;
    }
    return null;
  }

  /** Whether the last text may end at this quote without a brace behind it: in double or curly quotes, with none of them inside. */
  endsAt(kind, { quotes, hasEscaped }) {
    if (!['"', '“”'].includes(kind)) return false;
    if (hasEscaped) this.doubt(); // whether the text holds an escaped one is not said
    return quotes === 0;
  }

  valueAt(at, isLast) {
    const quote = /\s*(["'“”‘’])/y;
    const match = matchAt(quote, this.text, at);
    if (match) return this.textAt(quote.lastIndex, KINDS.find((kind) => kind.includes(match[1])), isLast);
    const literal = matchAt(LITERAL, this.text, at);
    const behind = literal && this.behind(LITERAL.lastIndex);
    return behind && (behind.how !== 'line' || isLast) ? { value: JSON.parse(literal[1].toLowerCase()), ...behind } : null;
  }

  /** The fields of the row that begins at a place, as [name, value], or null when anything in it does not fit. It ends at `this.end`. */
  fieldsAt(from) {
    const fields = [];
    for (let at = from; ;) {
      const one = this.nameAt(at);
      const said = one && this.valueAt(one.end, one.name === this.last);
      if (!said) return null;
      fields.push([one.name, said.value]);
      this.end = said.end;
      if (said.how !== 'next') return fields;
      at = said.end;
    }
  }
}

/** Right JSON, also with the slips that never cost an answer, or null. */
function parsed(text) {
  const whole = text.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/gs, (all, string, end) => (
    string ? string.replace(/\\.|[\n\r\t]/gs, (sign) => (sign[0] === '\\' ? sign : JSON.stringify(sign).slice(1, -1))) : end));
  try { return JSON.parse(whole); } catch { return null; }
}

/** Where the object that begins at a place ends, by its braces outside texts, or -1. */
function endOf(text, from) {
  let depth = 0;
  for (const match of text.slice(from).matchAll(/"(?:[^"\\]|\\.)*"|[{}]/gs)) {
    depth += { '{': 1, '}': -1 }[match[0]] ?? 0;
    if (depth === 0) return from + match.index + 1;
  }
  return -1;
}

/** Whether a text or a name ends with another kind of quote than it begins, in a part of which `straight` has no curly ones. */
const hasTwoKinds = (part, straight) => [...straight.matchAll(/"(?:[^"\\]|\\.)*"/gs)].some(({ 0: { length }, index }) => (
  (part[index] === '"') !== (part[index + length - 1] === '"')));

/** The objects in a text that are right JSON and in no other one, as { value, from, end }. Curly quotes do no harm, each with its own. */
function objectsIn(text) {
  const found = [];
  const straight = text.replace(/[“”]/g, '"');
  for (let from = text.indexOf('{'); from >= 0; from = text.indexOf('{', from)) {
    const [plain, curly] = [text, straight].map((one) => endOf(one, from));
    const read = ([one, end]) => {
      const part = one.slice(from, end);
      return end < 0 || hasTwoKinds(text.slice(from, end), part) ? null : { value: parsed(part), from, end };
    };
    const object = [[text, plain], [straight, curly]].map(read).find((one) => one?.value);
    if (object) object.isOpen = object.end !== plain; // a brace in curly quotes: whether that is right JSON is not said
    if (object) found.push(object);
    from = object ? object.end : from + 1;
  }
  return found;
}

/**
 * The objects with a text or a name between two kinds of quotes that are right JSON when every quote is made straight, as
 * { json, from, end }: by the known limits of the document they may be read as that JSON or not.
 */
function straightenedIn(text) {
  const found = [];
  const straight = text.replace(/[“”]/g, '"');
  for (let from = text.indexOf('{'); from >= 0; from = text.indexOf('{', from)) {
    const end = endOf(straight, from);
    const part = straight.slice(from, end);
    const value = end > 0 && hasTwoKinds(text.slice(from, end), part) ? parsed(part) : null;
    if (value) found.push({ json: JSON.stringify(value), from, end });
    from = value ? end : from + 1;
  }
  return found;
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const entriesOf = (object) => Object.entries(object).map(([name, value]) => [name.toLowerCase(), value]);
const isSlot = (value) => value === '[...]' || /^\[[^\][|]+(?:\|[^\][|]+)+\]$/.test(value);

/** Every place where a row may begin: behind a `{`, at the beginning of a line or of a code block. `braces`: those still open there. */
function beginningsIn(text) {
  const [beginnings, braces] = [[], []]; // `braces`: the places of those that are open
  for (const { 0: sign, index } of text.matchAll(/[{}]|```\w*|^|(?<=\n)/g)) {
    if (sign === '}') braces.pop();
    else beginnings.push({ at: index + sign.length, braces: [...braces] });
    if (sign === '{') braces.push(index);
  }
  return beginnings;
}

const A_ROW_IN_BRACES = /\{\s*["'“”‘’]?[\p{L}\p{N}_]+["'“”‘’]?\s*:/u;
/** Whether the document leaves open that a row begins here. */
function isOddPlace(text, { at, braces, last }) {
  const [before, after] = [text.slice(0, at), text.slice(at)];
  const isInSmile = braces.length > 0 && !braces.some((brace) => new Row(text, last).nameAt(brace + 1)); // it opens no object
  const isOnFence = /```\w+$/.test(before) && !/^[ \t]*\r?\n/.test(after); // on the line of a code block, behind its language
  const isAboveValue = !before.endsWith('{') && /^[^:]*:[ \t]*\r?\n/.test(after);
  const hasBraces = !before.endsWith('{') && A_ROW_IN_BRACES.test(after); // a text that holds the beginning of another
  return isInSmile || isOnFence || isAboveValue || hasBraces;
}

/** Whether a colon stands behind the language of a code block, as behind a name. */
const isNamedByFence = (text, at) => /```\w+$/.test(text.slice(0, at)) && /^\s*:/.test(text.slice(at));

/** Whether a row was meant here, and not the words of a line. With a backslash before its first name a line is no row. */
const isRowAt = (text, at) => text[at - 1] === '{' || new Row(text, '').nameAt(at) !== null || /^\s*[\p{L}\p{N}_][\p{L}\p{N}_\\]*\s*:/u.test(text.slice(at));

/** Whether such an object ends inside a text of the row that begins with it: then it is none. */
function isInText(text, { from, end }, last) {
  const row = new Row(text, last);
  return row.fieldsAt(from + 1) !== null && row.end > end;
}
const jsonOf = (mixed) => mixed.map(({ json }) => json).join('\n') || null;
const isIn = (objects, at) => objects.some(({ from, end }) => at > from && at < end);

/**
 * The rows of a text, outside its right objects, as { fields, isOpen }. One below a part that began as a row and is none is in doubt.
 * `mixed`: the objects of straightenedIn(), that hold no row.
 */
function rowsIn(text, { last, objects, mixed }) {
  const rows = [];
  let [isOpen, isBroken] = [false, false];
  for (const { at, braces } of beginningsIn(text).filter((one) => !isIn([...objects, ...mixed], one.at))) {
    const row = new Row(text, last);
    const fields = row.fieldsAt(at);
    const isMeant = isRowAt(text, at);
    isOpen ||= isNamedByFence(text, at) || (isMeant && row.isOpen) || (fields !== null && isOddPlace(text, { at, braces, last }));
    if (fields && !braces.length) rows.push({ fields, isOpen: isBroken || mixed.some(({ from }) => from < at) });
    isBroken ||= isMeant && !fields;
  }
  return { rows, isOpen };
}

/**
 * What a reply to a question with these names, in the order of the question, stands for: { isFirst: true } when it holds right JSON
 * with one of them, so that there is no second reading. Otherwise { json, isOpen }: the same answer as right JSON, or null when
 * nothing may be read. With `isOpen` the document does not settle it. `orElse`: when nothing is read, the right JSON as which it may
 * be read all the same, or null.
 */
export function secondReading(reply, names) {
  let text = withoutMarkdown(reply);
  const asked = (fields) => fields.filter(([name]) => names.includes(name));
  const objects = objectsIn(text).map((object) => ({ ...object, fields: isObject(object.value) ? entriesOf(object.value) : [] }));
  const isTemplate = ({ fields }) => asked(fields).length > 0 && asked(fields).every(([, value]) => isSlot(value));
  const right = objects.filter((object) => asked(object.fields).length && !isTemplate(object));
  if (right.length) return right.some((object) => object.isOpen) ? { json: null, isOpen: true } : { isFirst: true };
  for (const { from, end } of objects.filter(isTemplate)) text = `${text.slice(0, from)}${'#'.repeat(end - from)}${text.slice(end)}`;

  const bracesIn = (part, sign) => part.split(sign).length;
  /** Whether an object before it that is broken may hold it. */
  const isInside = ({ from }, before = text.slice(0, from)) => bracesIn(before, '{') > bracesIn(before, '}') || /\{\s*["'“”]/.test(before);
  const within = objects.filter(({ fields }) => fields.length === 1 && isObject(fields[0][1]))
    .map((object) => ({ fields: entriesOf(object.fields[0][1]), isOpen: isInside(object) }));
  const mixed = straightenedIn(text).filter((object) => !isInText(text, object, names.at(-1)));
  const { rows, isOpen } = rowsIn(text, { last: names.at(-1), objects, mixed });
  const counted = withoutBackslashed(text);
  const isHalf = names.some((name) => timesHalfNamed(counted, name) > 0);
  const timesIn = (name) => timesNamed(counted, name) - timesHalfNamed(counted, name);
  const isAlone = (fields) => names.every((name) => timesIn(name) === fields.filter(([one]) => one === name).length)
    && new Set(asked(fields).map(([name]) => name)).size === asked(fields).length;
  const read = [...within, ...rows].find(({ fields }) => asked(fields).length && isAlone(fields));
  // two rows, and only the later one answers: which of them counts is not said
  const isBelowAnother = rows.length > 0 && !asked(rows[0].fields).length;
  const isDoubtful = Boolean(read && (isHalf || read.isOpen || isBelowAnother));
  const isSwallowed = objects.some((object) => object.isOpen); // it may have ended inside a text of the row, which is then not looked at
  const json = read ? JSON.stringify(Object.fromEntries(read.fields)) : null;
  return { json, isOpen: isOpen || isDoubtful || isSwallowed, orElse: json ? null : jsonOf(mixed) };
}
