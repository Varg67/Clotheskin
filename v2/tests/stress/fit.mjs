// Whether everything on the panel can be read and hit, on any screen and with letters of any size.
const TOUCH = 44; // the smallest side of what a finger must hit, in points
const WORD = 12; // letters: a longer word may go over two lines
export const BIG_TEXT = '200%';

/** Makes the letters of the whole page so large. */
export const enlarge = ({ frame }, size) => (
  frame.evaluate((value) => { globalThis.document.documentElement.style.fontSize = value; }, size));

/** The texts on the page that are cut off or on top of each other, as { count, found }. */
export const checkTexts = ({ frame }) => frame.evaluate((longest) => {
  const { document, innerWidth, NodeFilter } = globalThis;
  const found = [];
  const boxes = [];
  const areOver = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom && a.bottom > b.top;
  /** The first short word of a text that is broken over two lines. */
  const brokenWord = (node, range) => [...node.textContent.matchAll(/\S+/g)].find(({ 0: text, index }) => {
    range.setStart(node, index);
    range.setEnd(node, index + text.length);
    return text.length <= longest && new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1;
  });
  const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!node.textContent.trim() || element.closest('[hidden], .dial, select')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, right } = range.getBoundingClientRect();
    if (left < -1 || right > innerWidth + 1) found.push(`"${node.textContent}" goes over the edge`);
    const { left: from, right: to } = element.getBoundingClientRect();
    if (left < from - 1 || right > to + 1) found.push(`"${node.textContent}" does not fit its box`);
    const broken = brokenWord(node, range);
    if (broken) found.push(`"${broken[0]}" is broken over two lines`);
    range.selectNodeContents(node);
    // Line by line, because the next text may begin where this one ends. Letters are lower than their line.
    const lines = [...range.getClientRects()].map((line) => (
      { left: line.left, right: line.right, top: line.y + line.height * 0.2, bottom: line.y + line.height * 0.8 }));
    const below = boxes.filter((box) => box.lines.some((other) => lines.some((line) => areOver(line, other))));
    found.push(...below.map(({ text }) => `"${node.textContent}" is on top of "${text}"`));
    boxes.push({ text: node.textContent, lines });
  }
  return { count: boxes.length, found };
}, WORD);

/** What else is wrong with the page, and its colour: too wide, too small to hit, or moving. */
export const checkPage = ({ frame }) => frame.evaluate((smallest) => {
  const { document, innerWidth } = globalThis;
  const found = [];
  if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
  for (const element of document.querySelectorAll('button, select, input')) {
    const { width, height } = element.getBoundingClientRect();
    if (!element.closest('[hidden]') && Math.min(width, height) < smallest) found.push(`#${element.id} is ${width} by ${height}`);
  }
  for (const list of document.querySelectorAll('select:not([hidden])')) {
    if (list.value) continue; // a name may be cut off, a sentence may not
    const alone = list.cloneNode();
    alone.append(new globalThis.Option(list.selectedOptions[0].text));
    Object.assign(alone.style, { position: 'absolute', width: 'max-content', maxWidth: 'none' });
    list.after(alone); // as wide as the sentence needs
    const missing = alone.getBoundingClientRect().width - list.getBoundingClientRect().width;
    alone.remove();
    if (missing > 0.5) found.push(`"${list.selectedOptions[0].text}" does not fit its list by ${missing.toFixed(1)}`);
  }
  if (document.getAnimations().length) found.push('something moves');
  return { found, colour: globalThis.getComputedStyle(document.body).backgroundColor };
}, TOUCH);
