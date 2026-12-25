# Proposal

## Why

An image that was fine in May can have a known hole in July, although nobody touched it. So something has to look every day, and tell whoever can mend it, once and in private. And a release needs an answer that a program can check.

## What Changes

- Porthos, our scanner, looks at one image when Pave asks, while staging runs, and every day at our code and at everything that runs.
- It first checks where an image comes from. Then it looks for known flaws, for keys and passwords, for bases that have ended, and in our own code for mistakes.
- It signs "ready" for one image and for 48 hours. When it can't answer, two named people sign in its place.
- One flaw is one finding, however many apps have it: in private, with a last day, and with somebody who mends it.
- What others made and we run is looked at for known flaws. Each such image has one entry, for Platform, and it holds no release up.
- A serious flaw with a fix starts `upkeep` at once. The finding closes by itself.

## Capabilities

### New Capabilities

- `look`: what Porthos looks at and when, what it looks for, and why the part that reads files can do nothing else
- `ready`: the signed answer for one image, how long it counts, what stops it, and who signs when Porthos can't answer
- `findings`: one finding for one flaw, where it is kept, its last day, who hears of it, how it closes

### Modified Capabilities

None. This is the first change.

## Impact

- Every release: without "ready" there is no permit for production (`security-guardrails/approval`).
- Pave asks for the look, starts the daily one and shows what came out (`platform-pave/releases`, `platform-pave/clock`, `platform-pave/portal-pages`).
- A new base is looked at before it is copied (`platform-images/copies`).
- It leans on `specs/evidence`, on the card of SEC-04 and the two lists (`security-guardrails/rules`), on the build record and parts list of `platform-workflows/app-build`, and on `platform-agents/upkeep`.
- Since 25 December GitHub trusts `look.yml` on `main` for the App `porthos`.
- It costs nothing, because GitHub's machines are free for a public repository.
