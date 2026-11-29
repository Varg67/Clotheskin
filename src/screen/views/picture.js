// The picture of the look: a picture of the Kin in the outfit on its card, alone, with the person or with another of
// the app's Kins (Kindroid's kin picture). Made only when the person presses the button: it is paid from their
// selfie allowance, and a picture with others may use more.
import { h } from '../dom.js';
import { icon, spinner } from '../icons.js';
import { pictureStatusText } from '../texts.js';
import { ME, PICTURE_MAX_WITH, pendingJob } from '../../core/picture.js';

const HELP = 'Clotheskin can ask Kindroid for a picture of your Kin in the outfit on the card, alone, with you or with another of its Kins. It uses your selfie credits (a picture with others may use more), and only when you press the button. Only the last picture is kept, until you delete it or make a new one.';

/** A "With …" choice; once two are chosen, the others wait (three people in all at most). */
function companion(v, { id, label }) {
  const chosen = v.S.pictureWith.includes(id);
  const full = !chosen && v.S.pictureWith.length >= PICTURE_MAX_WITH;
  return h('label', { class: `check${full ? ' off' : ''}` },
    h('input', { type: 'checkbox', 'data-key': `with-${id}`, checked: chosen || undefined, disabled: full || undefined,
      onChange: (ev) => v.store.togglePictureWith(id, ev.target.checked) }),
    h('span', {}, label));
}

/** The person's name, so the picture puts them in their place (optional: "the person" without it). */
function nameField(v) {
  const save = (ev) => { if ((ev.target.value || '').trim() !== (v.S.settings.pictureName || '')) v.store.saveSettings({ pictureName: ev.target.value }); };
  return [
    h('label', { class: 'label', for: 'picture-name' }, 'Your name in the picture (optional)'),
    h('input', { id: 'picture-name', class: 'text-input', 'data-key': 'picture-name', type: 'text', maxlength: 40, autocomplete: 'off',
      value: v.S.settings.pictureName || '', onChange: save, onKeydown: (ev) => { if (ev.key === 'Enter') save(ev); } }),
  ];
}

/** The button: Make a picture, Make a new picture, or (while one is being made) Check the picture. */
function makeButton(v, { entry, busy, making }) {
  const picture = entry.picture;
  const idle = making ? 'Check the picture' : picture && picture.path ? 'Make a new picture' : 'Make a picture';
  const label = busy === 'picture' ? [spinner(), making ? 'Checking the picture…' : 'Making the picture…'] : [icon('refresh', { size: 16 }), idle];
  return h('button', { type: 'button', class: 'btn small primary', 'data-key': 'make-picture', 'aria-busy': String(busy === 'picture'),
    disabled: Boolean(busy) || !entry.reading || undefined, onClick: () => v.store.update('picture') }, label);
}

/** Delete picture (or Clear, for a picture that could not be made). */
function forgetButton(v, picture, busy) {
  if (!picture || (!picture.path && !picture.error) || busy) return null;
  return h('button', { type: 'button', class: 'link-btn', 'data-key': 'forget-picture', onClick: () => v.store.update('forget-picture') },
    picture.path ? 'Delete picture' : 'Clear');
}

/** Who goes in the picture with the Kin: the person, and the app's other Kins. */
function companions(v, kin) {
  const others = v.store.known().filter((k) => k.id !== kin.id);
  return [
    h('div', { role: 'group', 'aria-label': 'Who is in the picture' },
      companion(v, { id: ME, label: 'With me' }),
      ...others.map((k) => companion(v, { id: k.id, label: `With ${k.name}` }))),
    v.S.pictureWith.includes(ME) ? nameField(v) : null,
  ];
}

export function renderPicture(v) {
  const kin = v.store.selectedKin();
  if (!kin) return null;
  const entry = v.store.entryOf(kin.id);
  const picture = entry.picture;
  const busy = v.S.busy[kin.id];
  const url = picture && picture.path ? v.ui.pictureUrl(picture.path) : null;
  const note = v.S.pictureNote && v.S.pictureNote.kinId === kin.id ? v.S.pictureNote.text : null;
  const status = pictureStatusText(picture, v.now);
  return h('section', { class: 'card dreams', 'aria-labelledby': 'picture-title' },
    h('div', { class: 'card-body' },
      h('h2', { class: 'section-title', id: 'picture-title' }, 'Picture of this look'),
      h('p', { class: 'help' }, HELP),
      url ? h('img', { class: 'look-picture', src: url, alt: `${kin.name} in the look on the card`, 'data-testid': 'picture' }) : null,
      status ? h('p', { class: 'help', role: 'status', 'data-testid': 'picture-status' }, status) : null,
      companions(v, kin),
      h('div', { class: 'picture-actions' }, makeButton(v, { entry, busy, making: Boolean(pendingJob(picture, v.now)) }), forgetButton(v, picture, busy)),
      entry.reading ? null : h('p', { class: 'help' }, 'Press Update status first: the picture shows the outfit on the card.'),
      note ? h('p', { class: 'help', 'data-testid': 'picture-note' }, note) : null));
}
