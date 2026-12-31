# Place and action

Where the Kin is, what it is doing and whether it is asleep, in one message. The message is the owner's (approved 23 December 2026, with the sleep in it 26 December 2026), word for word. It replaces the free sentence that the clock asked at first: a closed JSON avoids replies in the wrong form, and a directive tells the Kin what this message is, because it may arrive in the middle of a scene.

## The message

The name, the time, the saved place and the saved sleep are examples.

```
DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Wednesday, 07:30. Your saved place: bedroom. Your saved sleep: asleep since 23:15, waking up at 07:30.
Where are you now, what are you doing, and are you asleep?
- In a scene: where it is now.
- No scene: you decide, as your routine and the hour make likely.
- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.
- Cannot tell: unknown.
Still in the saved place: answer yes in same_place and copy it.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}
```

- "In same_place", because the message asks for two answers of yes or no, and the yes must not land in `asleep`.
- The first two lines and the time are the directive. It has one home in the communication module, for every question that uses it.
- "You", with the name once: a name alone makes the Kin talk about somebody else, and "you" alone is unclear in a scene with several characters. Not "out of character": the Kin could answer that it is an AI and is nowhere.
- Without a saved place, or after a change without a clear new place, its sentence, the line "Still in the saved place" and the field `same_place` are left out. Without a known name or time zone, that sentence is left out. The sentence about the sleep is there only while a [saved sleep](sleep.md) goes on; what `asleep` does is decided there, and never changes the place.

## What an answer does, `src/core/place/place.js` (pure)

| Answer | What happens |
|---|---|
| nothing saved, a place | saved |
| yes | the saved place stays word for word, confirmed now, whatever stands in `place` |
| yes with an explanation (`yes, still here`) | a yes when `place` is the saved place or unknown, otherwise no clear answer: `yes, just moved to the garden` with another place (see [communication](communication.md)). The action counts in any case |
| no, with a place | the new place replaces it |
| no, without a clear place | the saved one stays, marked as changed, until an answer names a place |
| `same_place` left out altogether, with a place (the owner's decision, 24 Dec 2026) | what the Kin wrote counts: the saved place, apart from capitals, spaces and full stops, is a yes, and another one a no |
| unknown, or no clear answer | the saved one stays, marked as not confirmed |

- Left out means that the reply does not name the field anywhere, also not in a part that is broken or in another spelling: `same place`, `same-place`, `samePlace`. A `same_place` that says unknown, was not filled in or says something else is no clear answer, whatever stands in `place`.

- A `place` that says only `same`, or `same` with words that add nothing (`same place as before`), is the saved place (see [communication](communication.md)). With a no it is saved again from now on: the Kin said that something changed, and named the place that it was in.
- The action changes nearly every time, so it has no "same". An action that is unknown replaces the last one as unknown: an old action is not what the Kin does now.
- Place and action belong to a Kin, as the outfit does. Pause and Stop keep them. Nothing is told to the Kin.
- Texts stay as the Kin wrote them. No word lists.

## Saved, `place.json`

`{ v: 1, places: { kinId: { place, since, checkedAt, status, action, actionAt } } }`, the statuses of the outfit. `place` is null when only the action was ever known. One writer, the run. A damaged one is copied to `place.damaged.json` and starts over.

## In the run

1. This message is now the clock's question, so a send costs no more than before. `src/core/clock/question.js` goes away. The clock's rhythm, failures, waits and records do not change.
2. `place.json` is read when a send is due, before the question. A file that cannot be read never stops a send: then the message goes without a saved place. After the send is saved the file is read again for the answer: a place in it replaces the saved one, without one the saved one stays, marked as not confirmed. A file that still cannot be read is not overwritten, and that answer is lost.
3. Any reply is a send that worked, also one that is not the JSON: then place and action are unknown. `state.json` is saved first, `place.json` after it.
4. After Pause, Stop or another Kin during the question the answer is thrown away, as today.
5. `state.json` keeps the last reply as the Kin wrote it. The panel shows it only when nothing in it could be read, so that the person can see why.
6. Logs and `kin end` never carry a name, a place or an action.

## In the panel

When the last reply says something that `place.json` does not hold after that run has ended, it could not be saved (the owner's decision): "The 10:15 reply could not be saved. This is from 09:45." It is not shown as confirmed. The panel sees it by comparing the last reply in `state.json` with the file; there is no field for it. From the reply alone it cannot tell whether the question held the saved place, so in two rare cases without an action the sentence is wrong until the next send: it is missing when only `same` was written about a place that was not confirmed, and it is there without need when `place.json` came too late for the question and the Kin answers `same_place` all the same.

One card with place and action, between the traffic light's and the outfit's: confirmed and since when, not confirmed, or changed and the new one not known yet; the action with its time. The last reply as text leaves the card of the sends, except when nothing in it could be read.

## To settle with real replies from the owner's Kin

- Does it answer in character all the same, or continue the scene afterwards?
- Does it say yes too easily, because the message holds the place?
- Are the places it decides without a scene believable?
