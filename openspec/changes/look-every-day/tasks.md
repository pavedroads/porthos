# Tasks

## 1. Try first what nobody has tried

- [ ] 1.1 Start a run through the App `pave`. (The sign-in without a key passed on 25 December for the right file, branch and event, and was refused for any other. Since that day GitHub trusts `look.yml` on `main`, and the App `porthos` sits in `security-scanning` and `security-scanning-results` only.) See that the run writes one issue, and that the same workflow on a branch gets no right.
  - Seen: Pave started the run, it wrote its findings, and a branch got no token (401), also under the same file name. Open: the owner looks through the settings of the App once more.
- [ ] 1.2 Look at two images on request, a clean one and one with an old flaw. Measure the time: the test passes when each answer is there within 30 minutes. See that nobody can tell the two runs apart from outside.
  - Seen: 5 minutes each, and the two runs are the same line for line. Open: the "ready" itself is public, see Risks in the design.
- [x] 1.3 Sign "ready" in the second job. See that a check with our signer accepts it, and refuses one from a branch, one from another repository and one for another image.
- [x] 1.4 Take one signature back by its number. See that whoever asks GitHub finds no "ready" any more, that the build record of the same image is still there, and write down how long it takes.
  - 4.7 seconds after the writing job began. Whoever signs in sees it at once, everybody else within a minute.
- [x] 1.5 Open an image in a container without a network, on GitHub's machine. A test file in it tries to call out, to find a sign-in and to write into the repository. See that it can do none of the three.

## 2. The look

- [x] 2.1 Check the proofs first. The test offers an image without a build record, one with the record of another image, one from a build version that is not on the list, and one of our copies. See that only the copy is opened, and that Security is told of the others.
- [x] 2.2 Write the form of the short answer between the two jobs. The test hands over an answer that is too long, one with a field too many, and one about another image. The second job refuses all three.
- [ ] 2.3 Look for known flaws, in five images whose flaws we know: in a package of the app, in Debian, in Java, in none, and one that no list can read. Compare what comes out with what we know.
  - Seen: a package of an app, Debian, and an image without a flaw. Open: Java, and one that no list can read.
- [x] 2.4 Look for keys. Put a false key into an image, a file, an old commit and a forgotten branch. See that all four are found, and that no run and no finding shows the key.
- [ ] 2.5 Look for mistakes in our own code. Put a known kind into a test repository, such as a question to a database that is put together from what a caller typed. See that it is found and holds no release up. Then look at all our repositories, and write down how many findings were wrong.
  - Not begun.
- [ ] 2.6 Look at everything that runs, when `platform-pave/clock` starts it. Compare its list with `platform-deployments` and with the package of the clusters: not one image is missing. Move a name in a test registry, and see that Security is told.
  - Seen: Pave's clock started it. A moved name is found in a test. Compared with the package of the clusters on 25 December: every image that a file names by its digest is on the list, 40 of ours and 56 that others made. A whole round with all of them ended at GitHub on 26 December. Open: a name in our own registry that really moves.
- [ ] 2.7 Put the test image first. Then take the list away, use one that is three days old, and break a run off. See "not looked" each time, and that no finding closes.
  - Seen: a missing list and one of three days, "not looked" both times. A run was broken off at GitHub too, and no finding closed. In tests: a repository that can't be looked at, and a GitHub that can't be reached. Open: after a run that was broken off as a whole nothing says "not looked". The older answer stays, with its older time.
- [x] 2.8 Read a whole run as a stranger: its lines, its files, its names, how long each part took. See that nothing says which app has a flaw.
  - Each of 32 looks took 180 seconds, and nothing but random numbers and checksums differs.
- [ ] 2.9 Let another repository use the first job alone, as `platform-images/copies` needs it. See in a test repository that it finds the flaw in a base there, with no right to write or sign.
  - `look/alone.ts` is there and was tried from a desktop. Open: the run of `platform-images` that uses it.
- [ ] 2.10 Look at what others made. See one entry for each image that has a flaw with a mend, none for the others, and that an image that nobody can read is told. Read five entries against what their makers say. Count that the clusters run nothing that is not on the list.
  - Seen on a desktop, with the programs of `main` and everything that the jobs hand to each other: each of the 56 images was looked at, or told as not looked at. The versions in some of the entries were held against the lists of their makers, and they are right. Whatever ran in the clusters on 25 December was on the list. At GitHub the look at one image, as Pave asks for it, was seen with the same programs, and a whole round with these images on 26 December. Open: five entries of that round, read against what their makers say.
- [ ] 2.11 Look at an image of an app whose repository has another name than the app. The test offers one from before the new name, one from after it, one in the minute between, one whose build ran while the name changed, and those of other repositories. See that only the first four are opened. Then look at a real one from before and from after.
  - Seen: the test. The twelve images of apps that ran on 25 December were found and proven with a list in which all repositories have their new names. Six images that were really built under a new name, one of each app, were looked at on GitHub, and nothing held them up. Open: a real one from before the new name, looked at after it. The daily round does that.
- [ ] 2.12 Look for personal e-mail addresses and private network addresses too, in images and in all our repositories. The test puts one of each into an image and into an old commit. See that both are found, and that no run shows them.
  - Not begun. Keys and passwords are looked for since the first day.

## 3. Ready

- [x] 3.1 Write what stops a "ready": a flaw past its limit, a key, a base that has ended or left the list, and what Security blocked: an image, a base, a build version. The test plays each one, the day before its limit and the day after, with an exception and without. See that E-12 does not help a second flaw in `payouts`, not even when Pave says so.
- [ ] 3.2 Let it end. Set the clock of a test 49 hours on, and see that Porthos looks again before anybody can say yes.
  - Seen in a test: after 48 hours it counts no more. Open: Pave asks again by itself.
- [ ] 3.3 Take it back. In a test, put a flaw of a "ready" image onto the list of flaws in use. See that the next look takes the signature back, and that a yes gives no permit.
  - Seen at GitHub: the signature is gone after a flaw in use was found. Open: the yes that gives no permit, together with `pave-approval`.
- [ ] 3.4 Sign in its place with the test keys of two people, together with `security-guardrails/approval`. See that one alone is refused, two without Security too, and also two after a no, which `pave-approval` reads itself in `security-scanning-results`. See that this image is the first one when Porthos is back.
  - Open: not tried. It takes two people, and there is one real one so far.
- [ ] 3.5 Write the page "Porthos does not answer". See that Daniel can follow it without asking anybody.
  - Open: the handbook has a page for whoever reads "not looked". What Security does when Porthos stays silent is not written there yet.

## 4. Findings

- [ ] 4.1 Keep one finding for one flaw. The test finds the same flaw in five apps, on two days: there is one issue, with five names. Close it by hand, and see it open again after the next look. Write one by hand, and one with the token that a person gets at our sign-in, and see that Pave believes neither.
  - Seen in tests, and at GitHub for one image on two runs. Open: a person's token from our sign-in, together with Pave.
- [x] 4.2 Read the limits from the card of SEC-04. Set the clock of a test to the day a fix came, to day 14 and to day 15, and see "ready" twice, and then a no.
- [ ] 4.3 Tell whoever can mend it. See that a flaw in a base goes to Platform, one in a package to its team, that `upkeep` starts within the hour, and that one message is waiting at nine.
  - Open: a flaw with a fix makes one task for `upkeep`, in apps for practice only so far. The list of the morning is made when somebody opens it, so no message waits at nine. That list in `platform-pave` knows a team by its apps, and Platform and Security have none. So a finding in a base of ours, in a program of ours or in an image that others made is on nobody's list yet.
- [ ] 4.4 Show the findings on each app's page (`platform-pave/portal-pages`). See that Ines sees those of `merchant-app` only, and that somebody who is not signed in sees none.
  - Open: the page Security of an app shows its team the rule and the fix, and others only that something is open (tested in `platform-pave`). Nobody has looked at it with a finding of a real app yet.
- [x] 4.5 Let it close. Take one old image after the other out of production, and see that the finding closes with the fifth, and not before.
- [ ] 4.6 Find a real key of a test service in an old commit. Delete the line, and see that the finding stays open. Change the key, let somebody from Security try the old one, and see that it closes only then.
  - Seen in tests. Open: a real key of a test service.
- [ ] 4.7 Write the pages "You have a finding" and "A key got out". See that somebody from a team can follow each one without help.
  - Open: "A key got out" is in the handbook. Nobody from a team has followed it yet.
- [ ] 4.8 Keep the book through a new name. The test finds a key in a repository, gives the repository a new name, and finds the key again: one finding, with its label, and one line. See the same after a real repository got its new name.
  - Seen: the test, and three rounds on a desktop with a copy of the real book, in which all six repositories of apps got new names: no issue more, none closed or opened, and one line for each repository. Open: a real new name.

## 5. All of it together

- [ ] 5.1 Play one morning with `platform-images`, `platform-agents` and `platform-pave`: a flaw under both bases at 06:00. Compare the day with the scenarios of `findings`, from one finding to five pull requests and to the end of the last old image.
  - Open: not played yet.
- [ ] 5.2 Try to get a "ready" for a bad image, and to learn of an open flaw as a stranger. See that each try is refused, and make a test of each. Somebody who did not build it tries again for a day, as soon as there is such a person.
  - Open: each try that we thought of is refused and has its test. One gap is known: a "ready" is public, so a missing one can be guessed (Risks in the design). Somebody who did not build it still has to try for a day.
