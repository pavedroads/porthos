# Spec Delta

## Purpose
What Porthos finds becomes one finding for each flaw: in a private place, with a last day and with somebody who acts.

## ADDED Requirements

### Requirement: One flaw is one finding
However many apps have a flaw, Porthos SHALL keep one finding for it. It names the flaw, where it sits, every app that has it, when the fix came, by when it has to be gone, and which app has an exception. Found again, the flaw SHALL open no second one.

#### Scenario: One flaw under five apps
- **WHEN** Porthos finds a serious flaw in Debian at 06:00, under both our bases
- **THEN** there is one finding, and it names both bases and all five apps

### Requirement: A new name starts nothing anew
When a repository gets a new name, all that Porthos has written down about it SHALL count for the new name: the line that says whether somebody looked for keys there, and each finding, with its label. Nothing SHALL be told a second time.

#### Scenario: A key that was found under the old name
- **GIVEN** Porthos found a key in the history of `payments`, and Security has seen that the old one is refused
- **WHEN** the repository is called `product-api-payments`, and the next round finds the same key there
- **THEN** it is the same finding, and it stays closed

#### Scenario: A second repository of the same app
- **GIVEN** the repository of `payments` is called `product-api-payments` now
- **WHEN** somebody makes a new repository `payments`, or one called `product-web-payments`, and a key lies there
- **THEN** it is a finding of its own, and it names the repository in which the key lies

### Requirement: An image that others made has one entry
For an image that others made, Porthos SHALL keep one entry for all its flaws, because one thing mends them all: the next version of its maker. It names the image and its version, how many serious flaws have a mend, whether attackers use one, which versions the packages inside need at least, and in one sentence what to do. It goes to Platform and has no last day. Without a flaw that has a mend there SHALL be no entry. It SHALL close by itself when the image is mended or gone.

#### Scenario: Twenty flaws in one Cilium
- **WHEN** the round finds twenty serious flaws with a mend in the image of Cilium
- **THEN** Platform has one entry, and it closes after the round that finds none of them in the next version

### Requirement: Findings are private
Findings SHALL be kept in `security-scanning-results`, the one private repository, which only Security, Pave and `pave-approval` can read. Both programs SHALL believe only what Porthos wrote there. A team SHALL see what concerns its own apps in the portal, after signing in. No board, issue, check or run that strangers can read SHALL say that a flaw is open.

#### Scenario: Ines looks at the findings
- **WHEN** Ines opens the Security tab of `merchant-app`
- **THEN** they see its one open finding and its last day, and nothing about `payments`

### Requirement: The time runs from the fix
A serious flaw SHALL have the 14 days of rule SEC-04, from the day a fix is known. One that attackers already use has none. A flaw without a fix has no limit, and Security looks at it every week. After the limit nothing new SHALL go live with it. What runs goes on, unless Security stops it.

#### Scenario: Attackers use it
- **WHEN** a flaw in `payments` gets onto the public list of flaws in use
- **THEN** from the next look on nothing new goes live with it, and Security is called to decide: go on, pause or block

### Requirement: Whoever can mend it hears of it once
A finding SHALL go to whoever can mend it: Platform for a base, the team for a package or a line of its own. A serious flaw with a fix SHALL start `upkeep` at once (`platform-agents/upkeep`). The teams read about it in the morning, and nobody SHALL be woken, unless attackers already use the flaw.

#### Scenario: Before nine
- **WHEN** Sofia starts work at nine, after that flaw in Debian
- **THEN** one message is waiting: what was found, what `upkeep` did, and what is left

### Requirement: It closes by itself
A flaw's finding SHALL close when nothing that runs has it any more, and in no other way: what somebody closed or changed by hand is right again after the next look. When a flaw does not concern an app, an exception gives time (`security-guardrails/exceptions`).

#### Scenario: Half past three
- **WHEN** `ledger` goes live at 15:30, as the last of the five
- **THEN** the finding closes

### Requirement: A key that was found is changed
A key or a password that Porthos finds SHALL be changed the same day, not only deleted, because somebody may have copied it. Its owner gets the task. The finding SHALL never show it, and stays open until one person from Security has seen that the old one is refused.

#### Scenario: The key of the card processor
- **WHEN** Porthos finds it in the history of `payments` at 06:00
- **THEN** Checkout has the task the same morning: get a new key, and end the old one
