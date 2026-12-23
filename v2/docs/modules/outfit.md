# Outfit

Same or changed: the app asks whether the Kin still wears the saved outfit, and asks for the outfit only when it changed. The idea, the two texts and the rules in "What an answer does" are the owner's (approved 23 December 2026).

## The questions, `src/core/outfit/question.js`

The communication module puts the last two lines there. The saved outfit is an example.

```
Outfit check (private, not part of your conversation).
Saved outfit: white shirt, jeans, All Star sneakers
Are you still wearing exactly this? Any item added, removed or changed: no.
Replace each [...] with one of its options. Answer only with the JSON on one line.
{"same_outfit":"[yes|no|unknown]"}
```

```
Outfit check (private, not part of your conversation).
What are you wearing right now?
If you wear none, write none.
Replace each [...] with a short text. Answer only with the JSON on one line.
{"clothes":"[...]","shoes":"[...]","accessories":"[...]"}
```

`clothes` is one field, so a dress needs no rule about top and bottom. The saved outfit in question 1 is the three texts with commas between them, without the ones that say none; all three none is "none".

## What an answer does, `src/core/outfit/outfit.js` (pure)

| Situation | Asked | What happens |
|---|---|---|
| Nothing saved for this Kin | question 2 | saved |
| Saved, answer yes | question 1 | stays word for word, confirmed now. Only the panel shows it: nothing is told to the Kin |
| Saved, answer no | question 1, then 2 | the answer to question 2 replaces the whole outfit, never a part |
| Saved, unknown or no clear answer | question 1 | stays, marked as not confirmed; the next send asks again |
| No, but question 2 has no usable answer or no time | question 1, then 2 | stays, marked as changed; the next send goes straight to question 2 |

- Question 2 is usable when `clothes` is known. Shoes or accessories that are unknown are saved as unknown, never filled in from the old outfit.
- Texts stay as the Kin wrote them, in its own language. No word lists and no guessing.
- The outfit belongs to a Kin: another Kin has its own, and the first one's is still there when it is chosen again. Pause and Stop keep it.

## Saved, `outfit.json`

`{ v: 1, outfits: { kinId: { clothes, shoes, accessories, since, checkedAt, status } } }`, `status` one of confirmed, unconfirmed, changed. A file of its own, not part of `scene.json`: a damaged one touches neither the clock nor the notes, it is read only when a send is due, and it has one writer. A damaged one is copied to `outfit.damaged.json` and starts over.

## In the run

1. The clock's send comes first and is saved, exactly as today. The outfit never changes its result, its failures or its rhythm.
2. Then the notes, then the outfit, when that send had a reply and there is time for a question. Otherwise the next send asks.
3. The settings are read again before the outfit is saved: after Pause, Stop or another Kin the answer is thrown away, as the clock does.
4. The outfit's own failures are not tried again in the same run, and never fail the run.
5. Logs and `kin end` never carry an outfit.

Known limits: after a clock reply that took about 70 seconds there is no time for the outfit; a run that is cut off during question 2 loses the "no", and the next send asks question 1 again.

A send now costs two questions, or three after a change. The clock's own question stays until the place module brings its own.

## In the panel

A card under the traffic light's: clothes, shoes and accessories, whether it is confirmed and since when, in words. `outfit.json` is read when the panel opens, and with the readings of the other files from a start that was seen until two minutes after it, not every minute. The foot of the panel says how many questions a day the chosen interval makes.

## To settle with real replies from the owner's Kin

- Does it say yes too easily, because the question holds the outfit?
- Does it answer no and describe the outfit at once?
- Are there replies so slow that the outfit is never asked?
