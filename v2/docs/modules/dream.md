# Dream

What the Kin remembers of a dream, asked once after a long sleep. The message, the note and the sentences of the panel are the owner's (approved 28 December 2026), word for word. The Kin says yes or no in a closed JSON: the app never reads from its words whether it dreamed.

The owner's three choices: the dream and the sleep are two notes, and that of the dream explains itself, because Kindroid may show only one of them; it is asked only after a sleep of 3 hours or more; the Kin does not say how much it remembers. And from the building: a question without a reply is asked three times at most, and the dream has a line of its own on the panel.

## The messages

**The question**, `src/core/dream/question.js`:

```
DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Wednesday, 07:30. You slept from about 23:15 to about 07:30.
Do you remember a dream from this sleep?
- The scene told of one: that dream.
- If not: you decide, as your mood and your recent days make likely. Many nights leave no dream.
- Cannot tell: unknown.
In dream, write what happened in it: first person, past tense, at most 25 words. If there was none, write none.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"dreamed":"[yes|no|unknown]","dream":"[...]"}
```

Without a known time zone what it says of the hours is left out. It goes out as every question of the app, with the recent chat (without `--no-chat`): the scene and the last days are in it.

**The note**, under the key `clotheskin.dream`:

```
In your last sleep you dreamed this: I was walking on a beach at night and the sea was made of glass.
```

A dream that ends without a full stop, a question mark, an exclamation mark or `…` gets a full stop, in the note and on the panel. A quote or a bracket that closes behind such a sign is part of the end: `… "Go."` gets none. Line breaks become spaces. After that, in the note, the signs that no note may hold are replaced, as always ([communication](communication.md)).

## When it is asked

The dream belongs to the last sleep, as [sleep](sleep.md) defines it: a Kin that wakes up and sleeps again 90 minutes or less later is still in the same one. `T` is the quarter hour of the send, as there.

After a send whose reply says **no** to being asleep, the dream is the one question that follows, in place of the outfit, when all of this holds:

- the last sleep is known, and it lasted 3 hours or more, from its beginning to its end;
- it ended 3 hours or less before `T`;
- the Kin gave no reply yet to the question about the dream of this sleep;
- that question went out fewer than three times in this sleep.

In every other case what follows is what [sleep](sleep.md) says: also after a reply that does not say clearly whether the Kin sleeps, which while it is awake is followed by the outfit. A send never costs more than two questions.

- **A reply of any kind counts**, also an empty one, or one that cannot be read. Then that sleep's dream is not asked again.
- **A question without a reply** is not repeated in the same run. The next send whose reply says no asks it again, as long as the four points hold. The outfit waits meanwhile: for three sends at most, and never longer than 3 hours.
- The question counts as asked when it is about to be asked, in the same save as the answer to the send. So one that fails, is cut off or is thrown away counts too. That differs from the hour of waking up, where only a question with a reply counts.
- A reply that is thrown away, after Pause, Stop or another Kin, is no reply: the dream may be asked again.
- The hours are those that passed, also over a change of the clock. An end after `T`, from a clock that was ahead, is not due.
- When `sleep.json` could not be read, or the answer to the send could not be saved in it, no dream is asked: the outfit follows, as always. The next send may ask it.
- When the time of the start runs out before it, nothing follows, and nothing is counted. The next send asks it.
- Known limit: when the reply about the dream cannot be saved, that dream is lost, and the next send asks again, up to the three times.
- Known limit: a Kin that slept 3 hours or more, told its dream, and slept again within 90 minutes is in the same sleep. The second part gets no question of its own, and afterwards the first dream is told again.

## What a reply does, `src/core/dream/dream.js` (pure)

| `dreamed` | `dream` | Saved |
|---|---|---|
| yes, also explained | a text | the dream |
| yes, also explained | `none`, or unknown | not known |
| no, also explained | anything | no dream |
| left out | a text | the dream: what the Kin wrote counts |
| left out | `none`, or unknown | not known |
| `unknown`, or no clear answer | anything | not known |

`dreamed` is left out when the reply does not name it as a field: nowhere in quotes, and nowhere with a colon behind it, also not in other capitals or with a space, a hyphen or a backslash in it. The word alone does not count, for it is likely in the dream itself: `{"dream":"I dreamed of a beach"}` is a dream. This differs from `same_place` and `same_outfit`, whose names stand in no answer.

`none` in any capitals and with a full stop is the same. Other words for it, such as `nothing` or `no dream`, are a text: the app does not read them, so `"yes"` with `none, nothing special` is told as a dream. A text is kept up to 300 characters, as every other.

## Told to the Kin

- Wanted while the Kin is awake after that sleep, from its dream on until 12 hours after the end of the sleep. Its hours are 12. Only a dream with a text is told.
- It needs no time zone, for it names no hour.
- So both notes go when the Kin sleeps again, before the next question, and the dream comes back with the note of the sleep when that was still the same sleep.
- The dream reaches the Kin at the next start, together with the sleep, whose note goes first.
- The two notes are made apart: when one cannot be made, the other is told all the same, and what was told under the key of the first stays.
- The app never makes the Kin bring it up by itself.
- Known limit: after a Pause nothing is taken back, so a note told late can end up to 15 hours and a quarter after the sleep.
- As every note, it also reaches the Kin in group chats and calls. A dream that the scene told may come from a private chat. Who does not want that takes the app out of the group, in Kindroid.

## Saved, in `sleep.json`

A field `dream` of the Kin's sleep: null while there is no reply about it, or `{ said, text }`. `said` is `yes`, `no` or `unknown` (not known). `text` is the dream when `said` is `yes`, and null in every other case. A field `dreamQuestions`: how often it was asked in this sleep. A new sleep begins with null and 0.

A file without these fields is damaged, as one without any other. Version 2 was never installed without them, so nobody has one.

It has no file of its own: it belongs to one sleep, lives as long, and so costs no call at a start.

## In the run

1. The answer to the send is saved in place and sleep first, then the notes, then this question, as every question that follows.
2. The reply is saved only when Play and the Kin still hold, read again.
3. A question that fails never fails the run, and changes nothing of the clock.
4. Logs and `kin end` never carry a dream.

## In the panel

In the card "Sleep", while the Kin is awake. The sentences stand behind "Slept from about 23:15 to about 07:30.":

| Saved | What it says |
|---|---|
| the dream | below the sentences, under the name "Dream" as "Place" and "Action" have theirs: "I was walking on a beach at night and the sea was made of glass." |
| no dream | "No dream remembered." |
| not known | "The dream is not known." |
| no reply yet, while the app would still ask: by the four points above, with now in place of `T` | "Isa has not told a dream yet." |
| no reply, otherwise | nothing |

- The hours go by Kindroid's time, as in the rest of the card. Without the Kin's name it is "The Kin".
- While the Kin sleeps the card says nothing of a dream, also when it told one before it slept again.
- The sentence about what the app uses names it: "…then what they are wearing, when they will wake up or what they dreamed."

## Only the real Kin can show

Whether it makes up a dream every night, whether it uses the note well, and whether the dream leads it to give a place of the dream as the place where it is. The Kin may see its last answer to the app too, so that does not hang on the note alone. Also whether two take-backs at the same moment both arrive, and which note is shown when space is tight.
