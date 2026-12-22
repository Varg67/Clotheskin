// The traffic light on the page, with the numbers of the two connections. What it decides with is in view.js.
import { lightOf } from '../core/connection/light.js';
import { lightText, pingLine, replyLine } from './connection-texts.js';
import { $, setText } from './draw.js';
import { factsOf } from './view.js';

export function drawLight(view) {
  const facts = factsOf(view);
  const { light, reason } = lightOf(facts);
  const [title, sentence] = lightText(reason, facts, view);
  $('light').dataset.light = light;
  setText('light-title', title); // the only part that is read aloud by itself, so only when it changes
  setText('light-sentence', sentence);
  const lines = { ping: pingLine(view), 'reply-time': replyLine(view, facts) };
  Object.entries(lines).forEach(([id, [value, note]]) => {
    setText(id, value);
    setText(`${id}-note`, note);
  });
}
