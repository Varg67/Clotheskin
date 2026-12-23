# Place

Where the Kin is. The message is the owner's (approved 23 December 2026), word for word. It replaces the free sentence that the clock asks today: a closed JSON avoids replies in the wrong form, and a directive tells the Kin what this message is, because it may arrive in the middle of a scene. Nothing is built yet: the action is decided first, since both belong to the same send.

## The message

The name, the time and the saved place are examples.

```
DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Tuesday, 14:30. Your saved place: kitchen.
Where are you now?
- In a scene: where it is now.
- No scene: you decide, as your routine and the hour make likely.
- Cannot tell: unknown.
Still in the saved place: answer yes and copy it.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"same_place":"[yes|no|unknown]","place":"[...]"}
```

- The first two lines and the time are the directive. It has one home in the communication module, for every question that uses it.
- "You", with the name once: a name alone makes the Kin talk about somebody else, and "you" alone is unclear in a scene with several characters. Not "out of character": the Kin could answer that it is an AI and is nowhere.
- Without a saved place, its sentence, the line "Still in the saved place" and the field `same_place` are left out. Without a known name or time zone, that sentence is left out.

## What an answer does

| Answer | What happens |
|---|---|
| nothing saved, a place | saved |
| yes | the saved place stays word for word, confirmed now, whatever stands in `place` |
| no, with a place | the new place replaces it |
| no, without a clear place | the saved one stays, marked as changed |
| unknown, or no clear answer | the saved one stays, marked as not confirmed |

A place belongs to a Kin, as the outfit does. Nothing is told to the Kin.

## To settle with real replies from the owner's Kin

- Does it answer in character all the same, or continue the scene afterwards?
- Does it say yes too easily, because the message holds the place?
- Are the places it decides without a scene believable?
