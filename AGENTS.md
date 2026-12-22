# Clotheskin development instructions

Clotheskin follows one selected Kin's current roleplay. Preserve temporal continuity, keep user consent explicit, and keep schedule, storage and model calls economical. Start new work from the current `main` unless the task names another branch. Preserve existing work and keep commits focused. Use clear English for identifiers, comments, JSDoc, commit messages and prompts to the Kin or Workshop. Write owner-facing reports in Brazilian Portuguese.

## Version 2

The app is being rebuilt in `v2/`, one module at a time: read [v2/README.md](v2/README.md), the module contracts in `v2/docs/modules/` and the [commit guide](v2/docs/guides/commits.md) before working there. The rest of this file is about 0.6.8, which stays unchanged until version 2 is approved in the real app. KiStates (`Varg67/v1-beta`) is a read-only reference.

## Boundaries and invariants

- `kin.json` declares the Workshop entry, schedule, panel and user action. `main.js` parses stdin and finalizes the run. `run/kin.js` is the Node CLI adapter. Keep the engine and core independent of Node so tests and the browser harness can run production logic.
- The screen writes `settings.json`, and the run writes `status.json`. Preserve schema `v: 1` and compatible existing data. Distinguish a missing document from unreadable contents or failed I/O. Keep edits to temporal and persistence behavior covered by state-transition and fault tests.
- Keep the current observation distinct from the card's carried-forward state. Inspect every outbound path when changing sharing. Recheck saved consent before notes and action details, and leave errors and logs free of scene text, raw service diagnostics and secrets.
- Keep the root package free of runtime dependencies and install hooks. Development tools belong in `tools/`. The panel compiles named relative imports into a classic script, with the compatibility subset enforced by the bundler. Use the frame channel for platform I/O.
- Edit the source of `kin.json`, `screen/app.js`, `COMO-INSTALAR.md` and `docs/real-kin-test-script.md`, then run `npm run build`. Keep `APP_VERSION`, `package.json` and the root lockfile aligned for a release. Install from a pinned commit using the generated guide.

## Before handing off a change

```sh
npm run tools
npm run build
npm run check
npm run test:e2e
```

Install development tools once for a checkout. Add focused regression tests for deliberate contract changes. Check manifest actions, generated assets, serialized fields, CSS selectors and frame messages before removing code. Record the revision and test environment. Browser mocks and the official CLI mock provide local evidence, and Workshop acceptance needs a run in the real app.

## Agent team

Behaviour changes and releases go through the team in `.claude/agents/`, in the order of the [team skill](.claude/skills/team/SKILL.md): the orchestrator (main session) leads the investigator, three builders (programmer, backend-engineer, frontend-engineer) and four reviewers (workshop-specialist, regression-guard, blind-tester, fact-checker). The owner approves fixes and releases. Whoever writes a fix never approves it. Cases and the [score](docs/team/PLACAR.md) are in `docs/team/`. `npm run compare -- <git ref>` runs the phrases of `tests/phrases/corpus.json` in an earlier revision and in the working tree and prints every result that changed. Add the phrases of each defect and their look-alikes there.

See [architecture](docs/refactoring/ARCHITECTURE.md), [decisions](docs/refactoring/ARCHITECTURAL_DECISIONS.md), [code standards](docs/refactoring/CODE_STANDARDS.md) and the [installation guide](COMO-INSTALAR.md).
