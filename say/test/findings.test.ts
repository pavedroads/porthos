import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANGED, readFinding } from "../findings.ts";
import { SAID, readSaid } from "../results.ts";
import { World, answer, digest, flaw } from "./play.ts";

const apps = ["refunds", "payments", "ledger", "payouts", "merchant-app"], images = ["a", "b", "c", "d", "e"].map(digest);
const five = (change = {}) => apps.map((app, n) => answer(app, images[n]!, { flaws: [flaw(change)] }));

test("One flaw under five apps", async () => {
  const world = new World();
  await world.say(five(), "2026-12-24", { whole: true });
  await world.say(five(), "2026-12-25", { whole: true });
  assert.equal(world.findings().length, 1, "found again, it opens no second one");
  const [finding] = world.findings();
  assert.equal(finding!.title, "CVE-2026-1234 in openssl");
  for (const app of apps) assert.match(finding!.body, new RegExp(`\`${app}@`));
  assert.equal(readFinding(finding!.body)!.lastDay, "2027-01-03");
});

test("Half past three", async () => {
  const world = new World(), mended = apps.map((app, n) => answer(app, digest(String(n + 1))));
  await world.say(five(), "2026-12-20", { whole: true });
  for (let live = 1; live <= 5; live++) {
    assert.equal(world.findings().length, 1, `${apps[live - 1]} still has it`);
    await world.say([...mended.slice(0, live), ...five().slice(live)], `2026-12-${20 + live}`, { whole: true }); // one more old image is out of production
  }
  assert.equal(world.findings().length, 0);
  assert.equal(world.findings("closed").length, 1);
});

test("an image that runs no more leaves the finding with the daily round", async () => {
  const world = new World();
  await world.say(five({ since: "2026-11-01" }), "2026-12-24", { whole: true });
  assert.equal(readFinding(world.findings()[0]!.body)!.holds.length, 5);
  await world.say(five({ since: "2026-11-01" }).slice(0, 2), "2026-12-25", { whole: true });
  const finding = readFinding(world.findings()[0]!.body)!;
  assert.deepEqual([Object.keys(finding.images).sort(), finding.holds], [["payments@bbbbbbbbbbbb", "refunds@aaaaaaaaaaaa"], images.slice(0, 2)]);
});

test("a look that Pave asked for while the round was under way is not forgotten by the round", async () => {
  const world = new World(), late = { flaws: [flaw({ since: "2026-11-01" })] };
  await world.say([answer("payouts", digest("9"), late)]); // looked at 06:00. The round knows only what ran at 05:00
  await world.say([answer("refunds", images[0]!)], undefined, { whole: true });
  assert.deepEqual(readFinding(world.findings()[0]!.body)!.holds, [digest("9")], "it still says no");
  await world.say([answer("refunds", images[0]!)], "2026-12-26", { whole: true });
  assert.equal(world.findings().length, 0, "the next morning it runs no more");
});

test("what somebody closed or changed by hand is right again after the next look", async () => {
  const world = new World();
  await world.say(five({ since: "2026-11-01" }), "2026-12-24", { whole: true });
  const [finding] = world.findings();
  Object.assign(finding!, { state: "closed", title: "nothing to see", labels: [] });
  await world.say([answer("refunds", images[0]!, { flaws: [flaw({ since: "2026-11-01" })] })]);
  assert.equal(finding!.state, "open");
  assert.equal(finding!.title, "CVE-2026-1234 in openssl");
  assert.deepEqual(finding!.labels.map(label => label.name), ["finding", "holds"]);
});

test("A key in an old commit", async () => {
  const world = new World(), commit = "1".repeat(40), code = { looked: "2026-12-25T06:00:00.000Z", repositories: [{ name: "payments", looked: true, keys: [{ kind: "stripe-secret-token", at: "config/bank.env:3", commit }] }] };
  await world.say([answer("payments", images[1]!)], "2026-12-24", { whole: true, code });
  await world.say([answer("payments", images[1]!)], "2026-12-25", { whole: true, code });
  const [finding, ...more] = world.findings();
  assert.equal(more.length, 0);
  assert.equal(finding!.title, "A key in the repository payments: stripe-secret-token");
  assert.match(finding!.body, new RegExp(`config/bank.env:3 in commit ${commit}`));
  assert.equal(readFinding(finding!.body)!.first, "2026-12-24", "found again, it is still the same finding");
  assert.ok(!finding!.labels.some(label => label.name === "holds"), "the image is clean, so its release goes on");
  finding!.labels.push({ name: CHANGED });
  await world.say([answer("payments", images[1]!)], "2026-12-26", { whole: true, code });
  await world.say([answer("payments", images[1]!)], "2026-12-27", { whole: true, code });
  assert.equal(world.findings().length, 0, "it stands in the history for good, and the old key opens nothing any more");
});

test("a version whose name leads to another image is told to Security, and holds nothing up", async () => {
  const world = new World(), [said] = await world.say([answer("payments", images[1]!, { moved: images[2]! })], "2026-12-24", { whole: true }), [finding] = world.findings();
  assert.equal(said!.answer, "ready");
  assert.equal(finding!.title, "A version of payments leads to another image now");
  assert.ok(finding!.body.includes(images[2]!) && !finding!.labels.some(label => label.name === "holds"));
  await world.say([answer("payments", images[1]!)], "2026-12-25", { whole: true });
  assert.equal(world.findings().length, 0);
});

test("only what Porthos wrote is believed", async () => {
  const world = new World();
  await world.say([answer("refunds", images[0]!, { flaws: [flaw()] })], "2026-12-24");
  const real = world.findings()[0]!;
  world.github.issues.length = 0;
  world.github.open(real.title, real.body, ["finding"], "somebody", "User");
  world.github.open(real.title, real.body, ["finding"], "pavedroads-pave[bot]", "Bot");
  await world.say([answer("refunds", images[0]!, { flaws: [flaw()] })]);
  assert.equal(world.findings().filter(one => one.user.login === "pavedroads-porthos[bot]").length, 1, "Porthos writes its own");
  assert.ok(world.github.issues.slice(0, 2).every(one => one.state === "open"), "and leaves what others wrote alone");
});

test("a finding that was written twice is one again after the next look", async () => {
  const world = new World();
  await world.say([answer("refunds", images[0]!, { flaws: [flaw()] })], "2026-12-24");
  const [first] = world.findings();
  world.github.open(first!.title, first!.body, ["finding"]);
  await world.say([answer("refunds", images[0]!, { flaws: [flaw()] })]);
  assert.deepEqual(world.github.issues.filter(one => one.state === "open" && one.title === first!.title).map(one => one.number), [first!.number]);
});

test("two runs at once write one finding, although GitHub's list is late", async () => {
  const world = new World();
  world.github.late = 40;
  await Promise.all(five().map(one => world.say([one])));
  assert.equal(world.findings().length, 1);
  assert.equal(Object.keys(readFinding(world.findings()[0]!.body)!.images).length, 5);
  assert.equal(world.github.labels.size, 0, "the pen was given back");
  const answers = world.github.issues.filter(one => one.title === SAID);
  assert.equal(answers.length, 1);
  assert.equal(Object.keys(readSaid(answers[0]!.body)).length, 5);
});

test("The key of the card processor", async () => {
  const world = new World(), key = { kind: "stripe-secret-token", at: "/app/config.json:3" };
  await world.say([answer("payments", images[1]!, { keys: [key] })], "2026-12-24");
  await world.say([answer("payments", images[1]!)], "2026-12-25");
  const [finding] = world.findings();
  assert.ok(finding, "it stays open although the key is gone from the image");
  assert.match(finding.body, /get a new one, and end the old one/);
  finding.labels.push({ name: CHANGED });
  await world.say([answer("payments", images[1]!)], "2026-12-26");
  assert.equal(world.findings().length, 0, "somebody from Security has seen that the old one is refused");
});

test("a number that was deleted hides nothing that comes after it", async () => {
  const world = new World();
  await world.say(five().slice(0, 1).map(one => ({ ...one, flaws: [flaw({ id: "CVE-2026-1111" }), flaw({ id: "CVE-2026-2222" }), flaw({ id: "CVE-2026-3333" })] })));
  world.github.delete(2);
  world.github.late = 1_000; // the list shows nothing of all this yet
  await world.say(five().slice(0, 1).map(one => ({ ...one, flaws: [flaw({ id: "CVE-2026-3333" })] })));
  assert.equal(world.github.issues.filter(one => one.title.startsWith("CVE-2026-3333")).length, 1);
});

test("two lists of answers become one again, and nothing in them is lost", async () => {
  const world = new World();
  await world.say([answer("refunds", images[0]!)], "2026-12-24");
  const [first] = world.github.issues, second = world.github.open(SAID, first!.body.replaceAll("refunds@", "ledger@"), ["answers"]);
  await world.say([answer("payments", images[1]!)]);
  assert.deepEqual([first!.state, second.state], ["open", "closed"]);
  assert.deepEqual(Object.keys(readSaid(first!.body)).sort(), ["ledger@aaaaaaaaaaaa", "payments@bbbbbbbbbbbb", "refunds@aaaaaaaaaaaa"]);
});
