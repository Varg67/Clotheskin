# Communication

The contract of the module. Sources: Kindroid's Workshop guide (the one of 28 Dec 2026; tell: lines 136-151, ask: 152-159), the official `kin.mjs`, and KiStates (`src/core/communication/`, `needsTells.js`, `needsCommunication.js`).

## Two directions

- **Ask** (`kin ask`): the app asks, the Kin answers, only the app sees the answer. Up to 8,000 characters. This is where the closed JSON prompts go. An ask has no key.
- **Tell** (`kin tell`): the app gives the Kin a fact. Up to 1,000 characters, and short. The app tells only what is new. Nothing comes back but that it was accepted. A tell can have a key. The Kin hears it in group chats and calls too, and may speak of it. What the Kin is shown costs credits, so a note that is in place may cost too; the guide does not say how much.
- **Notes share space with those of other apps.** When it is tight, "each app generally gets a chance to share one recent note before any gets extras", and "even a live note can be left out". The app cannot see it when that happens. So each note is useful on its own, and one fact never goes under two keys.

## What a key does

A key is the label of a drawer that holds one fact.

- Same key, new text: the new fact replaces the old one. Without a key both stay.
- `--ttl` says how many hours it lasts: 24 by default, at most 168.
- `--key name --ttl 0`: the fact is taken back at once.
- At most 40 characters: letters, digits, `.`, `-`, `_`. The mock does not check this, so the app must.
- Sending the same key again after a lost connection should leave one fact, not two.

KiStates uses one key per subject (`needs.energy`) and a second one for a passing event (`needs.energy.event`), so both can be in place. It saves "may have been sent" before each tell, sends nothing while the same text is in place, renews before the end, and takes back what is no longer true.

## Asking, `src/core/communication/ask.js` (pure)

- `closedPrompt({ title, lines, fields })`: the English text of a question. `fields` maps a name to its options (`['yes', 'no', 'unknown']`) or to `TEXT`. It ends with the rule ("Replace each [...] ... Answer only with the JSON on one line.") and the template, one line of JSON. No angle brackets anywhere: Kindroid removes what is between them (seen in practice, not in the guide). A saved text that goes into a question is put on one line, without brackets and without quotes that would break the template.
- `readAnswer(reply, fields)`: one value per field, `null` when it is unknown. It finds the JSON in a reply with words or a code block around it, and passes over a repeated template. One pair of brackets around a whole value is left from the template and goes away, also with a full stop after it: `[my bedroom]` and `[my bedroom].` are my bedroom. A field counts in any capitals and with the backslash that Markdown puts before an underscore (`Place`, `same\_place`). That backslash goes away inside a text too, for it would cost the whole reply: it is not valid JSON. A text is kept as the Kin wrote it, trimmed and at most 300 characters. A longer one ends after the last whole word for which, with a `…` right behind it, there is room in the 300; spaces before the `…` go away. When the first word alone is too long, 299 characters and the `…` are kept. A line break parts words too, and a character is one code point, so none is cut in two. A missing, extra, nested or unfilled field never makes another field wrong.
- **Options** are matched without case, surrounding spaces and a full stop at the end (`No.`), and `true`, `false` as yes and no. What follows the option after a comma, a parenthesis or a dash is an explanation and does no harm: `no, just resting`, `yes (deeply)`, `Yes - in bed`. A hyphen is a dash only with a space beside it, so `no-one` says nothing. When another option stands in the explanation as a word, nothing is clear: `yes, no longer awake`, `yes, no, unknown`. The same one again is no doubt: `no, no longer there`, `yes, yes I am`. `true` and `false` count as yes and no there too, so `yes, false` is not clear. Words joined by a hyphen are one word. Nothing else is guessed: `yes sleeping`, `not sure` and `sim` are no clear answer.
- **A yes with an explanation**, for `same_place` and `same_outfit` only: the explanation may take the yes back (`yes, but I took off my shoes`), and the app does not read its words. So it is a yes only when no text written beside it differs from what is saved in that field, apart from capitals, spaces and full stops. Otherwise it is no clear answer. A field that is unknown, on either side, is no difference. Signs without a word (`yes,`) are no explanation. A yes alone always counts (the owner's decision, 22 Dec 2026), a no needs no such check, and `asleep` has nothing to compare. When a reply gives the field twice, once with an explanation and once without, it has one.
- `same` as the whole text of a field, apart from capitals, spaces and full stops, stands for what is saved in that field, where the question held it: the place and the four parts of the outfit. It is put in its place before anything is decided, so the word itself is never saved there. When nothing is saved in that field, or the question went without it, it is unknown.
- No word lists and no reading of free sentences.

## A reply that is not quite JSON, `src/core/communication/json.js` (pure)

Finding the JSON in a reply has a file of its own. Beside the slips that never cost the answer (a real line break or tab in a text, a comma after the last field, curly quotes, the backslash before an underscore), there is a second reading for a Kin that writes the form wrong (the owner's decision, 27 Dec 2026). It is all or nothing, so that the app never guesses:

- **It is only the second.** When the reply holds an object that is right JSON and names one of the asked fields, nothing of this applies, and the reply is read exactly as without it: a broken part beside it with names in double or curly quotes makes those fields unclear, and one in another form is passed over. A template that was only repeated is no such object.
- **What it reads** is one row of `name: value`, with a comma between them. A name stands in double, single or curly quotes, or in none. A value is a text in quotes, the same kind at both ends, or `true`, `false` or `null` without them, in any capitals. Names that were not asked are passed over. When anything in the row does not fit, nothing of the reply is read.
- **A text ends** at a quote of its kind that has the next `, name:` behind it, or the end of the row. Every other quote belongs to the text: `"reading "Dune" on the sofa"`, `'Isa's room'`. What JSON escapes is read as in JSON, and `\'` is an apostrophe. Two signs of a comma, a colon or a quote that is missing, and then nothing of the reply is read: the text, in quotes of any kind, holds an odd number of double quotes, or a quote of its own kind that has a colon before it, or that is followed by a comma, by a colon, or by a word with a colon, all with or without spaces between (`sofa" "mood":"ok`, `sofa","mood" "ok`, `sofa" mood: "ok`, `sofa"x, mood:"ok`). So `"reading "Dune", on the sofa"` and `"a sign that says: "open""` are not read either.
- **The row begins** after a `{` that stands in no other object, with anything before that, or without one at the beginning of a line or of a code block, when no `{` before it is still open. **It ends** at a `}`, with anything behind it. Without one, the reply may have been cut off. So it is read only when its last field is the last one of the question, its value is `true`, `false`, `null` or a closed text in double quotes, straight or curly, that holds no other quote of its kind, no comma follows, and the line, the code block or the reply ends there.
- **An answer inside another object**, `{"answer":{...}}`: read when it is right JSON, the outer object has that one field alone, and it is one level deep.
- **An asked field that is named anywhere else** with a colon, also only once, in a text or outside the row, or twice in the row: nothing is read.

Known limits: a text or a name that opens with a curly quote and closes with a straight one, or the other way round, usually costs the reply, and the app asks again. The first reading may still read it when every quote made straight gives right JSON, as with two such texts, or with an escaped quotation in another text. Both are right then: nothing, or exactly what the Kin wrote. A reply that is right JSON as it stands is read as JSON has it, also when the curly quotes in it look like the ends of texts: `{"place":"sofa”, “action”: “rest","asleep":"no"}` gives one long place and no action. Also a list, loose lines (`place: sofa`), texts without quotes, a comment between the fields, two slips in one that this does not name (single quotes inside another object, or without the last brace), and an hour alone without JSON are still not read. A text in single quotes that holds `', name:` ends there, and a reply that is cut off right behind a quote inside its very last text is taken for a whole one. A quote in a text with a `}` behind it is an end of the row too, so there a single wrong sign cuts the text short: `{'asleep':'yes','place':'Isa'}s room'}` gives the place `Isa`. A right JSON object with a stray `"}` in a text ends there in the same way, as it always did. A reply inside another object, with curly quotes and an escaped quotation in a text, is not read: `{"answer":{"action":“reading \"Dune\" now”}}`. A name right behind a backslash that is no part of it (`\place: "home"`) does not count as named, so the same field in a row below it is read. A name that has lost its first quote does not count as named, so a reply that begins with such a piece and then says the field again is read: `place": "sofa",` and below it `"place":"garden","asleep":"yes"}` gives `garden`. With two signs wrong at once, one in the place of another, or two texts side by side (`"sofa" "mine"`), a wrong text is still possible. When the question went without `same_place` and the Kin names it all the same in a badly written reply, the panel may show the reply as not read although the run read it. A reply that tells of something else in the form of the app, as in `{"memory of last year":{"place":"Paris"}}`, is taken for the Kin's own answer. A reply that is cut off is read when the last field of the question came first in it: the value is what the Kin wrote, and the other fields stay unknown. The rare sentence "could not be saved" without need, a limit of [the place](place.md), can also follow a badly written reply. The app asks again at its next time, and the panel shows a reply in which nothing could be read.

## Telling, `src/core/communication/notes.js` (pure)

- `KEYS`: `clotheskin.sleep` and `clotheskin.dream`, nothing else (the owner's decision).
- `planNotes(wanted, told, now, unknown)`: what to do now, takebacks first. `wanted` is `{ key: { text, hours } }`, `unknown` the keys of which nobody knows whether they are wanted.
  - The same text still in place: nothing. The guide says to avoid repeating a note, so there is no renewal before the end.
  - Another text, or one of which the outcome is not known: tell. The key makes that safe.
  - In place, or perhaps in place, but no longer wanted: take back. Ended: only forgotten.
  - Nobody knows whether it is wanted, because the module failed: it stays until its end, and is only forgotten then.
  - An end that is more than 1 hour later than the wanted hours allow from now was written by a clock that was ahead. It is not believed: a wanted note is told again. What counts are the hours wanted now, for those of the call are not saved. An end that is wrong by less stays believed, and the Kin goes without the note for so long.
- Text at most 1,000 characters on one line, hours above 0 up to 168. Outside that it is a mistake of the calling module: `planNotes` throws, and a run refuses that note alone and says so in the log. What was told under that key before stays until its end. The characters `"`, `<`, `>`, `[`, `]`, `{` and `}` in a text are replaced, as in a question.
- A module changes its text rarely. Nothing here limits how often: a text that differs at every start would be 96 tells a day.

## How a module gives its notes

`main.js` gives `runProgram` a function as its second argument, `wantedNotes`. It returns `{ key: { text, hours } }` with all that the Kin should know now: a key that is not there is taken back. Nothing wanted is `{}`.

- It is called with `{ kinId, now }` and what `run/` read for it, once in a start and before the question, only for the chosen Kin and only while the app is running. It must answer at once.
- When it fails (it throws, or gives anything else than such an object, a promise too), nobody knows what it wants. The log says so, nothing new is told, and what the Kin was told stays until its end. A Stop, or another Kin, takes it back all the same.
- It is called before what follows a send (`afterSend`), so what a module learns there reaches the Kin one start later.
- The hours must cover the whole time that the fact should hold, with some to spare: nothing is renewed before its end, so a note that ends too early leaves a gap of up to one start. Taking it back is what ends it on time.

## In the run, `run/ask-kin.js`, `run/wanted-notes.js`, `run/scene.js`, `run/take-back.js` and `run/sync-notes.js`

- `ask(...)` for a closed prompt, with the clock's time limits, second try and problems. A reply without a usable JSON is not a failed send: all its fields are unknown.
- **The order of a start with a send** (the owner's decision): take back, ask the clock's question, tell what is new, ask about the outfit or the hour of waking up. So the Kin does not answer by a note that is not wanted any more. Before the question only the chosen Kin's notes are taken back. A note whose text changed under the same key is not taken back: until the new text is told, after the question, the old one is there. A module that cannot have that uses another key, or leaves the note out.
- **A note delays a send only when there is something to take back, and by at most 8 seconds in all**, with every read, save and call for it. After that, or when the take-back fails, the question goes out all the same. The Kin then has up to so much less time for its reply. No call for a note begins with no time left. A take-back that failed is tried again after the usual waits, not in the same start. Known limit: the wait counts from the quarter hour of the start, so a take-back that fails in the last seconds of one is tried once more in that start, and the next wait is then longer. A damaged `scene.json` is dealt with after the question.
- With nothing to take back, the question goes out when it would without notes.
- Notes are saved in `scene.json` as `told: { kinId: { key: { text, until, sure } } }`, per Kin so that another Kin's note is never forgotten, with `sure: false` before the call and `true` after Kindroid accepted it. `until` counts from after the call at the latest, so a note is never forgotten too early.
- Every start takes back what a Stop or a change of Kin left behind, for the Kin that was told, also when nothing is due. After a Pause the notes stay until they end.
- A note that fails never fails a send. It is tried again after 15, 30 and then 60 minutes; another text starts without a wait. The refusal is saved with the note as `failed: { do, times, at }`. A bad note is refused alone. A new note is told only after the question of a send that is due, and waits when time is short.
- `scene.json`: `{ v: 1, told }`. The outfit has a file of its own. A damaged one is copied to `scene.damaged.json` and starts over with both keys of the selected Kin as perhaps in place; the clock goes on. Known limit: a file that is lost altogether, or damaged just before a change of Kin, leaves a note until it ends.
- Nothing is told or taken back while a file of the choices is damaged, while `state.json` cannot be read or saved, or in a start that has no time left after the Kin's reply (some 65 s).
- Logs and `kin end` never carry a note's text.

[Sleep](sleep.md) tells one note, after the Kin woke up. The [dream](dream.md) tells one too, after a long sleep. The two are made apart, so a mistake in one costs the other nothing. What any module may do is proven with tests that play one: [the stories](../guides/cenarios-comunicacao.md).

## What must not happen

A tell is seen by the Kin in the next ask, with `--no-chat` too. If the app tells "you wear a white shirt" and then asks "still the same outfit?", the Kin can answer yes because of the app and not because of the chat. So what is asked with yes or no should not also be told. The same goes for the clock's question while a sleep note is in place: the answer may only repeat the note.

## Only the real Kindroid can prove

How strongly the Kin follows a fact, and whether two apps with the same key disturb each other (the names start with `clotheskin.` for that reason). The guide does not say either: whether a key is separate for each Kin, whether telling again starts the time again, and what answers a take-back of a key that is not there or a note to a Kin that is not attached. If Kindroid refuses such a take-back, the app tries it again, spaced, until the note would have ended.
