# security-scanning

Looks at every image before it goes live, and every day after that. What it promises, and how far it is: [the spec](openspec/changes/look-every-day/proposal.md), and [what is done and what is not](openspec/changes/look-every-day/tasks.md).

Porthos, our scanner, fetches one image, checks who built it, opens it in a container without a network, and looks for known flaws, keys and passwords. Then it says one of three things: **ready** (signed, for 48 hours), **not ready** (a finding, in private), or **not looked** (never "nothing found").

It is for Security, who own it, and for every team that puts something live: without "ready" nothing reaches production.

## How one look goes

| Job | What it does | What it may do |
|---|---|---|
| `look` | checks the proofs first, then opens the image, and hands over a short answer | read this repository. No right to write, no way to sign |
| `say` | checks the form of that answer, writes the findings in the private repository `security-scanning-results`, signs "ready" | write findings and sign. No program of anybody else runs here |

Pave starts [`look.yml`](.github/workflows/look.yml) with `{app, image}`. Everybody can read the run, so it looks the same whatever comes out: same steps, same lines, same length of time. The short answer is locked with a key that `say` makes for this one run. The run does not say about which image Pave asked.

`app` is the app by its own name, such as `payments`. Its repository is called otherwise. `repositories.yaml` of [`org`](https://github.com/pavedroads/org) says so, and nothing else does: `product-api-payments: checkout`. GitHub keeps an image under the name that the repository had when it was built. So Porthos looks for it under the name of today first, and then under each name that this repository had before (`namesOf` in [`specs`](https://github.com/pavedroads/specs)). It counts only when it was built in this repository: under one of its own names, and with its number at GitHub.

Every day at 05:00 Pave starts it with nothing, and then Porthos looks at everything that runs, at every image that we may build on, and for keys in all our repositories with their whole history. That round signs nothing. It takes a "ready" back when something stands against it now, or when its image has left everything that runs, and it closes the findings that nothing has any more. At 06:37 GitHub's own clock should start a round too, for the day on which Pave is down. It stops at once when one of today has ended well. GitHub may start it hours late: the first one came on 25 December 2026 at 14:13.

## What others made

More than half of the images that we run were made by others, such as Keycloak and Cilium. The daily round finds them in the package of the clusters ([`platform-clusters`](https://github.com/pavedroads/platform-clusters)), wherever a file there names an image by its digest. It looks at each one for known flaws, and for nothing else.

- **One entry for each image,** in `security-scanning-results`, and never one for each flaw. It says which version runs, how many serious flaws have a mend, whether attackers use one, which versions the packages inside need at least, and what to do.
- **It belongs to Platform,** who take the maker's next version. It has no last day. Platform can't read `security-scanning-results`, and Pave does not show them these entries yet. Until it does, Security passes them on.
- **It stops nothing.** There is no "ready" for such an image, and no release waits for it.
- **It closes by itself,** when the image is mended or gone. When no flaw in it has a mend, there is no entry.
- **An image that nobody could fetch or read is told too,** in one entry for all of them. It never counts as fine.

When something can't be reached, or a job breaks off, Porthos says "not looked", for an image and for a repository. Security gets a finding when nobody could look into a repository. When `org` names two repositories for one app, it says "not looked" for each image of this app until the list is clear again, and goes on with all others.

What a stranger can still see: a "ready" is a public signature that names its run, and what stands in staging is public too. So whoever takes the digest from there sees whether it has a "ready". If it has none, although a run that began right after it has ended well, they can guess that Porthos said no. The run itself does not tell them, and they never see what Porthos found.

## What stops a "ready"

- a serious flaw that has had a fix for more than 14 days (the number stands on the card of SEC-04 in [`security-guardrails`](https://github.com/pavedroads/security-guardrails))
- a flaw that attackers already use, from the first day
- a key or a password inside, wherever it lies. The one exception is a package of somebody else in `node_modules`: many bring keys for their own tests, which everybody can read. Security hears of those, and they stop nothing
- a base that has ended or left the list
- an image or a base that Security blocked, and a build by a version that Security has not added
- no proof of where the image comes from. Then Porthos does not even open it

## Try it

You need Node 26, Docker and GitHub's program [`gh`](https://cli.github.com), 2.72 or newer. Nobody has to sign in. Debian and Ubuntu bring an older `gh`.

```bash
npm ci
npm test                  # the parts that a computer can play alone. The tasks below say which scenarios have no test yet
npm run types
```

Look at any public image yourself. It needs no right and no sign-in, and it signs nothing. The list of flaws takes two or three minutes, and 4 GB in your temporary folder until the end. Where that folder lies in memory, put `TMPDIR=/var/tmp` in front. `LOOK_GB` says how much memory the scanner may have:

```bash
LOOK_GB=3 node look/alone.ts docker.io/library/alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2
```

This one has flaws that a newer Alpine mends, so you see what an answer looks like. It ends with 0 when nothing speaks against the image, with 1 when something does, and with 2 when it could not look. With a second image behind the first one it counts only what the second did not have. That is how a new copy of a base is looked at.

## For programs that read what Porthos says

**A yes** is a statement of the type `https://pavedroads.dev/evidence/ready/v1`, kept at GitHub with this repository. Only this signer counts:

```bash
gh attestation verify oci://ghcr.io/pavedroads/<repository>@sha256:... --repo pavedroads/security-scanning \
  --cert-identity https://github.com/pavedroads/security-scanning/.github/workflows/look.yml@refs/heads/main \
  --predicate-type https://pavedroads.dev/evidence/ready/v1 --format json
```

`<repository>` is the place where the image lies: what the repository of the app was called when it was built. Then compare `until` with the clock yourself. Ask with a sign-in: a "ready" that was taken back is gone at once for whoever signs in, and up to a minute later for everybody else.

**A no** is an open issue in `security-scanning-results`, written by `pavedroads-porthos[bot]`, with the label `holds` and the full digest of the image in its text. An image that has a flaw and may go live all the same is named there without its full digest. Each image has its own fix and its own last day there (`images`), because Debian and Alpine mend the same flaw on different days. `fix` and `lastDay` at the top are those of the image whose day comes first.

**An exception** for SEC-04 counts for one finding. Pave names it once, in the ask: `{app, image, exception: {record: "E-12", finding: 41}}`, with the number of the issue. Porthos looks whether Security's file is there, writes the exception onto this finding, and never moves it to another.

**An image that others made** has one open issue with the labels `finding` and `platform`, and never with `holds`. In the last lines `team` is `platform`, and `mends` says for each version what is mended where. Its digest stands there with 12 letters only, so nobody takes it for a no.

**The address of our handbook** in each finding is read anew at every look: the word `handbook` in `words.js` of [`specs`](https://github.com/pavedroads/specs).

**Both answers**, and "not looked", stand in the issue "What Porthos said last" (label `answers`). Its last lines are JSON: `{"refunds@9f2c61d4e07b": {"image", "answer": "ready" | "holds" | "not-looked", "why", "looked", "until", "ready"}}`. An app stands there by its own name. Each of our repositories has a line too, by the name that it has at GitHub today, such as `code/security-scanning`, and so has each image that others made: "looked" or "not-looked". When a repository gets a new name, its line and its findings go on under it.

## Where the rest is written

[Why and what](openspec/changes/look-every-day/proposal.md), [how](openspec/changes/look-every-day/design.md), [what is done and what is not](openspec/changes/look-every-day/tasks.md). The spec was written first, and it is what we build against.

A change goes in by pull request. A person brought out the first version by hand. Every later one is made by Pave, from `main`, after a yes.

This repository belongs to Security. It is one of several that make up [Paved Roads](https://github.com/pavedroads), a small and complete example of a developer platform. Licence: [MIT](LICENSE). The flaws come from [Grype](https://github.com/anchore/grype), the kinds of keys from [Trivy](https://github.com/aquasecurity/trivy), and the flaws in use from [CISA](https://www.cisa.gov/known-exploited-vulnerabilities-catalog).
