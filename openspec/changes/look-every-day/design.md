# Design

## Context

Security owns Porthos. It opens files that other people made, all day, so it is the tool that strangers would most like to take over. This repository is public, and so is each of its runs. Only the sign-in of its App has been tried.

## Goals / Non-Goals

**Goals:** no release waits for a look. No finding gets out. Whoever takes over the part that reads files gets nothing else.

**Non-Goals:** how Porthos knows a flaw, pull requests (`guardrails/rules`), which images we may use (`images/approved-list`), who puts an app live (`guardrails/approval`), who mends (`agents/upkeep`).

## Decisions

**It runs on GitHub's machines,** a new one for each image, so a file that attacks finds no other image and no machine of ours. Looked at: a program in our cluster. It would open strangers' files next door to production.

**Two jobs.** The first fetches the image, the lists of flaws and the two lists of `guardrails/rules`, then opens the image in a container without a network, a sign-in or a right. It hands over a short answer in a fixed form (JSON Schema). The second checks that form, writes the finding and signs. `images` uses the first alone. Looked at: one job. Then whoever takes over the reading finds the right to sign beside it, and in 2026 a well-known scanner was taken over.

**An App without a key.** GitHub trusts `look.yml` on `main` of this repository, and nothing else: another file, branch or event got no right (tried on 25 December). The App may write issues and signatures, and sits in this repository and in `porthos-results` only. Until the App `sign-in` is there, people sign in through this one (`pave/sign-in`), and what they write that way is never the word of Porthos.

**Pave asks, and a no is said in private.** Pave starts `look.yml` on `main` with the app and the digest. A yes is the signature. A no stands in `porthos-results`, where Pave and `pave-approval` read it, and the run ends as well as any other. Looked at: the build asks for the look. It would need a right in another repository.

**The signature is kept at GitHub with this repository,** not beside the image. For that Porthos would need the right to write in the registry of every app.

**A "ready" is taken back by its number.** `pave-approval` asks GitHub at the yes, and takes no copy from Pave. GitHub can also delete by the image's digest, which would take our build record too. This App can't, because it sits in two repositories only. Looked at: a "ready" for a few hours. Then each yes of the next morning waits for a new look.

**One finding is one issue,** named after the public number of the flaw and the package, so the next look finds it again. Pave believes one only when this App wrote it, because nearly anybody can open an issue somewhere (tried). GitHub's own page keeps one entry for each repository, five for one flaw.

**An exception is tied to its finding in private.** The public file names only the app and the rule. Pave says with its call for which finding it was asked, by a number that tells a stranger nothing. Porthos sees that the exception is open, writes it onto this finding, and never moves it to another.

**Serious and attacked are not our opinion.** Serious: whoever makes the package says so. When they say nothing, 7.0 or more of 10 on the public scale (CVSS). Attacked: it is on the public list of flaws in use that the American agency CISA keeps. Security can add one, never take one off.

**Keys are looked for in what is new.** The first round reads the whole history of each repository. After that it reads only new commits, on every branch.

## Risks / Trade-offs

- [Porthos is wrong, and holds every release up] → One person from Security gives an app time the same day, and two of them mend Porthos.
- [Porthos was taken over and finds nothing] → The test image shows it the next time. Until then the reader, the waiting days for new packages and the 10% of a release still stand.
- [Strangers can look at our public images too] → 14 days are the limit and not the plan. `upkeep` starts in the same hour.
- [The pull request with the fix shows that there was a flaw] → The fix is public by then. Its text says what moves, and not how to attack.
- [On GitHub's free plan `porthos-results` has no rules] → Porthos writes each finding anew at every look, from what it sees. Only the line of an exception stays.

## Not tried yet

- A run that the App `pave` has started, and that signs in without a key.
- How long one image takes, and all of them in one morning.
- Signing from the second job, and a check that accepts this one signer only.
- Taking one signature back, and how soon `pave-approval` sees that.
- A container without a network on GitHub's machine.
- A look for mistakes in our own code, and how many of its findings are wrong.

## Open Questions

- Do findings stay in `porthos-results`, or move to GitHub's own Security tab? The start does not wait for the answer.
