# Spec Delta

## Purpose
Porthos looks at one image when Pave asks, and every day at our code and at everything that runs.

## ADDED Requirements

### Requirement: First the proofs, then the look
Before Porthos opens an image that should run, it SHALL check that its proofs (`specs/evidence`) are about exactly this image, and that whoever signed them counts today (`security-guardrails/rules`). Otherwise it SHALL open nothing, and tell Security.

#### Scenario: Pushed by hand
- **WHEN** somebody pushed an image by hand as `refunds`, and Pave asks for a look
- **THEN** Porthos opens nothing, because nobody can prove where it comes from

### Requirement: An image of an app lies under the name of its repository
An app has one name for good, such as `payments`, and its repository at GitHub is called `product-api-payments`. GitHub keeps each image under the name that the repository had when it was built. So Porthos SHALL look for an image of an app under the name that `org` gives its repository today, and then under each name that this repository had before. In everything that Porthos says, an app has its own name.

#### Scenario: Built before the new name
- **GIVEN** the repository of `payments` got its new name yesterday
- **WHEN** Pave asks about an image from last week, and about one from today
- **THEN** Porthos finds the first one under the old name and the second one under the new name, and opens both

#### Scenario: The minute before the new name
- **WHEN** `org` says the new name already, and GitHub does not know it yet
- **THEN** Porthos finds the image and its proofs under the old name, and Security hears of nothing

### Requirement: Only the repository of the app counts
Each proof of an image SHALL say that it was built in the repository of its app: under one of the names that this repository has or had, and with the number that GitHub gives this repository. No other name and no other number SHALL count.

#### Scenario: A build that runs while the name changes
- **WHEN** the image went out under the old name, and was signed a minute later under the new one
- **THEN** Porthos opens it, because both are names of one repository

#### Scenario: Built in the repository of another app
- **WHEN** an image lies under the name of `payments`, and its proofs name the repository of `refunds`
- **THEN** Porthos opens nothing, because nobody can prove where it comes from

#### Scenario: Somebody takes the old name
- **GIVEN** the repository of `payments` had another name before
- **WHEN** somebody makes a new repository with that name, and builds an image there
- **THEN** Porthos opens nothing, because this repository has another number

#### Scenario: Two repositories for one app
- **WHEN** two changes of `org` meet, and `loyalty` stands there as `product-api-loyalty` and as `product-web-loyalty`
- **THEN** nobody looks at an image of `loyalty` until the list is clear again, and Porthos goes on with every other app

### Requirement: On request, while staging runs
When Pave asks about one image, the answer SHALL be there before its 30 minutes in staging are over. A new base is looked at in the run that copies it (`platform-images/copies`).

#### Scenario: Refunds v1.1.0
- **WHEN** `refunds` v1.1.0 starts in staging at 10:00
- **THEN** by 10:30 Porthos has looked, and Leila waited for nothing

### Requirement: Every day at everything that runs
Every day Porthos SHALL look at each image that `platform-deployments` or the package of the clusters (`platform-clusters/delivery`) names by its digest, in whatever file, and whoever made it. When a name in our registry has moved to another image, it SHALL tell Security.

#### Scenario: New flaw, old image
- **WHEN** a serious flaw in Debian becomes known in the evening
- **THEN** at 06:00 Porthos finds it under `ledger`, which nobody changed for two months

#### Scenario: A new place in the clusters
- **WHEN** Platform starts a program from a file that Porthos has never seen
- **THEN** its image is on the list of the next round, and nobody had to tell Porthos

### Requirement: What others made
In an image that others made, Porthos SHALL look for known flaws, with the same scanner and by its digest, and for nothing else. It SHALL sign nothing for it, and hold no release up because of it. When it can't fetch or read such an image, it SHALL say "not looked" and tell Platform.

#### Scenario: An image that nobody can read
- **WHEN** the scanner finds no single package in an image, and so no flaw either
- **THEN** Platform reads that nobody could look at it, and it does not count as fine

### Requirement: Flaws, old bases, keys and mistakes
Porthos SHALL look for known flaws in the packages of an app and in its base, and for a base that has ended or left the list (`platform-images/approved-list`). In images and in all our repositories, with their history, it SHALL look for keys, passwords, personal e-mail addresses and private network addresses. In our own code it SHALL look for known kinds of mistakes. No rule covers those, so they hold no release up.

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
Every run is public. It SHALL say only at what Porthos looked, and when. What came out SHALL go to `security-scanning-results`, and a run that found something SHALL look like one that found nothing.

#### Scenario: A stranger reads the run
- **WHEN** a stranger reads everything in this morning's run
- **THEN** they see which apps it looked at, and not which one is weak
