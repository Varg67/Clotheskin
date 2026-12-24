# Connection

The traffic light and the two tests. A contract to build after the split of the clock, before the outfit. Sources: the official Workshop guide and what the clock already saves.

## What it is, and what it is not

It shows how the connection is. It decides nothing: when to send, when to try again and the [safety lock](clock.md#the-safety-lock-the-owners-decision) stay with the clock. The light is told whether the lock holds and never works it out by itself, so the two cannot disagree. The app runs at Kindroid, so there are two connections, and the panel shows them apart:

- **The panel's:** this phone to Kindroid. When it is lost, the sends go on.
- **The app's:** Kindroid to the Kin, known from the last sends.

## The light, `src/core/connection/light.js` (pure)

| Light | When |
|---|---|
| green | the panel's last read was quick and the last send worked |
| yellow | a slow read or a slow reply, a failure that has not locked the app, a start that never came, a damaged record, or a change that was not saved |
| red | the panel cannot read, the Kin is not attached now, or the app is locked |
| none | nothing is known yet, or nothing was sent since a Stop |

- What comes first: the panel cannot read; the lock; the Kin is not attached; then the yellow ones: a choice that was not saved, a damaged record, a start that never came, the last send, a slow read. A locked app is red whatever else is wrong with it. Its title is "Safety pause", and the [sentence](clock.md#the-safety-lock-the-owners-decision) tells what is.
- A choice that was not saved: "Kindroid answers this panel, but did not save a choice." It need not be the last one.
- The panel's own trouble never locks: offline, slow, a choice that was not saved, a start that never came. The sentence says that the app goes on without the panel.
- A Kin that was attached again while the lock holds: still red, and the sentence says that it is attached again and when the next try is.
- Paused or stopped: no light, whatever the record says.
- Each light has a sentence, never colour alone, and says when the next try is.
- The panel cannot tell maintenance from an update of the model, nor a deleted Kin from a detached one. The sentences name both.
- The limits between quick and slow are in `config.js`. They are guesses until the real app has given numbers.

## Numbers

- **Ping:** how long the panel's own reads take. It measures the reads that happen anyway, once a minute, and makes none of its own. The first send of a message is timed, also when it is repeated.
- **Reply time:** `ms` of the last send. During a send: the seconds so far, and the usual time of the last sends. Never a promise of the time that is left.

## Two tests, and the owner's choice of which to run

| Test | What it does | Cost |
|---|---|---|
| Connection | Three small reads one after another: the middle time, or that it failed | a few reads |
| Kin | Asks the Kin one short closed question outside the chat, and measures the whole way | a run and a question |

- The Kin test is an action of the app with `by: ["user"]`, so the Kin never sees or uses it. The panel cannot ask with `--no-chat` itself.
- It asks `{"ready":"[yes|no]"}` through the communication module; either answer is a reply as asked. (With `[yes]` alone, a Kin that copies the line would look as if it had not answered.) Any reply proves the way; one that is not the JSON is a yellow light.
- It never touches `state.json`: no send, no failure, no change of the rhythm. A good test does not end the lock, and a bad one does not begin it. The result goes back to the panel as the action's `summary` and is not saved.
- It works when the app is paused or stopped, for the selected Kin.
- One run at a time: Kindroid **skips** a scheduled start while a test runs. A start comes up to two minutes after its quarter hour. So the button waits from two minutes before a quarter hour until that start was seen, or until three minutes after it (one of them a margin, because a phone's clock can be fast), and the whole test takes at most one minute. A test right after a start waits for that run.
- The connection test may run beside a Kin test; a Kin test waits for the connection test. The result names the Kin that was asked, when the panel knows its name. Its words are made when the test ends and never change after that: it tells what was, and the status tells what is and what to do. A Kin that was missing then: "11:05, Isa: Failed. The Kin was not attached to the app." The button shows that it is busy, and gives up after three and a half minutes without an answer: the test may first wait for a run of the clock. A summary that is not the JSON means that the test was not done.
- The Kin may see this app's latest answer, as it may with every question. The cost is said near the button.

## Parts

- `src/core/connection/config.js`: the limits of quick and slow, the action's name, the times before a start.
- `src/core/connection/light.js`: `lightOf(facts)`, `{ light, reason }`. A module does not use another, so the clock's facts come in as plain values: `{ panel: { ms, ok } | null, isRunning, isAttached, saveFailed, isDamaged, isStartMissing, isLocked, lastSend: { ok, ms, problem } | null }`. The panel brings them together.
- `src/core/connection/question.js`: the closed question of the test.
- `run/test-kin.js`: the action, chosen in `main.js` by the JSON on stdin. Its `summary` is one line of JSON for the panel: `{ "result", "ms", "ready" }`.
- The panel: one new file for the light and one for the tests, each with its own part of the screen.

## To prove

The 28 stories in [the guide](../guides/cenarios-conexao.md), and:

A test never delays or replaces a send; both tests with a lost connection, a slow reply, a detached Kin, a refused action and a closed panel; the light for every problem of the clock; the panel offline while the app goes on; readable without colour.

## Only the real app can tell

Which error an update of the model gives, normal times for a ping and a reply, and what a test costs.
