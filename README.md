# porthos

Looks at every image before it goes live, and every day after that.

Porthos fetches one image, checks who built it, opens it in a container without a network, and looks for known flaws, keys and passwords. Then it says one of three things: **ready** (signed, for 48 hours), **not ready** (a finding, in private), or **not looked** (never "nothing found").

It is for Security, who own it, and for every team that puts something live: without "ready" nothing reaches production.

## How one look goes

| Job | What it does | What it may do |
|---|---|---|
| `look` | checks the proofs first, then opens the image, and hands over a short answer | read this repository. No right to write, no way to sign |
| `say` | checks the form of that answer, writes the findings in the private repository `porthos-results`, signs "ready" | write findings and sign. No program of anybody else runs here |

Pave starts [`look.yml`](.github/workflows/look.yml) with `{app, image}`. Everybody can read the run, so it looks the same whatever comes out: same steps, same lines, same length of time. The short answer is locked with a key that `say` makes for this one run. The run does not say about which image Pave asked.

What a stranger can still see: a "ready" is public, because it is a signature at GitHub. An image without one was not asked about, was not looked at, is too old, or got a no. They can't see which.

## What stops a "ready"

- a serious flaw that has had a fix for more than 14 days (the number stands on the card of SEC-04 in [`guardrails`](https://github.com/pavedroads/guardrails))
- a flaw that attackers already use, from the first day
- a key or a password inside
- a base that has ended or left the list
- an image or a base that Security blocked, and a build by a version that Security has not added
- no proof of where the image comes from. Then Porthos does not even open it

## Try it

You need Node 26 and Docker.

```bash
npm ci
npm test                  # every scenario of the spec that a computer can play
npm run types
```

## For programs that read what Porthos says

**A yes** is a statement of the type `https://pavedroads.dev/evidence/ready/v1`, kept at GitHub with this repository. Only this signer counts:

```bash
gh attestation verify oci://ghcr.io/pavedroads/refunds@sha256:... --repo pavedroads/porthos \
  --cert-identity https://github.com/pavedroads/porthos/.github/workflows/look.yml@refs/heads/main \
  --predicate-type https://pavedroads.dev/evidence/ready/v1 --format json
```

Then compare `until` with the clock yourself. Ask with a sign-in: a "ready" that was taken back is gone at once for whoever signs in, and up to a minute later for everybody else.

**A no** is an open issue in `porthos-results`, written by `pavedroads-porthos[bot]`, with the label `holds` and the full digest of the image in its text. An image that has a flaw and may go live all the same is named there without its full digest.

**Both**, and "not looked", stand in the issue "What Porthos said last" (label `answers`). Its last lines are JSON: `{"refunds@9f2c61d4e07b": {"image", "answer": "ready" | "holds" | "not-looked", "why", "looked", "until", "ready"}}`.

## Where the rest is written

[Why and what](openspec/changes/look-every-day/proposal.md), [how](openspec/changes/look-every-day/design.md), [what is done and what is not](openspec/changes/look-every-day/tasks.md). The spec was written first, and it is what we build against.

A change goes in by pull request. A version is made by Pave, like that of every tool of ours.

Porthos is one of several repositories that make up [Paved Roads](https://github.com/pavedroads), a small and complete example of a developer platform. Licence: [MIT](LICENSE). The flaws come from [Grype](https://github.com/anchore/grype), the kinds of keys from [Trivy](https://github.com/aquasecurity/trivy), and the flaws in use from [CISA](https://www.cisa.gov/known-exploited-vulnerabilities-catalog).
