// The panel's side of the Workshop frame: messages to the page around it (Kindroid guide, "A screen").
import { ANSWER_MS, RESEND_MS } from './config.js';

/**
 * The list of Kins as the page sent it: from a Kin's chat with that Kin as `current`, from a group chat with only its Kins. When
 * the message does not tell the chat, neither does this: the panel was opened from Apps, or the page sent the list by itself.
 */
function listOf({ kins, current }) {
  const chat = { current: typeof current === 'string' ? current : null, isGroup: Boolean(current && current.group) };
  return {
    kins: kins.filter((kin) => kin && typeof kin.id === 'string')
      .map(({ id, name }) => ({ id, name: typeof name === 'string' && name.trim() ? name.trim() : 'Kin without a name' })),
    ...((chat.current || chat.isGroup) && chat),
  };
}

/** The connection, or null when the panel is not inside Kindroid. `onKins({ kins, current, isGroup })` hears every list of Kins. */
export function connect(win, onKins) {
  const page = win.parent;
  if (!page || page === win) return null;
  const waiting = new Map();
  const opened = `clock-${Date.now()}-`;
  let lastId = 0;
  let askingKins = null;

  win.addEventListener('message', ({ source, data }) => {
    if (source !== page || !data || typeof data !== 'object') return;
    if (data.kin === 'kins') {
      if (data.ok === false || !Array.isArray(data.kins)) return;
      clearInterval(askingKins);
      onKins(listOf(data));
      return;
    }
    const request = waiting.get(data.id);
    if (!request || request.kin !== data.kin || request.path !== data.path || request.name !== data.name) return;
    waiting.delete(data.id);
    request.answer(data);
  });

  const send = (message) => page.postMessage(message, '*');

  return {
    /** Asks for the list of Kins until it comes, for as long as a file is waited for. */
    askKins() {
      clearInterval(askingKins);
      const until = Date.now() + ANSWER_MS;
      askingKins = setInterval(() => (Date.now() < until ? send({ kin: 'kins' }) : clearInterval(askingKins)), RESEND_MS);
      send({ kin: 'kins' });
    },

    /** The text of a file, null when it does not exist yet. Rejects when it could not be read. */
    read: (path) => new Promise((resolve, reject) => {
      const message = { kin: 'files.read', path, id: opened + (lastId += 1) };
      const again = setInterval(() => send(message), RESEND_MS);
      const finish = (data) => {
        clearInterval(again);
        clearTimeout(limit);
        waiting.delete(message.id);
        if (data && data.ok !== false && (data.body === null || typeof data.body === 'string')) resolve(data.body);
        else reject(new Error(`${path} was not read`));
      };
      const limit = setTimeout(finish, ANSWER_MS);
      waiting.set(message.id, { kin: message.kin, path, answer: finish });
      send(message);
    }),

    /** Whether the file was saved. A page that never answers leaves this open: the caller decides how long to wait. */
    write: (path, body) => new Promise((resolve) => {
      const message = { kin: 'files.write', path, body, id: opened + (lastId += 1) };
      waiting.set(message.id, { kin: message.kin, path, answer: (data) => resolve(data.ok !== false) });
      send(message);
    }),

    /** The summary the app's action ends with. It is asked once: a second message would run it twice. */
    act: (name, input) => new Promise((resolve) => {
      const message = { kin: 'action', name, input, id: opened + (lastId += 1) };
      waiting.set(message.id, { kin: message.kin, name, answer: (data) => resolve(data.summary) });
      send(message);
    }),
  };
}
