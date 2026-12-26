import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANGED, readFinding } from "../findings.ts";
import { Results, SAID, readSaid } from "../results.ts";
import { World, answer, code, digest, flaw, key, lists, older } from "./play.ts";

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
  const world = new World(), commit = "1".repeat(40), found = { code: code({ name: "product-api-payments", keys: [{ ...key("stripe-secret-token", "config/bank.env:3", "aaaaaaaa"), commit }] }) };
  await world.say([answer("payments", images[1]!)], "2026-12-24", { whole: true, ...found });
  await world.say([answer("payments", images[1]!)], "2026-12-25", { whole: true, ...found });
  const [finding, ...more] = world.findings();
  assert.equal(more.length, 0);
  assert.equal(finding!.title, "A key in the repository product-api-payments: stripe-secret-token");
  assert.match(finding!.body, new RegExp(`config/bank.env:3 in commit ${commit}`));
  assert.equal(readFinding(finding!.body)!.first, "2026-12-24", "found again, it is still the same finding");
  assert.ok(!finding!.labels.some(label => label.name === "holds"), "the image is clean, so its release goes on");
  finding!.labels.push({ name: CHANGED });
  await world.say([answer("payments", images[1]!)], "2026-12-26", { whole: true, ...found });
  await world.say([answer("payments", images[1]!)], "2026-12-27", { whole: true, ...found });
  assert.equal(world.findings().length, 0, "it stands in the history for good, and the old key opens nothing any more");
});

/** `org` before the repository of `payments` got its new name, and after it. */
const before = lists({ homes: older }), renamed = lists({ homes: new Map([...older, ["payments", { repository: "product-api-payments" }]]) });
const worldBefore = (): World => Object.assign(new World(), { lists: before });
const bookOf = (world: World) => readSaid(world.github.issues.find(one => one.title === SAID)!.body);

test("A key that was found under the old name", async () => {
  const world = worldBefore(), first = { ...key("stripe-secret-token", "config/bank.env:3", "aaaaaaaa"), commit: "1".repeat(40) }, second = { ...key("github-pat", "settings.env:1", "bbbbbbbb"), commit: "2".repeat(40) };
  const look = (day: string, name: string, looked = true) => world.say([answer("payments", images[1]!)], day, { whole: true, code: code({ name, looked, keys: looked ? [first, second] : [] }, { name: "refunds" }) });
  await look("2026-12-20", "payments");
  const [one, two] = world.findings(), all = world.github.issues.length;
  one!.labels.push({ name: CHANGED }); // somebody from Security has seen that the old key is refused
  await look("2026-12-21", "payments");
  world.lists = renamed;
  await look("2026-12-22", "product-api-payments");
  assert.equal(world.github.issues.length, all, "nothing is written a second time");
  assert.deepEqual([one!.state, two!.state], ["closed", "open"], "and the label counts as before");
  assert.equal(two!.title, "A key in the repository product-api-payments: github-pat");
  assert.deepEqual([readFinding(two!.body)!.key, readFinding(two!.body)!.first], ["key code/product-api-payments github-pat bbbbbbbb", "2026-12-20"]);
  assert.deepEqual(Object.keys(bookOf(world)).sort(), ["code/product-api-payments", "code/refunds", "payments@bbbbbbbbbbbb"], "one line, under the new name");
});

test("a key that was found under each older name in turn stays one finding", async () => {
  const world = worldBefore(), found = { ...key("github-pat", "settings.env:1", "bbbbbbbb"), commit: "2".repeat(40) };
  const look = (day: string, name: string) => world.say([answer("payments", images[1]!)], day, { whole: true, code: code({ name, keys: [found] }) });
  await look("2026-12-20", "payments");
  const all = world.github.issues.length;
  world.lists = lists({ homes: new Map([...older, ["payments", { repository: "app-api-payments" }]]) });
  await look("2026-12-21", "app-api-payments");
  assert.equal(world.findings()[0]!.title, "A key in the repository app-api-payments: github-pat");
  world.lists = renamed;
  await look("2026-12-22", "app-api-payments"); // the minute before GitHub knows the newest name
  await look("2026-12-23", "product-api-payments");
  assert.deepEqual([world.github.issues.length, world.findings().map(one => one.title)], [all, ["A key in the repository product-api-payments: github-pat"]]);
  assert.deepEqual(Object.keys(bookOf(world)).sort(), ["code/product-api-payments", "payments@bbbbbbbbbbbb"]);
});

test("a repository that gets its new name while a round is under way is one repository all the same", async () => {
  const world = worldBefore(), found = { ...key("github-pat", "settings.env:1", "bbbbbbbb"), commit: "2".repeat(40) };
  const look = (day: string, name: string) => world.say([answer("payments", images[1]!)], day, { whole: true, code: code({ name, keys: [found] }) });
  await look("2026-12-20", "payments");
  const all = world.github.issues.length;
  await look("2026-12-21", "product-api-payments"); // GitHub was faster than the list that this run read
  world.lists = renamed;
  await look("2026-12-22", "payments");         // the list was faster than GitHub
  assert.equal(world.github.issues.length, all);
  assert.deepEqual(Object.keys(bookOf(world)).sort(), ["code/product-api-payments", "payments@bbbbbbbbbbbb"]);
  // A round in which nobody looks at the code still knows which repositories there are, and so does a look at one image.
  await world.say([answer("payments", images[1]!)], "2026-12-23", { whole: true, code: "missing" });
  assert.deepEqual(bookOf(world)["code/product-api-payments"]!.answer, "not-looked");
  assert.match(world.findings().find(one => one.title === "Porthos could not look for keys everywhere")!.body, /`code\/product-api-payments` \| not looked at \|/);
});

test("A second repository of the same app", async () => {
  const names = ["product-api-payments", "product-web-payments", "payments"], found = Object.fromEntries(names.map((name, n) => [name, { ...key("github-pat", "settings.env:1", `${n}`.repeat(8)), commit: `${n}`.repeat(40) }]));
  const look = (world: World, day: string, there: string[], blind?: string) => world.say([answer("payments", images[1]!)], day, { whole: true, code: code(...there.map(name => ({ name, looked: name !== blind, keys: name === blind ? [] : [found[name]!] }))) });
  const titles = (world: World) => world.findings().map(one => one.title).sort(), all = names.map(name => `A key in the repository ${name}: github-pat`);
  const early = worldBefore(); // the repository of `payments` has its first name, and somebody makes one that looks like its next one
  await look(early, "2026-12-20", ["product-web-payments", "payments"]);
  assert.deepEqual(titles(early), all.slice(1).sort());
  early.lists = renamed;
  await look(early, "2026-12-21", ["product-web-payments", "payments"]); // the minute before GitHub knows the new name
  assert.deepEqual(titles(early), all.slice(0, 2), "the old name gets the new one, and the other keeps its own");

  const world = worldBefore();
  await world.say([answer("payments", images[1]!)], "2026-12-21", { whole: true, code: code({ name: "payments", keys: [found["product-api-payments"]!] }) });
  world.lists = renamed;
  await look(world, "2026-12-22", names); // on the day of the new name somebody makes two more, one of them with the old name
  assert.deepEqual(titles(world), all.sort(), "each key stands with the repository in which it lies");
  const count = world.github.issues.length;
  await look(world, "2026-12-23", names, "payments");
  assert.deepEqual(["code/product-api-payments", "code/payments"].map(place => bookOf(world)[place]!.answer), ["looked", "not-looked"], "a good look at the one says nothing about the other");
  await world.say([answer("payments", images[2]!)], "2026-12-23"); // Pave asks about one image, and all findings are written once more
  await look(world, "2026-12-24", names);
  assert.deepEqual([titles(world), world.github.issues.length], [all, count + 1], "and it stays so from round to round, with one more for the day on which nobody could look");
});

test("an answer about an image counts on when the repository of its app gets a new name", async () => {
  const world = new World(), old = answer("payments", images[1]!, { flaws: [flaw({ since: "2026-11-01" })] });
  await world.say([answer("payments", images[0]!)], "2026-12-24"); // "ready", for 48 hours
  await world.say([old], "2026-12-24");
  const before = bookOf(world), all = world.github.issues.length;
  world.lists = renamed;
  await world.say([answer("payments", images[2]!, { under: "product-api-payments" })]);
  assert.deepEqual({ ...bookOf(world), ["payments@cccccccccccc"]: undefined }, { ...before, ["payments@cccccccccccc"]: undefined }, "what Porthos said last about the other two stands there word for word");
  assert.equal(world.signatures.size, 2, "and the ready from before is still there");
  await world.say([{ ...old, under: "payments" }]);
  assert.equal(world.github.issues.length, all, "the same flaw in the same image is the same finding");
  assert.deepEqual(readFinding(world.findings()[0]!.body)!.holds, [images[1]!]);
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
  const world = new World();
  await world.say([answer("payments", images[1]!, { keys: [key("stripe-secret-token", "/app/config.json:3", "aaaaaaaa")] })], "2026-12-24");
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

test("a second key in the same file is a second finding, and the label counts only for the first", async () => {
  const world = new World(), first = { ...key("github-pat", "settings.env:1", "aaaaaaaa"), commit: "1".repeat(40) }, second = { ...key("github-pat", "settings.env:1", "bbbbbbbb"), commit: "2".repeat(40) };
  const look = (day: string, ...keys: (typeof first)[]) => world.say([answer("payments", images[1]!)], day, { whole: true, code: code({ name: "product-api-payments", keys }) });
  await look("2026-12-20", first);
  world.findings()[0]!.labels.push({ name: CHANGED });
  await look("2026-12-21", first);
  assert.equal(world.findings().length, 0);
  await look("2026-12-25", second, first);
  assert.deepEqual(world.findings().map(one => readFinding(one.body)!.at), [`settings.env:1 in commit ${"2".repeat(40)}`]);
});

test("one key is one finding, although each build moves it", async () => {
  const world = new World();
  for (const [n, line] of [3, 4, 7].entries()) await world.say([answer("payments", digest(String(n + 1)), { keys: [key("stripe-secret-token", `/app/dist/server.js:${line}`, "aaaaaaaa")] })], `2026-12-2${n + 1}`, { whole: true });
  assert.deepEqual(world.findings().map(one => readFinding(one.body)!.at), ["/app/dist/server.js:7"]);
});

test("a finding from before keys had a checksum stays the same one, with its label", async () => {
  const world = new World(), old = key("github-pat", "/app/settings.env:2");
  await world.say([answer("payments", images[1]!, { keys: [old] })], "2026-12-24");
  const [finding] = world.findings(), was = readFinding(finding!.body)!;
  finding!.body = finding!.body.replaceAll(was.key, `${was.key}:2`); // as it was written until 25 December
  await world.say([answer("payments", images[1]!, { keys: [{ ...old, print: "aaaaaaaa" }] })]);
  assert.deepEqual(world.findings().map(one => [one.number, readFinding(one.body)!.key]), [[finding!.number, "key payments github-pat aaaaaaaa"]]);
});

test("a key in a package of somebody else is told, and stops nothing", async () => {
  const world = new World(), at = "/app/node_modules/@pay/client/test/key.pem:1";
  const [said] = await world.say([answer("payments", images[1]!, { keys: [key("private-key", at), key("private-key", at.replace("key.pem", "other.pem"))] })]);
  assert.equal(said!.answer, "ready");
  assert.equal(world.findings().length, 1, "one for each package");
  assert.match(world.findings()[0]!.body, /package that somebody else made/);
  const [no] = await world.say([answer("payments", images[2]!, { keys: [key("private-key", "/app/tests/key.pem:1")] })]);
  assert.equal(no!.answer, "holds", "a folder of ours is no such package, whatever its name");
});

test("a repository that nobody could look at is told, and never looks like a clean one", async () => {
  const world = new World(), look = (day: string, found: ReturnType<typeof code> | "missing") => world.say([answer("payments", images[1]!)], day, { whole: true, code: found });
  const said = () => { const all = readSaid(world.github.issues.find(one => one.title === SAID)!.body); return ["product-api-payments", "product-api-refunds"].map(name => [all[`code/${name}`]?.answer, all[`code/${name}`]?.why]); };
  await look("2026-12-22", code({ name: "product-api-payments" }, { name: "product-api-refunds" }, { name: "product-api-payments", part: "outside" }, { name: "product-api-refunds", part: "outside" }));
  assert.deepEqual([said(), world.findings().length], [[["looked", null], ["looked", null]], 0]);
  await look("2026-12-23", code({ name: "product-api-payments", looked: false }, { name: "product-api-refunds" }, { name: "product-api-payments", part: "outside" }, { name: "product-api-refunds", part: "outside", looked: false }));
  assert.deepEqual(said(), [["not-looked", "broken"], ["not-looked", "pull-requests-from-outside"]]);
  const [finding] = world.findings();
  assert.equal(finding!.title, "Porthos could not look for keys everywhere");
  assert.match(finding!.body, /`code\/product-api-payments` \| not looked at \|/);
  assert.match(finding!.body, /`code\/product-api-refunds` \| pull requests from outside: not looked at \|/);
  await look("2026-12-24", code({ name: "product-api-payments", more: 12 }, { name: "product-api-refunds" }));
  assert.deepEqual(said(), [["looked", "more-keys"], ["looked", null]]);
  assert.match(finding!.body, /12 more keys than Porthos can list/);
  await look("2026-12-25", "missing"); // the job that looks at our code has handed over nothing
  assert.deepEqual(said(), [["not-looked", "broken"], ["not-looked", "broken"]]);
  assert.equal(finding!.state, "open");
  await look("2026-12-26", code({ name: "product-api-payments" }, { name: "product-api-refunds" }));
  assert.deepEqual([finding!.state, said()], ["closed", [["looked", null], ["looked", null]]]);
});

test("two makers mend one flaw on two days, and each image has the days of its own maker", async () => {
  const debian = flaw({ version: "3.5.7-1~deb13u3", fix: "3.5.7-1~deb13u4", since: "2026-12-20" }), alpine = flaw({ version: "3.5.8-r0", fix: "3.5.9-r1", since: "2026-11-15" });
  const world = new World(), at = (app: string) => Object.entries(readFinding(world.findings()[0]!.body)!.images).find(([name]) => name.startsWith(app))![1];
  await world.say([answer("ledger", images[2]!, { flaws: [alpine] })], "2026-12-24");
  const [said] = await world.say([answer("payouts", images[0]!, { flaws: [debian] })]);
  assert.equal(said!.answer, "ready", "its own fix came five days ago");
  assert.deepEqual([at("payouts").fix, at("payouts").lastDay, at("payouts").holds], ["3.5.7-1~deb13u4", "2027-01-03", false]);
  assert.deepEqual([at("ledger").fix, at("ledger").lastDay, at("ledger").holds], ["3.5.9-r1", "2026-11-29", true]);
  assert.deepEqual([readFinding(world.findings()[0]!.body)!.fix, readFinding(world.findings()[0]!.body)!.lastDay], ["3.5.9-r1", "2026-11-29"], "the first lines name the nearest day");
  await world.say([answer("refunds", images[1]!, { flaws: [flaw({ fix: null, since: null })] })]);
  assert.equal(readFinding(world.findings()[0]!.body)!.lastDay, "2026-11-29", "an image without a fix takes no day away");
  // The scanner names a later day for the same fix: that gives nobody more time.
  await world.say([answer("payouts", images[0]!, { flaws: [{ ...debian, since: "2026-12-24" }] })]);
  assert.equal(at("payouts").lastDay, "2027-01-03");
});

test("a run that lost the pen stops writing, and leaves the pen of the next one alone", async () => {
  const world = new World(), run = (name: string): Results => new Results(world.github.call, undefined, undefined, 1, name), first = run("1"), second = run("2");
  await assert.rejects(first.alone(async () => {
    world.github.labels.set("busy", `${new Date(Date.now() - 11 * 60_000).toISOString()} 1`); // GitHub let us wait for eleven minutes
    await second.alone(async () => {
      await assert.rejects(first.keep(0), /another run writes now/);
      assert.match(world.github.labels.get("busy")!, / 2$/);
    });
    world.github.labels.set("busy", `${new Date().toISOString()} 3`);
    throw new Error("and the first one ends");
  }), /the first one ends/);
  assert.match(world.github.labels.get("busy")!, / 3$/, "nobody takes away what a third one holds");
});
