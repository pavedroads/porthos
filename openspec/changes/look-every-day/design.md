# Design

## Context

Security owns Porthos, our scanner. It opens files that other people made, all day, so it is the tool that strangers would most like to take over. This repository is public, and so is each of its runs. What was tried, and what was not, stands at the end of this page.

## Goals / Non-Goals

**Goals:** no release waits for a look. No finding gets out. Whoever takes over the part that reads files gets nothing else.

**Non-Goals:** how Porthos knows a flaw, pull requests (`security-guardrails/rules`), which images we may use (`platform-images/approved-list`), who puts an app live (`security-guardrails/approval`), who mends (`platform-agents/upkeep`).

## Decisions

**It runs on GitHub's machines,** a new one for each image of ours, so a file that attacks finds no other image and no machine of ours. Looked at: a program in our cluster. It would open strangers' files next door to production.

**Two jobs.** The first fetches the image, the lists of flaws and the two lists of `security-guardrails/rules`, then opens the image in a container without a network, a sign-in or a right. It hands over a short answer in a fixed form (JSON Schema). The second checks that form, writes the finding and signs. `platform-images` uses the first alone. Looked at: one job. Then whoever takes over the reading finds the right to sign beside it, and in 2026 a well-known scanner was taken over.

**An App that needs no key.** GitHub trusts `look.yml` on `main` of this repository, and nothing else: another file, branch or event got no right (tried on 25 December). The App may write issues and signatures, and sits in this repository and in `security-scanning-results` only. Until the App `sign-in` is there, people sign in through this one (`platform-pave/sign-in`), and what they write that way is never the word of Porthos.

**Pave asks, and a no is said in private.** Pave starts `look.yml` on `main` with the app and the digest. A yes is the signature. A no stands in `security-scanning-results`, where Pave and `pave-approval` read it, and the run ends as well as any other. Looked at: the build asks for the look. It would need a right in another repository.

**The signature is kept at GitHub with this repository,** not beside the image. For that Porthos would need the right to write in the registry of every app.

**A "ready" is taken back by its number.** `pave-approval` asks GitHub at the yes, and takes no copy from Pave. GitHub can also delete by the image's digest, which would take our build record too. This App can't, because it sits in two repositories only. Looked at: a "ready" for a few hours. Then each yes of the next morning waits for a new look.

**One finding is one issue,** named after the public number of the flaw and the package, so the next look finds it again. Pave believes one only when this App wrote it, because nearly anybody can open an issue somewhere (tried). GitHub's own page keeps one entry for each repository, five for one flaw.

**An exception is tied to its finding in private.** The public file names only the app and the rule. Pave says with its call for which finding it was asked, by a number that tells a stranger nothing. Porthos sees that the exception is open, writes it onto this finding, and never moves it to another.

**Serious and attacked are not our opinion.** Serious: whoever makes the package says so. When they say nothing, 7.0 or more of 10 on the public scale (CVSS). Attacked: it is on the public list of flaws in use that the American agency CISA keeps. Security can add one, never take one off.

**Keys are looked for in the whole history, every day.** A repository takes a few seconds, so nobody has to remember how far the last round came. What we wrote ourselves comes first: branches, tags and pull requests from our own branches. Pull requests from outside get a look of their own afterwards, with their own limits.

**A key is named by a short checksum, not by its place.** So a second key in the same file is a second finding, and a key that moves with each build stays one. The checksum has eight letters: enough to tell our keys apart, too few to find a key with.

**What others made has one entry for each image.** Platform can only take the maker's next version, and that mends everything at once. Looked at: one finding for each flaw, as for our apps. That would be hundreds of issues with one and the same thing to do. About 14 of these images share one machine, one after the other, each in a container of its own. A machine for each would take GitHub's machines from somebody's release for half an hour more. Nothing hangs on these answers but the entries for Platform.

**The list comes from every file of the clusters,** and not from a few that we know. So an image is found wherever somebody starts one. A name in our own registry that no repository of ours builds is on the list too. Then nobody can prove where it comes from, and Security hears of it.

**An app has one name, and its images may lie under several.** `org/repositories.yaml` says how the repository of an app is called today, and `namesOf` in `specs` how it was called before. The image, its record and its certificate have the name of the day on which it was built, and nothing changes that later. So Porthos looks under each of them, today's first, and the record may say any of them. It need not be the one under which the image lies: a build that runs while the name changes pushes with the old one and signs with the new one. The number of the repository stands in the certificate too, and it has to be the one that GitHub gives today. So a new repository with an old name counts for nothing. Whatever is no app in that list is no app here. Looked at: only today's name. Then each image from before is one that nobody can prove, and nothing could go back to it. Looked at too: any name that ends with the app's. Then somebody else's repository counts for `payments`.

**No job installs a package, and one file is run that lies in another repository:** `words.js` of `specs`, which says how a repository is called after its app. The workflow fetches it at the commit that `package.json` names, and a test compares the two. The file brings in no other. Looked at: our own copy of that rule. It would be the second list of what no app can be called.

**The address of the handbook stands in one place,** `words.js` in `specs`. The job that writes reads it there as text and runs nothing. When it can't be read, the last address that we knew counts.

**Only a real answer is a no.** Porthos fetches the statements, the image's list of files and the keys of the signing service itself, and says "not looked" when one of them does not come. GitHub's command then compares them without a network. Before a no counts, it has to say yes to a statement that we know is good.

**Each image keeps the days of its own maker.** Debian and Alpine mend the same flaw on different days, and the 14 days run from the fix that this image can take.

## Risks / Trade-offs

- [Porthos is wrong, and holds every release up] → One person from Security gives an app time the same day, and two of them mend Porthos.
- [Porthos was taken over and finds nothing] → The test image shows it the next time. Until then the reader, the waiting days for new packages and the 10% of a release still stand.
- [A "ready" is a public signature, and what stands in staging is public too] → Whoever takes the digest from there sees that a "ready" is missing. A "ready" also names the run that made it. So when a run began right after the change and ended well, and no "ready" names it, they can guess that Porthos said no to this image. They never see what it found. To hide that as well, the answer would have to be locked, or lie in `security-scanning-results`, for a yes and a no alike. `platform-pave` and `pave-approval` would have to read it there.
- [Strangers can look at our public images too] → 14 days are the limit and not the plan. `upkeep` starts in the same hour.
- [The pull request with the fix shows that there was a flaw] → The fix is public by then. Its text says what moves, and not how to attack.
- [The scanner takes a Go package without a version for older than everything, and names flaws from years ago] → In images of others, a fix from before the day of that commit does not count. When it is missing on a side branch, we miss the flaw there.
- [The scanner knows the packages inside an image, and hardly ever a newer version of the program itself] → The entry says so. It names the versions that the maker has to build with, and Platform compares them with the maker's notes.
- [The scanner knows the mend in the line of versions that is there, and in a newer line the same flaw may be mended later] → The entry says "at least". `look/alone.ts` shows what is in a newer version before anybody takes it, and the next daily look sees it anyway.
- [A file in an image of others takes over the machine that it shares] → Then up to 14 answers can be wrong. They are locked one by one, they hold no release up, and the next round makes them anew.
- [A key in `node_modules` stops nothing] → Packages of others bring keys for their own tests, and no exception helps against a key. Security hears of each one, once for each package.
- [An App can have a private key, and whoever holds one acts as the App] → GitHub trusts `look.yml` without a key, so Porthos needs none. A key could write findings and take a "ready" away. It could never sign one.
- [On GitHub's free plan `security-scanning-results` has no rules] → Porthos writes each finding anew at every look, from what it sees. Only the line of an exception stays.

## Tried on 25 December 2026, at GitHub

- The App `pave` starts the run, and the run is the App `porthos` without a key. A look takes 5 to 8 minutes, depending on how long GitHub lets a job wait. Everything that ran (16 images, 19 repositories) took 12 minutes.
- The second job signs, and `gh attestation verify` accepts only this workflow on `main`.
- A signature is taken back by its number. The build record of the same image stays. Whoever asks with a sign-in sees it at once, everybody else within a minute, because GitHub keeps public answers for 60 seconds.
- GitHub's list of issues shows a new issue about 5 seconds late. So we ask for the numbers that it leaves out, and no finding is written twice.
- A run was broken off in the middle. No finding closed, and the older answer stayed, with its older time.
- Trivy's image is signed by its makers. Grype's is not, but the list of checksums of its release is, and the program in our image is the one from there.
- A shell in the scanner's container can call nobody, finds no sign-in and writes nowhere.

## Not tried yet

- A look for mistakes in our own code, and how many of its findings are wrong.
- An exception that Pave names in its ask, with the file from Security. Our tests play it.
- An image from before the new name of its repository, looked at after it. The twelve images of apps that ran on 25 December were found and proven with a list in which all six repositories have one, which is the minute before GitHub knows it. Six that were built under a new name were looked at that day, one of each app.
- The two people who sign in Porthos' place.

## Open Questions

- Do findings stay in `security-scanning-results`, or move to GitHub's own Security tab? The start does not wait for the answer.
