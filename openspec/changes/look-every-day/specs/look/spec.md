# Spec Delta

## Purpose
Porthos looks at one image when Pave asks, and every day at our code and at everything that runs.

## ADDED Requirements

### Requirement: First the proofs, then the look
Before Porthos opens an image that should run, it SHALL check that its proofs (`specs/evidence`) are about exactly this image, and that whoever signed them counts today (`guardrails/rules`). Otherwise it SHALL open nothing, and tell Security.

#### Scenario: Pushed by hand
- **WHEN** somebody pushed an image by hand as `refunds`, and Pave asks for a look
- **THEN** Porthos opens nothing, because nobody can prove where it comes from

### Requirement: On request, while staging runs
When Pave asks about one image, the answer SHALL be there before its 30 minutes in staging are over. A new base is looked at in the run that copies it (`images/copies`).

#### Scenario: Refunds v1.1.0
- **WHEN** `refunds` v1.1.0 starts in staging at 10:00
- **THEN** by 10:30 Porthos has looked, and Leila waited for nothing

### Requirement: Every day at everything that runs
Every day Porthos SHALL look at each image that `deployments` or the package of the clusters (`clusters/delivery`) names. When a name in our registry has moved to another image, it SHALL tell Security.

#### Scenario: New flaw, old image
- **WHEN** a serious flaw in Debian becomes known in the evening
- **THEN** at 06:00 Porthos finds it under `ledger`, which nobody changed for two months

### Requirement: Flaws, old bases, keys and mistakes
Porthos SHALL look for known flaws in the packages of an app and in its base, and for a base that has ended or left the list (`images/approved-list`). In images and in all our repositories, with their history, it SHALL look for keys, passwords, personal e-mail addresses and private network addresses. In our own code it SHALL look for known kinds of mistakes. No rule covers those, so they hold no release up.

#### Scenario: A key in an old commit
- **WHEN** Owen commits the key of the card processor to `payments`, and takes it out a minute later
- **THEN** Porthos finds it, and says in which commit

### Requirement: What opens files can do nothing else
The part that opens images and files SHALL have no right to write, no way to sign, and no way to call anybody. A second part SHALL take only its short answer, write the finding and sign.

#### Scenario: An image that attacks the scanner
- **WHEN** a file in an image takes over the program that reads it
- **THEN** the worst that comes out is one wrong answer, about this image

### Requirement: An unfinished look is not a clean one
Each round SHALL begin with a test image with a known flaw and a false key. When Porthos misses one, can't read an image, has a list of flaws older than two days, or breaks off, it SHALL say "not looked", and never "nothing found".

#### Scenario: The list of flaws does not come
- **WHEN** the newest list of flaws is three days old
- **THEN** there is no "ready", and yesterday's findings stay open

### Requirement: Strangers learn nothing
Every run is public. It SHALL say only at what Porthos looked, and when. What came out SHALL go to `porthos-results`, and a run that found something SHALL look like one that found nothing.

#### Scenario: A stranger reads the run
- **WHEN** a stranger reads everything in this morning's run
- **THEN** they see which apps it looked at, and not which one is weak
