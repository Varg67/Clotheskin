# Connection

The traffic light and the two tests. A contract to build after the split of the clock, before the outfit. Sources: the official Workshop guide and what the clock already saves.

## What it is, and what it is not

It shows how the connection is. It decides nothing: when to send and when to try again stay with the clock. The app runs at Kindroid, so there are two connections, and the panel shows them apart:

- **The panel's:** this phone to Kindroid. When it is lost, the sends go on.
- **The app's:** Kindroid to the Kin, known from the last sends.

## The light, `src/core/connection/light.js` (pure)

| Light | When |
|---|---|
| green | the panel's last read was quick and the last send worked |
| yellow | a slow read or a slow reply, or a failure that the clock is about to try again |
| red | the panel cannot read, the Kin is not attached, no permission, or three failures in a row |
| none | nothing is known yet, or nothing was sent since a Stop |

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
- It asks `{"ready":"[yes]"}` through the communication module. Any reply proves the way; one that is not the JSON is a yellow light.
- It never touches `state.json`: no send, no failure, no change of the rhythm. The result goes back to the panel as the action's `summary` and is not saved.
- It works when the app is paused or stopped, for the selected Kin.
- One run at a time: Kindroid **skips** a scheduled start while a test runs. So the button waits when a start is less than two minutes away, and the question's time limit is one minute. A test right after a start waits for that run.
- One test at a time. The button shows that it is busy, and gives up after two minutes without an answer.

## Parts

- `src/core/connection/config.js`: the limits of quick and slow, how many failures make red, the action's name, the times before a start.
- `src/core/connection/light.js`: `lightOf(facts)`, `{ light, reason }`. A module does not use another, so the clock's facts come in as plain values: `{ panel: { ms, ok } | null, isRunning, isAttached, lastSend: { ok, ms, problem } | null, failures, retryAt }`. The panel brings them together.
- `src/core/connection/question.js`: the closed question of the test.
- `run/test-kin.js`: the action, chosen in `main.js` by the JSON on stdin. Its `summary` is one line of JSON for the panel: `{ "result", "ms", "ready" }`.
- The panel: one new file for the light and one for the tests, each with its own part of the screen.

## To prove

A test never delays or replaces a send; both tests with a lost connection, a slow reply, a detached Kin, a refused action and a closed panel; the light for every problem of the clock; the panel offline while the app goes on; readable without colour.

## Only the real app can tell

Which error an update of the model gives, normal times for a ping and a reply, and what a test costs.
