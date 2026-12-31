# Sleep

Whether the Kin is asleep, since when, and when it wakes up. The messages, the note and the sentences of the panel are the owner's (approved 26 December 2026), word for word. The Kin answers yes or no in a closed JSON: the app never reads sleep from its words.

The owner's three choices: at night the app rests until the hour of waking up; the Kin is told only after it woke up; what it sleeps in is asked once.

## The messages

**Whether it is asleep** is asked in the message about [place and action](place.md), so it costs no question of its own. While the Kin sleeps, that message names the saved sleep:

```
It is Wednesday, 07:30. Your saved place: bedroom. Your saved sleep: asleep since 23:15, waking up at 07:30.
```

- Without the hour of waking up: `Your saved sleep: asleep since 23:15.`
- Without a sleep that still counts, or without a known time zone, the sentence is left out.

**The hour of waking up**, `src/core/sleep/question.js`:

```
DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Tuesday, 23:15. You are asleep.
At what time will you wake up?
- The scene set a time or an alarm: that time.
- If not: you decide, as your routine makes likely.
- Cannot tell: unknown.
Write the time as HH:MM, 24-hour.
Replace each [...] with a short text. Answer only with the JSON on one line.
{"wake_at":"[...]"}
```

**The note**, under the key `clotheskin.sleep`:

```
Your last sleep was from about 23:15 to about 07:30.
```

"About", because the app sees a sleep only at its sends. "Last sleep", because after a nap the note is about the nap alone: a Kin must not take it for all that it slept that day.

## The hour of waking up

- `H:MM` or `HH:MM`, also with an `h` or `H` for the colon (`07h30`), with an `h` after it (`07:30h`), with seconds (`07:30:00`) and with an AM or PM after it that does not contradict it. AM and PM may be small or capital, with or without a space before them, and with full stops (`a.m.`, `a. m.`). With AM or PM the minutes may be missing: `7 AM`.
- Words around it do no harm, as long as the text names one time of day and holds no other number: `about 07:30`, `tomorrow 07:00`, `07:00 (alarm)`, `07:30.`. The same time in two forms is one: `07:30 (7:30 AM)`. The words are not read, so `quarter to 07:00` is 07:00. Letters or digits joined to the time in another way than above are a doubt (`x07:30`). Not known, because it would be a guess: `07:00-07:30`, `7`, `7 or 07:30`, `in 8 hours`, `5 to 07:00`, `7.30`, `0700`, `in the morning`, and a time with a date in numbers. Also not known: a text with a time that no clock shows, or that its AM or PM contradicts.
- It is the next time that the clock of the person shows that hour. An hour that the clock skips that night (daylight saving) is the moment after the gap; one that it shows twice is the first that is still to come.
- It is used only when it is less than 12 hours after `T`, the quarter hour of the send. Anything else is not known. Twelve, because a Kin may write the 24-hour time as on a dial: "3:20" for a nap until 15:20. Read as the night, such an hour always lies 12 hours too late, so it is always too far. Who sleeps longer than that is asked again at the next yes, as long as fewer than 3 questions were answered in that sleep. The clock has that number, `REST_MAX`, because it is also the longest rest; `run/` hands it to the module.

## What an answer does, `src/core/sleep/sleep.js` (pure)

A sleep belongs to a Kin. What is saved of it still **counts** until 12 hours after the last clear answer, or after the hour of waking up when that is later. After that it is as if nothing were saved: the message goes without it, the panel does not show it, and nothing is told. The same holds when the last clear answer lies more than 15 minutes in the future: a clock that was ahead wrote it.

`T` is the quarter hour of the send, not the moment of the reply. "Now" and "still to come" below go by it too: the hour 07:30 is over in the send of 07:30.

| Answer | Nothing saved, or awake | Asleep |
|---|---|---|
| yes | asleep since `T` | goes on, confirmed |
| no | awake, confirmed | awake. The sleep lasted until the hour of waking up when that lies after the last yes and not after `T`, otherwise until `T`. It never ends before it began |
| unknown, no clear answer, or the field left out | as it was, not confirmed; nothing when nothing is saved | as it was, not confirmed |

- **The same sleep goes on** when a yes comes 90 minutes or less after its end, `until`: it keeps its beginning and its count of questions. The outfit is asked once more, for the Kin was up and may have changed (the owner's decision, 31 December 2026). An hour of waking up that is still to come stays.
- An hour that is over when the Kin says yes was wrong, and is forgotten.
- "No" when nothing counts: awake, and no sleep is known. Nothing is told.
- A nap follows the same rules.

## What follows a send

One question at most, after a send with a reply that counts:

| What that reply said | What follows |
|---|---|
| yes, no usable hour of waking up, fewer than 3 questions for it in this sleep, time zone known | the hour of waking up |
| yes, and the outfit was not asked since the Kin fell asleep, the last time in this sleep | the outfit, this once |
| yes, otherwise | nothing |
| no clear answer, and the Kin is saved as asleep | nothing |
| no, and the dream of the last sleep is due | the [dream](dream.md), which says when that is |
| everything else | the outfit, as always |

- A question about the hour counts when it got a reply, whatever that says, also an empty one. One that is thrown away (Pause, Stop or another Kin) does not count.
- A yes that brings the Kin back to the same sleep after a no asks the outfit again, in the place that this table gives it. A sleep that is broken often costs one question more each time.
- The outfit counts as asked when it is about to be asked, also when it then fails, when `outfit.json` cannot be read, or when the time of the start runs out just before it (a first reply that took more than about a minute).
- When `sleep.json` could not be read or saved, a yes is followed by nothing. When it could not be read, any other reply is followed by the outfit; when only the save failed, the table holds for it, but in place of the dream the outfit follows: a dream is saved with its sleep.

## The rest

The app **rests** when a reply says yes, the sleep was already saved as asleep before that send (so this is at least the second yes in a row without a no between them), and the hour of waking up is known and still to come. It rests until the first quarter hour at or after that hour. Nothing is asked until then, and no missed send is counted. The rhythm goes on from the send that ends it.

Why not at the first yes: one yes by mistake must not silence the app for a night.

- The clock keeps the rest: `restUntil` in `state.json`, saved with that reply. It knows a time and nothing of sleep. See [the clock](clock.md).
- **It ends early** with a new count: one tap on Play, another Kin, or Stop and Play. Pause and the slider keep it. If the Kin still says yes then, the app rests again: that sleep was saved already.
- **Still asleep at the hour**: the hour is asked again, as the table says, and the next yes makes a new rest.
- Without a known time zone the app does not rest, also when the hour was saved before.
- Without a usable hour the app never rests: it keeps the rhythm and asks only the place question.
- Known limit: a start has about 78 seconds for its two replies. A Kin that always takes 39 seconds or more never gets its hour through, so the app never rests for it. The question goes out again after each yes for which there is time, since one without a reply does not count.
- Known limit: a sleep of about 12 and a half hours or more (15 minutes interval), 13 (30 minutes) or 14 (1 hour) can use up its three questions with hours that are too far, and then the app does not rest in it.
- Known limit: when `sleep.json` cannot be saved right at a no, that no is lost. The next yes then counts as the second one, and the rest lasts at most until the hour that the Kin gave.
- Known limit: sleeps with 90 minutes or less between them are one, so a day of dozing, or an illness, becomes one long sleep in the note and on the panel.
- Known limit: a doze in the evening with the hour of the morning as answer: the app rests until then. Play ends it.
- Known limit: the words around the hour are not read. A length of time (`in 1:30 hours`) or the hour of something else (`I have a meeting at 10:00`) is taken for the hour of waking up when it stands alone and is less than 12 hours ahead, and the app rests until then. Play ends it.
- Known limit: a time zone that changes during a rest: the rest ends by the zone it was planned in.
- Known limit: who talks with the Kin in the night still sees "Asleep" until the hour, or until Play is pressed. The talk itself is not changed, since nothing was told.

## Told to the Kin

- Wanted while the Kin is awake after a sleep with a known beginning and end, until 12 hours after that end. Its hours are 12. Without a known time zone there is no note, since its hours could not be written.
- So it is taken back when the Kin sleeps again, before the next question, and nothing about being asleep is ever told: that would answer the next question for the Kin.
- What a reply says reaches the Kin at the next start, 15 minutes later.
- `sleep.json` that cannot be read in time, or is damaged: nobody knows what is wanted, and what was told stays.

## Saved, `sleep.json`

`{ v: 1, sleeps: { kinId: { isAsleep, status, checkedAt, since, until, wakeAt, wakeQuestions, isOutfitAsked, dream, dreamQuestions, earlierDream } } }`. One writer, the run. A damaged one is copied to `sleep.damaged.json` and starts over.

- `status`: `confirmed` or `unconfirmed`. `checkedAt`: the `T` of the last clear answer, never the moment of the reply.
- `since`, `until`: the last sleep; `until` null while it goes on, both null when none is known.
- `wakeAt`: the hour of waking up, or null. `wakeQuestions`: of this sleep. `isOutfitAsked`: since the Kin fell asleep, the last time in this sleep. `dream`, `dreamQuestions`, `earlierDream`: what the Kin told of its dream, how often it was asked, and the dream from before this sleep, see [dream](dream.md).

## In the run

1. `sleep.json` is read beside the other files of a start. A start waits for it at most 2 seconds longer than for the others. When it comes later, but before the question is written, the question still uses it. When it comes after the question, this send gives no rest: the next yes does. A send never fails because of it.
2. A file that could not be read is read again for the answer, as `place.json` is. One that still cannot be read is not overwritten, and that answer is lost.
3. After the reply: `state.json` first, with the rest, then place and sleep side by side, then the notes, then the one question that follows.
4. The hour of waking up is saved only when Play and the Kin still hold, read again, as for the outfit. A question that fails is not repeated in the same run and never fails it.
5. After Pause, Stop or another Kin during the question the answer is thrown away, and nothing rests.
6. Logs and `kin end` never carry an hour, a name or a text of it.

## In the panel

A card "Sleep" between place and outfit, and the status while the app rests. The Kin's name and the hours are examples.

| Where | What it says |
|---|---|
| Status, resting | **Asleep**. "Isa is asleep. The app asks again at 07:30. To ask sooner, press Play." |
| Card, asleep | **Asleep**. "Since about 23:15. Wakes up at 07:30." or "Since about 23:15. The time to wake up is not known." |
| Card, asleep, and the hour of waking up is over | "Since about 23:15. Was to wake up at 07:30." |
| Card, awake after a known sleep | **Awake**. "Slept from about 23:15 to about 07:30." |
| Card, not confirmed | the title and sentence as they were, then "The last reply did not say whether Isa is asleep. The app asks again at the next send." |

- In this card and in the status of a rest, an hour less than 24 hours away goes without its day; any other shows the day.
- While the app rests, Play does not look pressed and can be pressed, as during the safety lock: one tap, one save, a new `since`. From the hour itself on it rests no more, also when the send has not started yet. "Next send" shows the hour with its countdown.
- A lock, a problem or an unsaved choice goes before "Asleep" in the status.
- The rest is no fault: the light goes on showing the last reading and the last send.
- "Not saved", "damaged" and "nothing yet" read as in the other cards (the owner's words, 26 December 2026):

| Where | What it says |
|---|---|
| Nothing saved | **Sleep not known**. "The next send asks Isa if they are asleep." |
| Awake, no sleep known | **Awake**. "No sleep is known yet." |
| Damaged | **The saved sleeps are damaged**. "None can be shown. The app starts over, and asks again at the next send." |
| Reply not saved, something older is | **Sleep not confirmed**. "The 07:30 reply could not be saved. This is from 00:15: asleep. Since about 23:15. Was to wake up at 07:30." |
| Reply not saved, nothing older | **Sleep not known**. "The 07:30 reply could not be saved. The app asks again at the next send." |

- While the Kin is saved as asleep and its outfit was asked since it fell asleep, the card of the outfit promises no question after the next reply: wherever it would say "The app asks again after the next reply." it says "The app asks again when Isa is awake." With a damaged file: "The app starts over, and asks again when Isa is awake."
- After Stop and in Pause no card says that the app asks again: see [the clock](clock.md).

## Only the real Kin can show

Whether it says yes and no at the right time, whether it wakes up near its hour, whether the saved sleep makes it say yes too easily, and how it uses the note.
