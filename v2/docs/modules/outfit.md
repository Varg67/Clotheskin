# Outfit

What the Kin wears, in one message: whether it is still the saved outfit, and what it is now. The message is the owner's (approved 23 December 2026), word for word. It replaces the two questions of the same day.

## The message, `src/core/outfit/question.js`

The name, the time and the saved outfit are examples.

```
DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Tuesday, 14:30. Your saved outfit: white shirt, jeans, All Star sneakers.
What are you wearing now?
- In a scene: what you are wearing in it now.
- No scene: you decide, as your routine and the hour make likely.
- Cannot tell: unknown.
- If you wear none, write none.
- One piece covering both, like a dress: write it in upper, and write one piece in lower.
Still exactly the saved outfit: answer yes and copy it. Any item added, removed or changed: no.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"same_outfit":"[yes|no|unknown]","upper":"[...]","lower":"[...]","shoes":"[...]","accessories":"[...]"}
```

- The directive and the time are those of [place](place.md), from the communication module.
- The saved outfit is its parts with commas between them, without the ones that say none, one piece or are unknown; all none is "none".
- With nothing saved, or after a change that was not described, its sentence, the line "Still exactly" and the field `same_outfit` are left out.

## One piece

`upper` and `lower` are apart, so that a Kin does not name a shirt and forget the trousers. A dress is one piece for both: it stands in `upper`, and `lower` is `one piece`.

| The Kin writes | Read as |
|---|---|
| a piece in `upper`, `one piece` in `lower` (also `one-piece`, any capitals) | one piece |
| the same piece in both | one piece |
| `one piece` in `upper`, the piece in `lower` | one piece |
| a dress in `upper`, tights in `lower` | two parts, as written |
| `none` in both | none in both, not one piece |
| `one piece`, and the other none or unknown | that part is unknown |

Only the whole text `one piece` counts: a "one-piece swimsuit" is a garment. There is no list of garments, and no guess from one.

## What an answer does, `src/core/outfit/outfit.js` (pure)

| Answer | What happens |
|---|---|
| nothing saved, an outfit | saved |
| yes | the saved outfit stays word for word, confirmed now, whatever stands in the other fields. Only a part that was unknown is filled in |
| yes with an explanation (`yes, but I took off my shoes`) | a yes when each of the four parts that the Kin wrote is the saved one, or was unknown until now; otherwise no clear answer (see [communication](communication.md)). One piece is read before that |
| no, with an outfit | the new one replaces the whole outfit, never a part |
| no, without an outfit | the saved one stays, marked as changed; the next message goes without it |
| `same_outfit` left out altogether, with an outfit (the owner's decision, 24 Dec 2026) | what the Kin wrote counts: when every part that it names is the saved one, apart from capitals, spaces and full stops, it is a yes, and otherwise a no |
| unknown, or no clear answer | the saved one stays, marked as not confirmed |

- A yes with another one-piece garment beside it fills in nothing: one piece says nothing about the part that is missing under a saved shirt.
- Left out means the same as for the [place](place.md).

- A part that says only `same`, or `same` with words that add nothing (`same as before`, `same shirt`), is the saved part (see [communication](communication.md)), before one piece is read: `same` in `lower` under a saved dress is `one piece`. `same` with more words is read there with care, because a dress is one piece for both parts:
  - When `upper` says `same` or copies the saved dress, `lower` is `one piece`, as with the plain word.
  - When `upper` names no garment (`none`, unknown, or only `one piece`), only words that name the dress count, compared with the saved `upper` or with `one piece` itself: `same dress`, `same one piece`. Then the dress stays, one piece. A `same` that names nothing may as well say that nothing is worn, so `lower` is unknown.
  - When `upper` names another garment, only the plain `same` counts: that garment is the new one piece. With more words `lower` stays as written: with a `black jacket` above `same dress` the dress is still worn.
- So with a no and `same` in `upper`, only what the Kin named is new.
- An answer holds an outfit when `upper` or `lower` is known. The parts that are unknown are saved as unknown, never filled in from the old outfit.
- Texts stay as the Kin wrote them.
- The outfit belongs to a Kin: another Kin has its own, and the first one's is still there when it is chosen again. Pause and Stop keep it. Nothing is told to the Kin.

## Saved, `outfit.json`

`{ v: 1, outfits: { kinId: { upper, lower, shoes, accessories, since, checkedAt, status } } }`, `status` one of confirmed, unconfirmed, changed. A part that is unknown is null. Version 2 was never installed, so nothing has to read the older form with `clothes`. A file of its own with one writer, read only when a send is due. A damaged one is copied to `outfit.damaged.json` and starts over.

`outfit.json` also notes, for each Kin, how the last question about the outfit went. This is there without a saved outfit too, and it never changes what the Kin is asked: `lastQuestion: { kinId: <one of LAST_QUESTION> }`, from `src/core/outfit/config.js`.

- `read`: it was answered in a form that can be read, with at least one field clearly filled in, if only with "unknown".
- `unreadable`: it was answered, but not in that form. An empty reply is one too.
- `failed`: it did not get through.

An answer that is thrown away after Pause, Stop or another Kin notes nothing.

## In the run

1. The clock's question comes first, after at most a note that is taken back, and its result is saved. The outfit never changes its result, its failures or its rhythm.
2. Then the notes, then the outfit, when that send had a reply and there is time for a question. Otherwise the next send asks. While the Kin sleeps the outfit is asked once each time that it falls asleep, and the hour of waking up may take its place: [sleep](sleep.md) says which one question follows a send.
3. The settings are read again before the outfit is saved: after Pause, Stop or another Kin the answer is thrown away, as the clock does.
4. The outfit's own failures are not tried again in the same run, and never fail the run.
5. Logs and `kin end` never carry an outfit.

A send costs two questions at most: place, action and sleep, then the outfit, the hour of waking up or the dream. Known limit: after a first reply that took about 70 seconds there is no time for the outfit.

## In the panel

The card tells a question that failed from an answer that says nothing (the owner's decision):

- It did not get through: "The last outfit question did not get through." with "Last confirmed at 09:15." when there is an outfit, and "The app asks again after the next reply." While the Kin [sleeps](sleep.md) and was already asked since it fell asleep, that last sentence is "The app asks again when Isa is awake.", here and wherever else this card says it. After Stop and in Pause it is left out, as in every card ([clock](clock.md)).
- Nothing was ever saved, and the answer could not be read: "Isa answered about the outfit, but not in a form the app can read. The app asks again after the next reply."
- The outfit never changes the traffic light, which is about the clock's sends.

A card under the traffic light's: upper, lower, shoes and accessories, whether it is confirmed and since when, in words. One piece is one line, "Clothes", in place of upper and lower. `outfit.json` is read when the panel opens, and with the readings of the other files from a start that was seen until two minutes after it, not every minute. The foot of the panel says how many questions a day the chosen interval makes.

## To settle with real replies from the owner's Kin

- Does it say yes too easily, because the message holds the outfit?
- Does it follow the rule for one piece?
- Does it use upper for a jacket over a dress, as meant?
- Are there replies so slow that the outfit is never asked?
