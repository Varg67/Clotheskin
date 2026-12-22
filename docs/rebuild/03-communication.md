# Rebuild, module 2: communication

A draft for the owner (22 Dec 2026). Nothing is built. Sources: Kindroid's Workshop guide (lines 122-141), the official `kin.mjs`, and KiStates (`src/core/communication/`, `needsTells.js`, `needsCommunication.js`).

## Two directions

- **Ask** (`kin ask`): the app asks, the Kin answers, only the app sees the answer. Up to 8,000 characters. This is where the closed JSON prompts go. An ask has no key.
- **Tell** (`kin tell`): the app gives the Kin a fact. Up to 1,000 characters, "rarely, never every run". Nothing comes back but that it was accepted. A tell can have a key.

## What a key does

A key is the label of a drawer that holds one fact.

- Same key, new text: the new fact replaces the old one. Without a key both stay.
- `--ttl` says how many hours it lasts: 24 by default, at most 168.
- `--key name --ttl 0`: the fact is taken back at once.
- At most 40 characters: letters, digits, `.`, `-`, `_`. The mock does not check this, so the app must.
- Sending the same key again after a lost connection should leave one fact, not two.

KiStates uses one key per subject (`needs.energy`) and a second one for a passing event (`needs.energy.event`), so both can be in place. It saves "may have been sent" before each tell, sends nothing while the same text is in place, renews before the end, and takes back what is no longer true.

## Proposal

- `ask(question, fields)`: sends a closed prompt and returns one checked value per field. Anything that is not the JSON, repeats the template or is not one of the options is `unknown`. Texts are kept as the Kin wrote them.
- `tell(key, text, hours)` and `takeBack(key)`, with the notes in `state.json`: `told: { key: { text, until, sure } }`, saved before the call.
- Stop takes back every key. Pause leaves them until they end.
- The errors, time limits and second tries are those of the clock.

## What must not happen

A tell is seen by the Kin in the next ask, with `--no-chat` too. If the app tells "you wear a white shirt" and then asks "still the same outfit?", the Kin can answer yes because of the app and not because of the chat. So what is asked with yes or no should not also be told.

## To decide

Which subjects get a key. The owner decided that a confirmed outfit is only shown in the panel. Proposal: outfit and place without a key; sleep and dream with one (`clotheskin.sleep`, `clotheskin.dream`).

## Only the real Kindroid can prove

How strongly the Kin follows a fact, and whether two apps with the same key disturb each other (the names start with `clotheskin.` for that reason).
