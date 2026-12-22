# Rebuild, idea for after the clock: same or changed

The owner's idea (22 Dec 2026). A draft: nothing is built, and the templates are not approved. The clock comes first.

1. Nothing saved yet: ask what the Kin is wearing (question 2) and save the answer.
2. Something saved: ask question 1, "still the same outfit?", with the saved outfit in the question.
3. Yes: the saved outfit stays, word for word. The owner's example then says it back: "Name, you are wearing a white shirt, jeans and All Star shoes." Open: said to the Kin, or only shown in the panel?
4. No: ask question 2. The answer replaces the whole outfit, never a part of it.
5. No clear yes or no: the saved outfit stays, marked as not confirmed, and the next send asks again.

To settle with real replies from the owner's Kin:

- Does the Kin say yes too easily when the question contains the outfit?
- Does it answer no and describe the outfit at once? Then question 2 is not needed that time.
- Two slow replies may not fit in one run. Question 2 then waits for the next start.
- Place could work the same way. What the Kin is doing changes nearly every time, so it is probably better asked directly.

## Templates (draft)

The owner's decision: English, a closed prompt, and the Kin only completes a JSON. As in KiStates, no angle brackets: Kindroid removes the text between them. The saved outfit is an example.

Question 1 (287 characters with the example):

```
Outfit check (private, not part of your conversation).
Saved outfit: white shirt, jeans, All Star sneakers
Are you still wearing exactly this? Any item added, removed or changed: no.
Replace [...] with one option. Answer only with the JSON on one line.
{"same_outfit":"[yes|no|unknown]"}
```

Question 2 (239 characters):

```
Outfit check (private, not part of your conversation).
What are you wearing right now?
Replace each [...] with a short list of items, or none. Answer only with the JSON on one line.
{"clothes":"[...]","shoes":"[...]","accessories":"[...]"}
```

- `clothes` is one field, so a dress needs no rule about top and bottom. `shoes` and `accessories` are asked by name, so taking them off is an answer (`none`) and not a silence.
- An answer that is not this JSON, or has another value, counts as `unknown`: nothing saved is changed.
- The values are kept as the Kin wrote them, in whatever language it used.
