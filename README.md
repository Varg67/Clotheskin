# Clotheskin

A lightweight Kindroid app that reads your Kin's recent chat and displays a concise scene snapshot:

- **Location** — e.g. *In the living room.*
- **Pose & action** — e.g. *Sitting on the sofa, drinking warm coffee.*
- **Outfit & makeup** — e.g. *Wearing a leather jacket, a white cotton shirt, dark blue jeans and ankle boots, with soft eyeliner and berry lipstick.*

When your Kin falls asleep in the scene, **Clotheskin** automatically pauses scheduled updates until wake-up time (or until you press **Resume scene** / **Update status**) to preserve roleplay continuity.

## Structure

Built in the same minimal layout as working Kindroid Workshop apps (*Aurora Alert*, *Bunny & Fox BBS*, *Status Bar*):

```text
.
├── kin.json             # Kindroid manifest (schedule trigger, run entry, panel screen, update_status action, grants)
├── main.js              # Self-contained Node 22 run entry (zero external dependencies)
├── screen/
│   ├── index.html       # Panel HTML entry
│   ├── styles.css       # Warm coral & Sage green themes
│   └── app.js           # Non-blocking postMessage bridge & UI
└── sample/
    ├── settings.json    # Sample settings for App Library preview
    └── status.json      # Sample status for App Library preview
```

## Setup in Kindroid Apps

1. Import or send the repository to Kindroid Apps.
2. In Kindroid Apps, approve the app under **Waiting for you** (`kin:read` and `chat:read:2`).
3. Open **Settings → Kins** for Clotheskin and tick the Kin(s) you want to follow.
4. Open the **Clotheskin** panel and press **Update status** (or press **Start** under Automatic update).
