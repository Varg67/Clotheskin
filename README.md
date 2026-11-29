# Clotheskin

A Kindroid app that follows your Kin in the current roleplay. It asks the Kin where it is, how it is positioned, what it is doing, what it is wearing, and its hair and makeup, and shows **short sentences**:

> **Location** In the living room.
> **Pose and action** Standing, adjusting her collar.
> **Outfit** Wearing a leather jacket, a perfumed white shirt and blue jeans.
> **Hair** Up in a messy bun. *(and **Makeup**, when the Kin says)*

It can do this by itself every 15 minutes to 4 hours, and it follows the Kin's nights. When you ask, it also makes a **picture of the look**: the Kin in the outfit on the card, alone, with you or with another of the app's Kins. When the Kin falls asleep it asks when it will wake up and leaves it alone until then. In the morning it asks what it dreamt and how much it still remembers. With your permission, it also tells the Kin its dream, so the Kin can remember it during the day.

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
  - **Falling asleep.** When the pose and action say the Kin is asleep ("Lying in bed, sleeping."), the run asks whether it is and when it plans to wake up. The question gives the person's clock ("It is now 23:10 on Friday"), and the answer is JSON: `{"sleeping":true,"wake_at":"07:30"}`.
  - **The night.** Nothing is asked until about 10 minutes before the wake-up time.
  - **The dream.** Then the run asks `{"dream":"…","remembered":"all|most|some|little|nothing"}`. The screen shows the answer as **Last dream**. Only if the person ticked "Tell my Kin its dream" (off by default, on the screen's **Dreams** card, not inside Settings) does the run also tell the Kin with `kin tell --key dream --ttl 24`; with "Let my Kin bring the dream up by itself" turned on, it adds `--reach-out soon`.
  - **The next morning.** The chat usually stays still overnight, so the same "asleep" sentence does not start a new night. A wake-up time less than 15 minutes or more than 14 hours away is not believed, and the readings go on.
  - **Waking up early.** Reading the Kin by hand during its night and finding it awake ends the night.
- **Errors.**
  - Service failures show a fixed diagnostic category. If the final status cannot be delivered, the log records only the failure category. Version 0.6.1 clears legacy diagnostic text on the next run that can save the app’s state.
  - **Retries:** a fast Kindroid failure (a 502, a 503, a dropped connection) is tried once more within the run. Errors in a row slow the next try down: 2× from the second, up to 1 hour.
  - **Server warning:** three Kindroid errors in a row show a warning with the time of the next try. A failure that says "maintenance", "scheduled downtime" or "outage" shows a maintenance warning and waits at least 30 minutes. A failing `kin kins` counts like any Kindroid error.
  - **Kin answers:** a wrong answer from the Kin (in character, not JSON) is the Kin's error, not Kindroid's: it slows the readings down without the server warning. The error never quotes the answer.
  - **Nothing lost:** a file that exists but cannot be read is never written over (only kin's own "404" means "no file yet"). A save that fails ends the run with `--failed`.
- **Time.** A run has 2 minutes (`kin.json`). The program keeps to 100 s: each question gets only the time left, and a retry or sleep question that would not fit waits for the next start. The reading is saved before the sleep question, so it is never lost. If anything still hangs, `main.js` ends the run itself at 110 s with `kin end --failed`.
- **Two runs at once** (a scheduled start and Update status): each save re-reads `status.json`. The night goes to the run that changed it (one that asked the dream question beats one that only read "still asleep"). The newest reading and dream are kept.
- **The picture of the look** (the **Picture of this look** card, grant `kin:picture`). Only when the person presses **Make a picture**, never by itself: it is paid from their selfie allowance, and a picture with others may cost more.
  - **The scene** is built from the card's sentences (`src/core/picture-scene.js`): the place, the pose and action and the outfit, never the hair or makeup (the guide: the app adds the Kin's face, hair, body and style, and words can fight them). Each person is called by name, which places them (left to right: the Kin, then each companion); the person's name is optional ("the person" without it).
  - **Who is in it:** "With me" (`--with me`, the person's persona avatar) and the app's other attached Kins, three people in all at most. A Kin that is not attached is left out.
  - **Made without blocking the run:** `kin picture --no-wait` returns a job, saved at once in `status.json`; the run then waits with `kin media <job>` for the time it has left. If the picture is not ready, every later start (even while stopped) looks once with `kin media <job> --no-wait` (exit 3: not ready), and **Check the picture** follows the same job instead of paying for another. One not made after 30 minutes is given up.
  - **Kept:** only the last picture, in the program's folder; a new one replaces it (`kin files rm` of the old file: files kept cost credits). **Delete picture** removes the file and its record. Stop does not erase it. The screen reads it with `files.read` `as: "blob"` and shows it from an object URL.
  - A picture never touches the reading, its errors or its schedule, and it puts nothing in the Kin's chat.
- **Start / Pause / Stop.**
  - **Pause:** nothing is asked; the night and its times are kept.
  - **Stop:** nothing is asked, and the night, the dream and any slowing down are forgotten at once (Stop saves `stoppedAt`; the run and the screen both set aside what is older). The last reading stays.
  - **The ruler:** moving it applies at once. The planned time is the last run plus the current interval, except when errors are slowing things down; then the later try is kept.

### What is stored, and what it costs

- **Stored**, in the program's folder in Kindroid: `settings.json` (your choices, and your name for pictures if you give it) and `status.json`, plus the last picture of the look if you made one.
  - `status.json` holds, per Kin: the last reading (the card's sentences, each with when it was last said), when it last ran, errors, the night's times, and the last dream summary. The dream is erased from the file after 24 hours (as long as the screen shows it), and Stop erases the night and the dream: every start does this, even while stopped, so within 15 minutes.
  - Never the chat. For the night, only a fingerprint (hash) of the "asleep" sentence, never the sentence.
  - The screen keeps nothing in the browser.
- **Credits.** Kindroid starts the program every 15 minutes, **even while it is stopped**, and running time uses the person's credits. Each start that has nothing due is a short run: it reads two files and ends. The Kin is asked only when an update is due: once per interval, plus the sleep and dream questions. The screen says this under the ruler. Since November 2026, fetching the app's own code at each start is not counted as data, and an empty answer from the Kin is not charged. A picture is paid from the selfie allowance, only when asked for.

## Develop

Requires Node 22+. No dependencies at run time.

```bash
npm start            # the dev harness: http://localhost:5173
npm test             # unit tests (node --test), ~180 checks, a few seconds
npm run test:e2e     # browser tests on the dev harness (Playwright + Chromium)
npm run build        # rebuilds screen/app.js and kin.json (tests fail if either is stale)
```

**Checks before a commit.** The lint and type tools live in `tools/`, with their own lockfile, never in the root
`package.json`: Kindroid installs the root lockfile at every start of a run, so anything there would be installed every
15 minutes (the install's data is not counted, but its running time is).

```bash
npm run tools        # once: installs ESLint and TypeScript into tools/ (development only)
npm run check        # lint, type check, unit tests with coverage limits, performance budgets, generated files
npm run typecheck    # tsc on the JavaScript (JSDoc types)
npm run test:perf    # performance budgets alone (tests/perf/)
```

The refactoring plan, with what was measured, is `docs/plano-de-refatoracao.md` (in Portuguese).

**The dev harness** (`dev/`) is a stand-in for Kindroid.
- **The real pieces.** It shows the real screen in a 390-point frame and answers its messages (`kins`, `files.read`, `files.write`, `action`) as the guide describes. Actions and the "15-minute start" run the **real** `run/program.js`.
- **The stand-in Kin.** Its answers come from a scene (`dev/scenes.js`), and you can edit them. One scene goes to sleep and dreams.
- **Other controls.** You can attach and detach Kins, make Kindroid "fail" or be "under maintenance", and see every `kin` call.
- **The browser tests** drive the same harness (`window.dev`) with Playwright's clock, so a whole night takes a second.

**The plan for the first test with a real Kin** is `docs/real-kin-test-script.md` (in Portuguese): reading scenes, the night, the automation with the panel closed, and provoked failures. It is generated from the code (`npm run build`), so the sentences it expects are the ones the app shows.

**Trying the run with Kindroid's own `kin` command.** The guide's mock mode records every call without touching anything real:

```bash
curl -fsSO https://downloads.kinusercontent.com/workshop/kin.mjs
npm run try              # a scheduled start, with KIN_MOCK and KIN_MOCK_ASK
npm run try -- action    # the screen's Update status
```

### Layout

| Path | What |
| --- | --- |
| `kin.json` | the manifest (generated by `scripts/build-manifest.mjs`): schedule trigger, run, screen, one action, `kin:read` + `chat:read:2` + `kin:picture` |
| `main.js` | the run's entry: stdin → program → always exactly one `kin end` |
| `run/kin.js` | the `kin` command as functions: UTF-8 output read whole, stdin closed, timeouts, a missing file (404) told apart from a failure |
| `run/program.js` | the engine: schedule and action, reading, sleep, dream, errors (no Node imports: it also runs in the harness); what each step does to a Kin's entry is in `src/core/state.js` |
| `src/core/` | shared logic: reading the Kin's answers (`json.js`, `outfit.js`, `phrases.js`, with every key it understands in `vocabulary.js`), prompts, sleep (`sleep.js`, the run's; `dream.js`, shared with the screen), the picture (`picture.js`, its record; `picture-scene.js`, the run's scene), schedule, time zones, the two files and what a run does to an entry (`state.js`), text helpers (`text.js`) |
| `src/screen/` | the screen's sources: channel to the page; `store.js` (state and actions) and `texts.js` (what it says), tested in Node; `views/` (the page); `announcer.js` (screen reader); `app.js` joins them |
| `screen/` | what Kindroid serves: `index.html`, `app.js` (**generated**: one classic script from `src/`, no modules, checked for features newer than Safari 14.1), `styles.css`, `theme.css` |
| `sample/` | sample `settings.json` and `status.json` for the App Library card's picture |
| `dev/` | the dev harness |
| `tests/` | unit tests, `run-main.test.js` (the real `node main.js` with a stand-in `kin`), `e2e/screen.cjs`, `perf/` (performance budgets), `run-cost.test.js` (the `kin` calls of each kind of start) |
| `tools/` | development tools only (ESLint, TypeScript), outside the root lockfile; `tools/run.mjs` runs them |
| `scripts/` | generators (`screen/app.js`, `kin.json`, `COMO-INSTALAR.md`, the real-Kin test script) and checks |
| `COMO-INSTALAR.md` | how to install and update in Kindroid (generated) |
| `CLAUDE.md` | the project's rules for any Claude session working on it |
| `docs/` | the real-Kin test script (generated) and the refactoring plan, in Portuguese |
| `prints/` | pictures of the screen in Kindroid |
| `eslint.config.mjs`, `jsconfig.json` | lint (also: no Node in the program and shared logic) and type check settings |

## Send it to Kindroid

One way, the one that worked: the Workshop agent opens each file from GitHub's raw address, **pinned to a commit**, step by step in the same Workshop chat (check that it reads the manifest, follow the imports, copy, reread the copy, test). `COMO-INSTALAR.md` (in Portuguese, generated by `npm run build`) has the messages and the right answers; after a push, `npm run install-prompt` prints them with the commit filled in, plus each file's size and SHA-256. The file list is computed from the imports, so a new module is never left out, and a test keeps it equal to the files in the app's folders.

Then, in Kindroid: Apps → **Waiting for you** → Allow. It reads your Kin's chat (and, since 0.7.0, makes pictures of it), so it always waits for you. The Workshop chat now takes messages while the agent is building or testing, answers questions without rebuilding, and keeps what it had checked when stopped; the app's **App** tab shows its code, a download and an undo. `COMO-INSTALAR.md` says how to use each during an install. To have it follow a Kin, open the app's settings → **Kins** and tick the Kin. Open the screen, pick the Kin of your roleplay, and press **Start**. **Settings** shows the version; a yellow warning says when some files are from another update.

## Confirmed in Kindroid (November 2026)

1. **Saving.** `kin files put <path>` takes the body on stdin (as Kin Bank and Planner do); a missing file is `kin: 404 …` on stderr.
2. **`kin ask`** prints the Kin's answer on stdout, and the questions do not show up in the Kin's chat.
3. **The grants** `kin:read` and `chat:read:2`, the **schedule trigger** every 15 minutes, and the one **action** are accepted. A start with nothing due ends with "Nothing to do yet: next update around 3:27 AM." in the Workshop log.
4. **The screen** loads in the panel and reads and writes its files.
5. **The Kin's answers.** A roleplay model sometimes answers the first readings in character, in the chat's language. So every question is framed as an out-of-character directive (`[DIRECTIVE — OUT OF CHARACTER …]` … `[END DIRECTIVE]`), and an answer that cannot be read is asked once more in the same run with a short correction.
6. **What the chat leaves out.** When the recent chat says nothing about the outfit (or the place, the hair…), the card keeps the last known sentence, marked "seen 2:40 AM", instead of "No outfit described".
7. **The App Library review** asked for two things, both done: the Kin is told its dream only if the person turns it on (off by default, on the screen's **Dreams** card), and the dream is erased from `status.json` after a day or after Stop, as the screen says.

8. **Telling the Kin its look** (off by default, on the screen's **Current look** card): after a reading, the run tells the Kin its outfit, hair and makeup with `kin tell --key look-outfit|look-hair|look-makeup --ttl 12`, so it stays consistent in the roleplay. Only what the Kin said just now (never a sentence kept from an earlier reading), only when it changed, and again before the 12 hours run out. A refused or failed note waits an hour and is shown on the card. `status.json` keeps only a fingerprint and the time of what was told. Scenarios: `tests/look.test.js`.

9. **Messages from apps** (the dream's `--reach-out soon`) arrive even when the Kin's own proactive messages are off (Kindroid, November 2026); the **Dreams** card says so.

Still to watch: the picture of the look with a real Kin (how long it takes, what it costs, whether the outfit in the picture follows the scene); whether `kin tell` needs a grant of its own, and whether a note under the same `--key` replaces the last one; the night and the dream with a real Kin over a whole night, and several Kins in one account.

## Limits

- **What it reads.** Location, pose and action, clothing and accessories, hair and makeup (the last two shown only when the Kin describes them).
- **English answers.** The chat may be in any language the Kin understands (the demo scene is Portuguese); the question asks for English, and keys or values that come back in Portuguese are still read.
- **Reading a roleplay model's answer.** A long-memory model (Kindroid's Polaris) often wraps the JSON in narration, echoes the example first, writes "almost JSON" (Python quotes, bare keys, comments), groups slots under "outfit", translates keys, or writes values in the first person ("I'm in the kitchen"). All of that is read (`src/core/json.js`, `outfit.js`, `phrases.js`; tests in `polaris-what-if.test.js` and `what-if.test.js`, with fuzzing). An answer that copies the format example is rejected.
- **One Kin at a time.** Only the selected Kin is read; the others cost nothing. Another Kin in a picture is placed by name only: its outfit is its own look, not read from the chat.
- **Size.** The app's files hold about 270,000 characters, well under the ~600,000 past which the App Library's review is done in parts at its maker's cost (a test keeps it under half of that).
