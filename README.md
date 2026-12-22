# Clotheskin

A Kindroid app that follows your Kin in the current roleplay. It asks the Kin where it is, how it is positioned, what it is doing, what it is wearing, and its hair and makeup, and shows **short sentences**:

> **Location** In the living room.
> **Pose and action** Standing, adjusting her collar.
> **Outfit** Wearing a leather jacket, a perfumed white shirt and blue jeans.
> **Hair** Up in a messy bun. *(and **Makeup**, when the Kin says)*

It can do this by itself every 15 minutes to 4 hours, and it follows the Kin's nights. When the Kin falls asleep it asks when it will wake up and checks on it at most once an hour until then. In the morning it asks what it dreamt and how much it still remembers. With your permission, it also tells the Kin its dream, so the Kin can remember it during the day.

The card keeps tracking when sharing is off. Clotheskin checks saved sharing preferences before each memory note and before returning a reading or dream through an action. Current look covers outfit, hair and makeup. Location, pose, activity and night times stay on the card. With both options off, a successful reading returns “Status updated.”

Built from Kindroid's guide for coding tools ("Making things for a Kin with your own coding tool") and from published programs (Dice Roller, Bunny & Fox BBS, Aurora Alert).

## How it works in Kindroid

```
 Kindroid, every 15 min ──> node main.js ──> run/program.js ──> kin ask / kin tell / kin files
 (schedule trigger)               ^                 │
                                  │                 └──> status.json  (the run writes)
 screen ── update_status ─────────┘                          │
   │                                                         v
   └── settings.json (the screen writes) <───────── screen reads both
```

- **The run is the engine** (`main.js`, `run/program.js`). A schedule trigger (`*/15 * * * *`, on the person's clock) starts it every 15 minutes. Each start reads `settings.json` and `status.json` (at once), erases what may no longer be kept, and checks whether a reading is due; most starts end there, without asking anything. When one is due, it asks the Kin (`kin ask`; the Kin sees 2 days of its chat through `chat:read:2`) and writes the result to `status.json`.
- **The screen is a view and a remote control** (`screen/`). It shows `status.json`, which it re-reads every minute and after each action. It writes only `settings.json`: which Kin, Start/Pause/Stop, the interval, the person's time zone, the theme and the dream options. **Update status** and **Wake now** use the program's one action, `update_status`, which runs the same engine at once. Each file has one writer, so the screen and a run never overwrite each other.
- **The sleep cycle.**
  - **Falling asleep.** The reading question has an optional key `"asleep"`: true when the Kin sleeps or the chat ended with it going to sleep, false when it is awake. With true, or when the pose and action say so ("Lying in bed, sleeping."), the run asks whether it is and when it plans to wake up. Both questions count a chat that ended with the Kin going to sleep as asleep, and a Kin that is still up and will sleep later as awake. The question gives the person's clock ("It is now 23:10 on Friday"), and the answer is JSON: `{"sleeping":true,"wake_at":"07:30"}`.
  - **The night.** The Kin is read once an hour (less often if the interval is longer), in case the story jumps to the morning. An answer that says it sleeps, or only describes how it rests, keeps the night. A clear sign that it is awake ends the night at once: another place or posture, "unable to sleep", something nobody does asleep. Anything else is unclear, such as `"asleep": false` beside a resting pose, "smiling softly" or words the app does not know. The Kin is then read again at the next 15-minute start, and only a second such answer in a row ends the night. Answers within a few minutes count as one, and after hours of Pause or of another Kin the first is forgotten. So waking up can be noticed one reading later. A Kin that confirmed its sleep against its own false is judged by its words. When a night ends this way, the dream is asked at once. Otherwise the dream question comes about 10 minutes before the wake-up time.
  - **The dream.** Then the run asks `{"dream":"…","remembered":"all|most|some|little|nothing"}`. The screen shows the answer as **Last dream**. Only if the person ticked "Tell my Kin its dream" (off by default, on the screen's **Dreams** card, not inside Settings) does the run also tell the Kin with `kin tell --key dream --ttl 24`; with "Let my Kin bring the dream up by itself" turned on, it adds `--reach-out soon`.
  - **The next morning.** The chat usually stays still overnight, so its "asleep" words do not start a new night for 12 hours after a night, 3 hours after a nap, or 1 hour after the Kin said it was not asleep. A clearly awake answer, or two unclear ones in a row, ends the wait after a night or a nap. A wake-up time less than 15 minutes or more than 14 hours away is not believed, and an answer without a time is no error: the readings go on, and sleep is asked again after 3 hours. If that time has passed and the app has not seen the Kin awake since (Start pressed in the morning on an old goodnight), the card does not say that the Kin sleeps. A Kin that was seen awake after it only gave its usual time, so the card says it sleeps.
  - **Waking up early.** Reading the Kin by hand during its night and finding it awake ends the night and asks the dream too, unless one was asked in the last 6 hours. If that question fails, the dream is skipped. A night nobody followed for 12 hours after its wake-up time (another Kin was selected, a long pause) is over without a dream question.
- **Errors.**
  - Service failures show a fixed diagnostic category. If the final status cannot be delivered, the log records only the failure category. Version 0.6.1 clears legacy diagnostic text on the next run that can save the app’s state.
  - **Retries:** a fast Kindroid failure (a 502, a 503, a dropped connection) is tried once more within the run. Errors in a row slow the next try down: 2× from the second, up to 1 hour.
  - **Server warning:** three Kindroid errors in a row show a warning with the time of the next try. A failure that says "maintenance", "scheduled downtime" or "outage" shows a maintenance warning and waits at least 30 minutes. A failing `kin kins` counts like any Kindroid error.
  - **Kin answers:** a wrong answer from the Kin (in character, not JSON) is the Kin's error, not Kindroid's: it slows the readings down without the server warning. The error never quotes the answer.
  - **Storage errors:** only kin's own "404" means the file is absent. The run preserves an unreadable or invalid status file, and the panel keeps the last valid reading it loaded. An explicit write throttle is retried once against the latest document if the run has time. A save that ultimately fails ends the run with `--failed`.
  - **Settings errors:** a failed write restores the last confirmed controls. **Try again** saves the requested settings before another manual update can run.
- **Time.** A run has 2 minutes (`kin.json`). The program keeps to 100 s: each question gets only the time left, and a retry or sleep question that would not fit waits for the next start. The reading is saved before the sleep question, so it is never lost. If anything still hangs, `main.js` ends the run itself at 110 s with `kin end --failed`.
- **Ordering.** Kindroid documents one running invocation per app, with one action waiting while it is busy. Clotheskin re-reads `status.json` before each write and preserves newer observations and scheduling metadata if a stale result reaches storage.
- **Start / Pause / Stop.**
  - **Pause:** nothing is asked; the night and its times are kept, up to 12 hours past the wake-up time.
  - **Stop:** nothing is asked, and the night, the dream and any slowing down are forgotten at once (Stop saves `stoppedAt`; the run and the screen both set aside what is older). The last reading stays.
  - **The ruler:** moving it applies at once. The planned time is the last run plus the current interval, except when errors are slowing things down; then the later try is kept.

### What is stored, and what it costs

- **Stored**, in the program's folder in Kindroid: `settings.json` (your choices) and `status.json`.
  - `status.json` holds, per Kin: the last reading (the card's sentences, each with when it was last said), when it last ran, errors, the night's times, the last dream summary, and `notes`: which notes the Kin was told and when, without their words, so that they can be taken back. The dream is erased from the file after 24 hours (as long as the screen shows it), and Stop erases the night and the dream: every start does this, even while stopped, so within 15 minutes. `notes` stays after Stop until the notes are taken back.
  - Never the chat. For the night, only a fingerprint (hash) of the "asleep" sentence, never the sentence.
  - The screen keeps nothing in the browser.
- **Credits.** Kindroid starts the program every 15 minutes, **even while it is stopped**, and running time uses the person's credits. Each start that has nothing due is a short run: it reads two files and ends. The Kin is asked only when an update is due: once per interval (at most once an hour while it sleeps), plus the sleep and dream questions. The screen says this under the ruler.

## Develop

Requires Node 22+. No dependencies at run time.

```bash
npm start            # the dev harness: http://localhost:5173
npm test             # unit and integration tests (node --test)
npm run test:e2e     # browser tests on the dev harness (Playwright + Chromium)
npm run build        # rebuilds screen/app.js and kin.json (tests fail if either is stale)
```

**Checks before a commit.** The lint and type tools live in `tools/`, with their own lockfile, never in the root
`package.json`: Kindroid installs the root lockfile at every start of a run, so anything there would be installed, and
paid for, every 15 minutes.

```bash
npm run tools        # once: installs ESLint and TypeScript into tools/ (development only)
npm run check        # lint, type check, unit tests with coverage limits, performance budgets, generated files
npm run typecheck    # tsc on the JavaScript (JSDoc types)
npm run test:perf    # performance budgets alone (tests/perf/)
```

The architecture and verification reports are in [docs/refactoring](docs/refactoring/FINAL_REFACTORING_REPORT.md). The [historical refactoring plan](docs/plano-de-refatoracao.md) records earlier decisions.

**The dev harness** (`dev/`) is a stand-in for Kindroid.
- **The real pieces.** It shows the real screen in a 390-point frame and answers its messages (`kins`, `files.read`, `files.write`, `action`) as the guide describes. Actions and the "15-minute start" run the **real** `run/program.js`.
- **The stand-in Kin.** Its answers come from a scene (`dev/scenes.js`), and you can edit them. One scene goes to sleep and dreams.
- **Other controls.** You can attach and detach Kins, make Kindroid "fail" or be "under maintenance", and see every `kin` call.
- **The browser tests** drive the same harness (`window.dev`) with Playwright's clock, so a whole night takes a second.

**The plan for the first test with a real Kin** is `docs/real-kin-test-script.md` (in Portuguese): reading scenes, the night, the automation with the panel closed, and provoked failures. It is generated from the code (`npm run build`), so the sentences it expects are the ones the app shows.

**Trying the run with Kindroid's own `kin` command.** The guide's mock mode records every call without touching anything real:

```bash
curl -fsSO https://downloads.kinusercontent.com/workshop/kin.mjs
npm run try              # a scheduled reading, with KIN_MOCK and KIN_MOCK_ASK
npm run try -- action    # the screen's Update status
```

### Layout

| Path | What |
| --- | --- |
| `kin.json` | the manifest (generated by `scripts/build-manifest.mjs`): schedule trigger, run, screen, one action, `kin:read` + `chat:read:2` |
| `main.js` | the run's entry: stdin → program → always exactly one `kin end` |
| `run/kin.js` | the `kin` command as functions: UTF-8 output read whole, stdin closed, timeouts, a missing file (404) told apart from a failure |
| `run/program.js` | the engine: schedule and action, reading, sleep, dream, errors (no Node imports: it also runs in the harness); what each step does to a Kin's entry is in `src/core/state.js` |
| `run/storage.js`, `run/disclosure.js` | persistence and bounded retry; consent checks and outbound projections |
| `src/core/` | pure parsing, translations of scene observations into persistent readings (`reading.js`), dream and text formatting, scheduling, and the two file schemas (`state.js`) |
| `src/screen/` | the screen's sources: channel to the page; `store.js` (state and actions) and `texts.js` (what it says), tested in Node; `views/` (the page); `announcer.js` (screen reader); `app.js` joins them |
| `screen/` | what Kindroid serves: `index.html`, `app.js` (**generated**: one classic script from `src/`, no modules, checked for features newer than Safari 14.1), `styles.css`, `theme.css` |
| `sample/` | sample `settings.json` and `status.json` for the App Library card's picture |
| `dev/` | the dev harness |
| `tests/` | unit tests, `run-main.test.js` (the real `node main.js` with a stand-in `kin`), `e2e/screen.cjs`, `perf/` (performance budgets), `run-cost.test.js` (the `kin` calls of each kind of start) |
| `tools/` | development tools only (ESLint, TypeScript), outside the root lockfile; `tools/run.mjs` runs them |
| `scripts/` | generators (`screen/app.js`, `kin.json`, `COMO-INSTALAR.md`, the real-Kin test script) and checks |
| `COMO-INSTALAR.md` | how to install and update in Kindroid (generated) |
| `AGENTS.md` | project boundaries, invariants and verification steps for coding agents |
| `docs/` | the real-Kin test script (generated) and the refactoring plan, in Portuguese |
| `prints/` | pictures of the screen in Kindroid |
| `eslint.config.mjs`, `jsconfig.json` | lint (also: no Node in the program and shared logic) and type check settings |

## Send it to Kindroid

The Workshop agent opens each file from GitHub's raw address, **pinned to a commit**, step by step in the same Workshop chat (check the manifest, follow the imports, copy, reread, test). [COMO-INSTALAR.md](COMO-INSTALAR.md) has the messages and expected checks. `npm run install-prompt -- <commit>` prints links, file sizes and checksums from the specified Git revision. Omitting the commit uses the current `HEAD`. The file list includes the runtime lockfile when it exists and follows the imports at that revision.

Then, in Kindroid: Apps → **Waiting for you** → Allow. It reads your Kin's chat, so it always waits for you. To have it follow a Kin, open the app's settings → **Kins** and tick the Kin. Open the screen, pick the Kin of your roleplay, and press **Start**. **Settings** shows the version; a yellow warning says when some files are from another update.

## Confirmed in Kindroid (November 2026)

1. **Saving.** `kin files put <path>` takes the body on stdin (as Kin Bank and Planner do); a missing file is `kin: 404 …` on stderr.
2. **`kin ask`** prints the Kin's answer on stdout, and the questions do not show up in the Kin's chat.
3. **The grants** `kin:read` and `chat:read:2`, the **schedule trigger** every 15 minutes, and the one **action** are accepted. A start with nothing due ends with "Nothing to do yet: next update around 3:27 AM." in the Workshop log.
4. **The screen** loads in the panel and reads and writes its files.
5. **The Kin's answers.** A roleplay model sometimes answers the first readings in character, in the chat's language. So every question is framed as an out-of-character directive (`[DIRECTIVE — OUT OF CHARACTER …]` … `[END DIRECTIVE]`), and an answer that cannot be read is asked once more in the same run with a short correction.
6. **What the chat leaves out.** When the recent chat says nothing about the outfit (or the place, the hair…), the card keeps the last known sentence, marked "seen 2:40 AM", instead of "No outfit described". The reading question has an optional key `"outfit_complete"`: true when the Kin's list is all it wears and carries. Then earlier accessories, hats, bags and socks it does not name are removed, and earlier clothes and shoes too when the list covers the body (a one-piece, a top with a bottom, or naked). A list that forgets a known top or bottom removes nothing. Without the key everything is kept, but the Kin puts down bags, gloves and headphones for its own shower, bath or swim, its sleep and nudity. "Naked" also takes off a scarf, tie, belt or hat, unless the same answer names it.
7. **The App Library review** asked for two things, both done: the Kin is told its dream only if the person turns it on (off by default, on the screen's **Dreams** card), and the dream is erased from `status.json` after a day or after Stop, as the screen says.

8. **Telling the Kin its look** (off by default, on the screen's **Current look** card): after a reading, the run tells the Kin its outfit, hair and makeup with `kin tell --key look-outfit|look-hair|look-makeup --ttl 12`, so it stays consistent in the roleplay. Only what the Kin said just now (never a sentence kept from an earlier reading), only when it changed, and again after the 12 hours have run out: without the note, the Kin has to answer from the chat, so a mistake cannot confirm itself. If the Kin only says that a slot is empty, a note that is still valid is replaced by "not wearing a top", without naming the clothes. A look that goes back and forth waits an hour, and two notes an hour is the most for each part. A refused or failed note waits an hour and is shown on the card. `status.json` keeps only fingerprints and times of what was told. **Taking notes back:** when the look or the dream choice is off, or the app is still stopped after Stop, the next start or Update status takes back the notes of that choice, or those from before Stop, with `kin tell --key <key> --ttl 0`. A look asked for with Update status after Stop stays. What fails is tried again at later starts until the note ends by itself (12 hours for the look, 24 for a dream). A note whose call got no clear answer (a timeout, a server failure) counts as told here. A dream told by 0.6.6 or earlier is not known to the app, so it is not taken back and ends within 24 hours. Scenarios: `tests/look.test.js`, `tests/take-back.test.js`.

Still to watch: whether `kin tell` needs a grant of its own, and whether a note under the same `--key` replaces the last one; the night and the dream with a real Kin over a whole night, and several Kins in one account.

## Limits

- **What it reads.** Location, pose and action, clothing and accessories, hair and makeup (the last two shown only when the Kin describes them).
- **English answers.** The chat may be in any language the Kin understands (the demo scene is Portuguese); the question asks for English, and keys or values that come back in Portuguese are still read.
- **Reading a roleplay model's answer.** A long-memory model (Kindroid's Polaris) often wraps the JSON in narration, echoes the example first, writes "almost JSON" (Python quotes, bare keys, comments), groups slots under "outfit", translates keys, or writes values in the first person ("I'm in the kitchen"). One object per line, one field per line and small JSON slips are read too. A cut-off answer is not, and an answer about something else is asked again. (Code: `src/core/json.js`, `answer.js`, `outfit.js`, `phrases.js`; tests in `bad-answers.test.js`, `blind-review.test.js`, `polaris-what-if.test.js` and `what-if.test.js`, with fuzzing). An answer that copies the format example is rejected.
- **One Kin at a time.** Only the selected Kin is read; the others cost nothing.
