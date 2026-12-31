# The clock

The owner's decision (22 Dec 2026): go back to the base and rebuild the app one layer at a time. First the clock and the slider. A layer starts only after the one before it worked in the owner's real Kindroid. (Changed by the owner the same day: all modules are built first, then installed and tried in the real Kindroid together.) 0.6.8 stays as it is.

## What the owner asked for

- A slider that sets how often the app sends: 15 minutes to 1 hour. Sending is automatic.
- Play, Pause and Stop.
- Protection against a bad connection, a Kindroid update, slow sending and slow replies.
- Something like the clock of KiStates (`Varg67/v1-beta`), with a chosen interval instead of a fixed one.

## Scope

A separate Workshop app in `v2/`: name "Clotheskin 2", version 2.0.0. No runtime dependency, Node 22 ESM. It does not import from the old app, is installed from the contents of `v2/` alone, bundles the core it needs into `screen/` (the Workshop uploads only that folder for the panel), and does not interpret what the Kin says. The clock itself knows nothing of sleep, clothes, notes or dreams.

One send = one `kin ask` to the selected Kin: the message about [place, action and sleep](place.md), and after a reply at most one more, about the [outfit](outfit.md), the [hour of waking up](sleep.md) or the [dream](dream.md). Any reply is a send that worked; what it says is not the clock's subject.

Manifest: schedule `*/15 * * * *`, `tz: user`; run `node main.js`, timeout `2m`; panel; grants `kin:read`, `chat:read:2`; one action, `test_kin`, for the [test with the Kin](connection.md). The clock tells the Kin nothing; notes belong to the communication module. The guide says that the Kin may still see recent app activity, including its latest answer.

## Files of the app (one writer each)

What the person chooses is in three files, one for each kind of choice (the owner's decision, 24 Dec 2026), written by the panel only:

| File | Contents | Defaults |
|---|---|---|
| `run.json` | `{ v: 1, run: "running"\|"paused"\|"stopped", since, changedAt }` | stopped, null, null |
| `interval.json` | `{ v: 1, intervalMin: 15\|30\|45\|60, changedAt }` | 30, null |
| `chosen-kin.json` | `{ v: 1, kinId, since }` | null, null |

- `since` is an ISO time that starts a new count: the last Play after a Stop, or the choice of another Kin (so the wait after a failure of the old Kin does not hold back the new one).
- `changedAt` is one that keeps the count: the last Play after a Pause, or the last change of the interval.
- Each file holds the times of its own choice only. Together they are the settings: `{ run, intervalMin, kinId, since: [2 times], changedAt: [2 times] }`. Of two times the latest that can be believed counts, so one from a wrong clock never hides the good one.
- One file for each, because Kindroid refuses two saves of one file within a second, and because a save replaces the whole file: a slider or a Kin can neither delay a Stop nor undo what another device chose.

`state.json`, written by the run only:

```
{ v: 1, version, tz, lastStartAt,          // every start of the app that saves
  sending: { slot, at, kinId } | null,     // saved before the question goes out, cleared after; the Kin that is asked
  lastSlot,                                // the quarter hour of the last attempt
  failures, retrySlot, problem,            // failures in a row; when to try again; one of PROBLEM or null
  restUntil,                               // the quarter hour until which nothing is asked, or null
  reply: { kinId, at, ms, text } | null,   // the last good reply only
  log: [{ slot, at, ms, result, kinId }] } // the last 24 attempts and missed spans, newest first, never any reply text
```

`kinId` in the log is the Kin that was asked, also of a send that was cut off or whose reply was thrown away; null for missed sends. No rule of the clock looks at it: it is there for the panel.

## Core, `v2/src/core/clock/` (pure, no Node, used by the run and the panel)

- `INTERVALS = [15, 30, 45, 60]`, `SLOT_MS`, `slotOf(date)`: the quarter hour a start belongs to. Kindroid delays a start by 0 to 2 minutes, so 10:16 belongs to 10:15.
- `readRun(text)`, `readInterval(text)`, `readChosenKin(text)`, `readState(text)`: null text gives the defaults, a damaged file throws `DamagedFile`. `joined({ run, interval, chosenKin })` makes the settings of three contents. In them, running without a Kin is stopped.
- `nextSlot(settings, state, now)`: ISO time or null. The only place that decides when; the run and the panel both use it, so the panel promises what the run does.
  - Not running: null.
  - No attempt since `since`: the first quarter hour after `since`.
  - `retrySlot` set: that one.
  - `restUntil` set: that one.
  - Otherwise `lastSlot` + interval.
  - In every case never before the first quarter hour after `changedAt` (last send 10:00, moved from 1 h to 15 min at 10:40: 10:45).
  - `since`, `changedAt`, `lastSlot`, `retrySlot` or `restUntil` too far in the future are ignored. A phone that is up to 15 minutes ahead is normal: its `since` and `changedAt` count as they are.
  - A phone's clock can be wrong. The panel works out Kindroid's time as far as it knows it: never before `lastStartAt`, and corrected by what a start that was seen shows. It uses that time for what is believed, for whether a start is missing, and for `since` and `changedAt`. So Stop and Play on a slow phone begins a new count, and a fast phone reports no missing start that came. Until the panel has seen a start it has only the phone's time.
- `closeCutOff(state)`: the state after a send that was cut off. The run saves it at its next start; the panel uses it to show the right next send before that.
- `isDue(settings, state, now)`: `slotOf(now) >= nextSlot`, and that slot was not used yet. An overdue send goes out once, never several to catch up; the missed ones are counted in the log.
- `retryAfter(problem, failures)`: minutes. 15, 30, then 60; an update starts at 30; a problem that only the person can mend (`DENIED`, `NO_KIN`) is 60.
- `isLocked(state)`: whether the safety lock holds. See below.
- `personProblem(state)`: the latest `DENIED` or `NO_KIN` among the failures in a row, or null. It tells the panel why the lock holds.
- `classify(failure)`: `PROBLEM.CONNECTION`, `UPDATING`, `BUSY`, `SLOW`, `DENIED`, `NO_KIN`, `EMPTY`, `FAILED`.
  - Only the list of Kins says whether a Kin is attached: one that is missing from it is `NO_KIN`. A 404, whatever call it answers, is `FAILED`, so the first one does not lock. A Kin that was detached after the list came is missing from it at the next try, and that locks.
  - A 408 is `FAILED`. The official guide does not name it.
  - An answer that is cut in the middle is a lost connection, like one that never began: `CONNECTION`, with the second try. The `kin` command ends with 1 and no status then, so `run/kin.js` has to tell it apart.
- A stored time in the future (a clock that jumped) never blocks sending for more than 75 minutes, but for a rest, which can last 12 hours and a quarter: a slot up to 15 minutes ahead is believed, and the longest interval or wait, an hour, counts from it. A choice made during that time counts from its own quarter hour, so then it can be 90. When the clock of Kindroid is put back, a send fails and a phone is ahead, all at once, it was 105 in one of 2,100 forced trials.

## Parts

| File in `src/core/clock/` | Subject |
|---|---|
| `config.js` | The values it decides with: states, slot, intervals, waits, length of the log |
| `schedule.js` | When: `slotOf`, `nextSlot`, `isDue`, `missedSends` |
| `failures.js` | What went wrong and how long to wait |
| `settings.js` | The shape of the three files of the person's choices, and the settings they make together |
| `records.js` | The shape of `state.json`, and its changes |

The rules for every module are in [the guide on organization](../guides/organizacao.md).

## A choice that was not saved (the owner's decision)

Its notice and "Try again" stay until it is saved, or replaced by a choice of its own kind: a button, an interval or a Kin. The app never sends it by itself.

- **Until a choice is saved, the panel says so** (the owner's decision, 24 Dec 2026), from the tap to Kindroid's yes: title "Saving", sentence "Keep Kindroid open until this is done." The buttons, the slider and the Kin already show what was chosen. So no panel that is closed too early promised anything.
- **A choice waits 8 seconds at most.** After that no try of it goes out any more, also not when a phone that slept wakes up hours later: it was not saved, and the notice says so. In the same way, when an older save is answered that late, the panel reads the file instead of saving the newer choice again. Another device may have chosen since.
- **A choice that an older one took away was not saved.** When a reading finds in a file an older choice of this same panel, one that it sent before the newest one that Kindroid confirmed, then the newest one is gone, although it was confirmed: its notice shows, with "Try again". This holds with and without an answer to the older save. A Stop never turns back into Running without a word. What another device chose is no older choice of this panel, and says nothing.

- When another Kin was not saved, the notice also offers "Keep <name>": the Kin of before is chosen again, which the list cannot do because it shows that Kin already.
- A notice about a Kin that is no longer attached ends, since that Kin cannot be chosen.
- Known limit: when Play and then Stop are both saved but neither gets an answer, the panel shows Stopped beside "not saved" until "Try again" is pressed. The Stop does hold.

## Every choice at once, and no older one back (the owner's decision)

- A button, the slider and the choice of a Kin are saved at the tap itself: the panel may be closed right after it.
- Each writes its own file and no other, without reading first: the Stop is on its way before anything else. What another device chose of another kind stays.
- Play takes the Kin on the screen along when none was saved yet: both files are saved at the tap.
- Running without a chosen Kin counts as Stopped, for the run and the panel: a start between those two saves, or a Kin that was never saved, asks nobody, notes nothing and locks nothing. The panel then shows Stopped, and the next choice saves all three files as it shows them. When one of the two saves fails, it is the Play that was not saved: "Try again" is a Play, with the Kin.
- When one of the three files is damaged, nothing is sent and the panel shows Stopped, with the default of the damaged one. The next choice then saves all three files as the panel shows them, with that choice in it.
- **Only the choice that was tapped may go out on an old reading.** What a tap saves besides it (the other files, or the Kin that a Play takes along) goes at once only when the panel read the files a short while ago and no newer reading failed. After a sleep, or while the readings fail, the tapped choice goes out at the tap, then the files are read, and only what they still need is saved. A file that another device mended or chose meanwhile stays as it is. When the files cannot be read in time, what the panel knows of them decides: only what they still need is told as not saved, and the rest is forgotten. The buttons' file is saved as Stopped too when the panel showed Stopped and nobody has changed that file since: a slider that mends a damaged interval, or a Kin chosen for a run without one, never starts the sends by itself.
- Known limits: the whole Kindroid page closed at the very moment of the tap, where the browser may cut the save off (never when only the panel closes); a second choice of the same kind within the second that Kindroid asks between two saves of a file, with the panel closed before the second try, while it says "Saving"; what goes along with a tap on an old reading, with the panel closed while it says "Saving"; two devices that make the same kind of choice, where the later one holds, and a Play or Pause goes by what its own panel showed; an older save that Kindroid carries out more than 8 seconds after a newer one, with the panel closed by then, where nobody can say it; and a Kin that is not saved yet when a Play is, where one send may still go to the Kin of before.

## Pause and Stop (the owner's decision)

- Pause keeps the rhythm. Last send 10:00, every hour, paused at 10:20: Play at 10:40 sends at 11:00, Play at 12:40 sends at 12:45. A retry that was waiting keeps its time in the same way. Sends that fall in a pause are not missed sends.
- Stop ends the count. Play after it sends at the next quarter hour, and a waiting retry is forgotten.
- Pause and then Stop is a Stop. The panel says in one sentence what Play will do in each state, with the time that a Pause keeps.

## The rest (the owner's decision, 26 Dec 2026)

A send can end with a time until which nothing is asked. The run gets it from the [sleep](sleep.md); the clock only keeps it.

- `restUntil` is saved with the reply that begins the rest, a quarter hour later than that send and at most `REST_MAX`, 12 hours, rounded up to a quarter hour. Every send clears it when it goes out, whatever comes of it, so a rest and a waiting retry are never there together.
- The next send goes out at `restUntil`, also when the interval would have been over earlier or later. The rhythm goes on from there. The time of the rest is no missed send.
- A new count ends it: another Kin, Stop and Play, or Play alone. While the app rests, Play does not look pressed and can be pressed, as during the safety lock. Pause and the slider keep it.
- A rest further ahead than one can be was written by a wrong clock and is ignored. So is every rest when the last send itself lies too far in the future.
- A damaged record loses it: the app sends at its next start.

## Another Kin during a send (the owner's decision)

`sending` holds the id of the Kin that was asked. While its question is out and another Kin is chosen, the status says: "The question sent at 11:15 went to Isa, and that reply will not be kept." A Kin that is not on the list any more has no name: "went to another Kin".

## The safety lock (the owner's decision)

The app stops its usual sends when the way to the Kin is broken, and lets go by itself.

- **Locked** when three or more sends in a row failed, or when any of the failures in a row was a problem that only the person can mend: no permission, or the Kin is not attached. So another kind of failure during a lock never ends it. A send that was cut off counts as a failure. Only what the run noted in `state.json` locks: nothing that the panel sees or misses.
- It is read from what is saved already (`failures`, and the last entries of `log`). There is no field for it, so it cannot disagree with them.
- **While locked** the app makes one try an hour, at `retrySlot`. A try asks once: no second try in the same start, whatever the failure. The outfit is asked only after a reply, so only when the try worked.
- **It lets go** when a try gets any reply, also one that is thrown away because the person changed something meanwhile; the next send is one interval later. Or at once with a new count: another Kin, Stop and then Play, or Play alone (the owner's decision, 24 Dec 2026). While the lock holds, Play does not look pressed and can be pressed: one tap, one save, with a new `since`. Two taps in a row could lose the second.
- **It holds** through a Pause and Play and through a change of the slider, with the same time for the next try.
- A damaged record (an empty file is one too) loses the count. The app starts a new one, which locks again by the same rules.
- A Kin that was attached again waits for the next try, an hour at most.
- The panel calls it "Safety pause", in the status and in the light. It shows one from the record of the running count only.

What the panel says, with the real time, interval and count (approved by the owner):

| When | Sentence |
|---|---|
| `personProblem` is there | Its sentence, then "The app tries once an hour, next at 14:15." |
| It is `NO_KIN`, that was the last failure, and the Kin is on the list again | "The Kin is attached again. The app tries once an hour, next at 14:15." |
| Any other lock | "3 sends in a row failed. The app tries once an hour, next at 14:15. When a try works, it goes on every 30 minutes." |

- "To try sooner, press Play." follows each of them, except while the chosen Kin is known to be gone: then Play cannot begin.
- With other Kins on the list, a chosen one that is missing reads everywhere: "The chosen Kin was detached or deleted. Choose another, or attach it again in the app's settings."
- `NO_KIN` that was not the last failure, with the Kin on the list again, takes the last row.

## What the panel knows of the Kins

Kindroid gives the panel the list of attached Kins. It is not always the whole list, and it may not come. (Texts approved by the owner, 24 Dec 2026.)

| What is known | What the panel does |
|---|---|
| The whole list, and the chosen Kin is on it | everything as usual |
| The whole list, and the chosen Kin is not on it | it is gone: red, Play cannot begin, and the sentence for a missing Kin |
| The list of a group (`current` is `{ group }`), and the chosen Kin is not on it | nobody knows from here whether it is attached. A notice: "This panel was opened from a group chat and only sees the Kins of that group that use this app. The chosen Kin is not one of them. The sends go on as usual." The last sentence only while the app runs, nothing failed, no lock holds, the app does not rest, and the newest send in the record, of any count, got a reply: after a Play nobody knows yet. The light and the status go by the record. Play, Pause, Stop and the Kin test work for the chosen Kin. The list of Kins says "Not in this group. Choose another" |
| The list of a group with nobody on it, and no Kin was ever chosen | the status says "Nothing is sent. No Kin of this group uses this app. Open the app from Apps to choose one.", and the list of Kins "None in this group": other Kins may well be attached |
| The list of a group with other Kins on it, and the last send failed because the chosen Kin was not attached | the record knows it: the sentence for a missing Kin, as from any other chat ("The chosen Kin was detached or deleted. Choose another, or attach it again in the app's settings."), in the status and in the light. Play stays possible, since it may be attached again |
| No list 8 seconds after it was asked for, and none before | A notice with "Try again": "Kindroid did not give the list of Kins. The panel asks again every minute." It goes when the list comes |
| No Kin was ever chosen, and none is attached | "No Kin is attached to this app yet. Attach one in the app's settings." |

Play can be pressed when a Kin was chosen and is not known to be gone. The run checks the list itself.

Where the panel was opened from never changes while it is open. Kindroid sends the list again by itself when a Kin is attached or detached, and the guide does not say whether that message tells the chat too: a list without `current` keeps the one from before.

## Run, `v2/run/program.js` and `v2/run/kin.js`

1. Read the three files of the choices and `state.json` at once, with `sleep.json` and `scene.json` beside them. Only `sleep.json` is waited for, at most 2 seconds longer. A failed read writes nothing and ends `--failed`. A damaged `state.json` is copied to `state.damaged.json` and starts over; a damaged file of a choice stops the sending and is not touched.
2. Not running or not due: end, without asking. Write only if something changed.
3. Save `sending`, then check that the Kin is attached, then ask. A `sending` left by an earlier run means that it was cut off: log it as `interrupted` and count a failure.
4. Time: the whole run ends inside 110 s, a watchdog ends it properly. One question waits at most 75 s. Before it, only a note that no longer holds may be [taken back](communication.md), in at most 8 s. A failure within 10 s that is a lost connection or a 5xx is tried once more after 3 s, if it still fits. A slow one is not repeated in the same run, and nothing is while the lock holds.
5. After the reply, read `run.json` and `chosen-kin.json` again, at once. Paused, stopped or another Kin meanwhile: throw the reply away, log `discarded`. A file that cannot be read, even at a second try, says nothing, but the other one still counts. With neither the reply is kept: losing it is worse than showing one more.
6. Success clears the failures and returns to the chosen rhythm. So does a new count: failures belong to the count that began at `since`, so another Kin, Stop and Play, or a Play during the lock, starts again at the first wait. A Pause and the slider keep them. Known limit: with a phone clock that is behind, `since` may fall before the last send, and the old failures stay.
7. A 429 on a file write waits for its Retry-After (at most 5 s) and tries once more.
8. The time zone comes from `TZ`. The Workshop does not always set it (seen in KiStates): then the saved one stays.
9. Logs and `kin end` never contain the reply, a Kin's name or raw errors.

## Panel, `v2/screen/`

In the visual style of the KiStates clock (`/home/user/varg67/v1-beta/screen/`): date, digital time with seconds, dial, zone. Then the state, Play / Pause / Stop, the slider "Send every" (15, 30, 45 min, 1 h) with its value beside it, the Kin, "Last send", "Next send" with a countdown, and a short list of the last sends, each with the time its reply took. The last reply itself is shown only when nothing in it could be used.

- English texts, phone first (390 points), keyboard and screen reader, warm and sage colours not needed yet.
- A tap changes the panel at once and is saved with `files.write`. Not confirmed within 8 s: go back to the saved value and say so, with "Try again".
- Plain sentences for each problem, each with when it tries again: lost connection, Kindroid updating, busy, slow reply, no access, Kin not attached.
- A send to another Kin than the chosen one says so, in "Last send" and in the list (the owner's decision, 29 December 2026): its name, a space, `·`, a space, and then the line as always: "Isa · Reply in 4 s". A Kin that is not in the list of Kins is "Another Kin": "Another Kin · Lost connection". Sends to the chosen Kin and missed sends have no name. The chosen one is the Kin that the panel shows, from the tap on; without one, every send has its name. An entry without `kinId` is damaged, as one without any other field.
- After Stop and in Pause, and as long as the choices cannot be read, nothing is sent, so no card says that the app asks again (the owner's decision, 29 December 2026). In the cards of place, sleep and outfit the sentence "The app asks again …" is left out, and with a damaged file "The app starts over, and asks again …" becomes "The app starts over." It goes from the tap on, and comes back when Stop could not be saved. When only the newest reading failed, the last known choice holds. What only tells the next step without a promise of "again" stays, as "The next send asks Isa if they are asleep."
- "Waiting for the reply" while `sending` is set. More than 5 minutes after "Next send" without a sign of a start: "No sign of the 10:15 start."
- Scrolling the page with a finger that starts on the slider does not change the interval.
- After an interval that was not saved, choosing the value that the slider shows is a choice too, and is saved like any: with a finger, and with a key that cannot move it any further (15 min and the arrow to the left, 1 h and the arrow to the right).
- The last tap always wins, also while an earlier save has no answer.
- Every choice is sent at the tap itself: no reading first, no waiting for an answer to an earlier save. A button does not wait for the pause between two saves of its file either; a slider or a Kin does. Whoever taps Stop and closes the panel has stopped it. A refused one is tried again.
- If an older save of a file lands late, over a newer choice, the newer one is saved again, up to 8 s after its tap. Later, or when it lands without an answer, the next reading shows what the file holds and that the newer one was not saved.
- Asks for the list of Kins again at every reading.
- A question to the page goes again every 1.5 s, because the page may not listen yet when the panel starts.
  - **Files:** until the page has answered one of them. That proves that it listens: from then on each question goes once. Asking a slow Kindroid again only makes it slower, up to a panel that says it is offline while every reading gets its answer.
  - **The list of Kins:** until a list came, for as long as a file is waited for. The page has that list at hand, so asking costs little. It may also send one by itself before it listens, or say that it has none yet: neither proves anything about the files.
- While the readings fail and the planned time is more than 5 minutes past, the panel cannot look anything up, and does not say that it does. Status: title "No answer", sentence "The panel could not read anything since 09:19. The app does not need this panel.", with the time of the last good reading. "Next send" says "not known", without a countdown. The same sentence takes the place of "Looking up how the 10:15 send ended", and of both in the text of the lock. (Texts approved by the owner, 24 Dec 2026.)
- No permission: "Kindroid did not let the app ask. Check what the app is allowed to do, in the app's settings in Kindroid."
- "Next send" says "at the next start", without a countdown, once the planned time is more than 5 minutes past and a newer record still shows no start.
- Damaged choices: "The saved choices are damaged, so nothing is sent. Choose the Kin and the interval, then press Play to save them again."
- "No sign of the 10:15 start" when nothing was noted: the panel cannot know whether Kindroid did not start the app or the app could not save.
- Reads `state.json` when opened, when it becomes visible, every minute, and 30 s, 2 min and 5 min after a planned send.
- Text from files goes on the page as text only.
- Says that the app starts every 15 minutes even when stopped and that each start uses a little of the credits.

## Done when

1. Tests with a simulated clock: every interval over 3 days with a start delay of 0 to 2 minutes, every slider change, Play, Pause and Stop at any moment, each problem, outages of 1 and 5 hours, a run cut off in the middle, a lost start, a daylight-saving night, a jumping clock.
2. The official `kin.mjs` in mock mode runs it from the real `main.js`.
3. workshop-specialist, regression-guard as a second reader, and blind-tester passed it.
4. The owner saw a day of sends in the real Kindroid. Only then step 2.
