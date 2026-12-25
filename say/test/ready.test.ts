import assert from "node:assert/strict";
import { test } from "node:test";
import { nothing } from "../../shared/answer.ts";
import { SAID, readSaid } from "../results.ts";
import { BASE, World, answer, digest, flaw, key, lists } from "./play.ts";

const image = digest("a");
/** What Porthos says about one image of `payouts` in a new world. */
const says = async (change: Parameters<typeof answer>[2], day?: string, ours = lists()): Promise<string> => {
  const world = new World();
  world.lists = ours;
  const [said] = await world.say([answer("payouts", image, change)], day);
  assert.equal(world.signatures.size, said!.answer === "ready" ? 1 : 0, "a signature stands for a yes, and for nothing else");
  return said!.answer;
};

test("Nine days left", async () => {
  const world = new World();
  const [said] = await world.say([answer("payouts", image, { flaws: [flaw({ since: "2026-12-20" })] })]);
  assert.equal(said!.answer, "ready");
  const { predicate, digest: about } = world.signatures.get(1)! as any;
  assert.equal(about, image);
  assert.deepEqual(predicate, { image, looked: "2026-12-25T06:00:00.000Z", until: "2026-12-27T06:00:00.000Z", rules: { "SEC-01": 1, "SEC-04": 1, "SEC-10": 1 }, exceptions: [], timestamp: "2026-12-25T06:05:00.000Z" });
  assert.match(world.findings()[0]!.body, /Last day: \*\*3 January 2027\*\*/);
  assert.ok(!world.findings()[0]!.labels.some(label => label.name === "holds"));
});

test("the limit of SEC-04: the day a fix came, day 14 and day 15", async () => {
  assert.equal(await says({ flaws: [flaw({ since: "2026-12-01" })] }, "2026-12-01"), "ready");
  assert.equal(await says({ flaws: [flaw({ since: "2026-12-01" })] }, "2026-12-15"), "ready");
  assert.equal(await says({ flaws: [flaw({ since: "2026-12-01" })] }, "2026-12-16"), "holds");
  assert.equal(await says({ flaws: [flaw({ fix: null, since: null })] }), "ready", "nobody can mend it yet");
  assert.equal(await says({ flaws: [flaw({ since: "2026-12-10" })] }, undefined, lists({ days: { serious: 7, attacked: 0 } })), "holds", "the limit comes from the card");
});

test("Attackers use it", async () => {
  assert.equal(await says({ flaws: [flaw({ attacked: true, since: "2026-12-25" })] }), "holds");
  assert.equal(await says({ flaws: [flaw({ attacked: true, serious: false, fix: null, since: null })] }), "holds", "also without a fix");
});

test("what else stops a ready: a key, a base that ended or left the list, and what Security blocked", async () => {
  assert.equal(await says({}), "ready");
  assert.equal(await says({ keys: [key("github-pat", "/app/settings.env:2")] }), "holds");
  const ends = (month: string) => lists({ cards: new Map([["node-26", { name: "node-26", use: "base", ends: month }]]) });
  assert.equal(await says({}, "2027-09-30", ends("2027-09")), "ready", "the last day of the last month");
  assert.equal(await says({}, "2027-10-01", ends("2027-09")), "holds");
  assert.equal(await says({}, undefined, lists({ cards: new Map() })), "holds");
  assert.equal(await says({}, undefined, lists({ cards: new Map([["node-26", { name: "node-26", use: "tool", ends: "2027-09" }]]) })), "holds", "a tool is no base");
  assert.equal(await says({}, undefined, lists({ blocked: [image] })), "holds");
  assert.equal(await says({}, undefined, lists({ blocked: [BASE] })), "holds");
});

test("an exception counts for its own finding only, and until its last day", async () => {
  const world = new World(), old = flaw({ since: "2026-11-01" }), second = flaw({ id: "CVE-2026-9999", since: "2026-11-01" });
  const says = async (flaws: ReturnType<typeof flaw>[], day?: string, exception?: { record: string; finding: number }) => (await world.say([answer("payouts", image, { flaws })], day, { exception }))[0]!.answer;
  assert.equal(await says([old]), "holds");
  world.lists = lists({ exceptions: [{ rule: "SEC-04", app: "payouts", ends: "2027-01-20", record: "E-12" }] });
  assert.equal(await says([old]), "holds", "nobody has said yet for which finding it is");
  assert.equal(await says([old], undefined, { record: "E-12", finding: 1 }), "ready");
  assert.deepEqual([...world.signatures.values()][0]!.predicate.exceptions, ["E-12"]);
  assert.ok(!world.findings()[0]!.body.includes(image), "an image that may go live is not named in full");
  assert.equal(await says([old, second]), "holds", "E-12 does not help a second flaw");
  const other = world.findings().find(one => one.title.startsWith("CVE-2026-9999"))!;
  assert.equal(await says([old, second], undefined, { record: "E-12", finding: other.number }), "holds", "not even when Pave says so");
  world.lists.exceptions.push({ rule: "SEC-04", app: "payouts", ends: "2027-01-10", record: "E-13" });
  assert.equal(await says([old, second], undefined, { record: "E-13", finding: other.number }), "ready", "each has its own now");
  assert.equal(await says([old, second], "2027-01-11"), "holds", "E-13 has ended, and E-12 stays with its own");
  assert.equal(await says([old], "2027-01-20"), "ready");
  assert.equal(await says([old], "2027-01-21"), "holds");
  assert.equal(await says([{ ...old, attacked: true }], "2027-01-02"), "holds", "it ends when attackers use the flaw");
});

test("an exception for a base that has ended counts for the image that it names, and for no other", async () => {
  const says = async (exception: object): Promise<string> => {
    const world = new World();
    world.lists = lists({ cards: new Map([["node-26", { name: "node-26", use: "base", ends: "2026-10" }]]), exceptions: [{ rule: "SEC-10", app: "payouts", ends: "2027-01-10", record: "E-14", ...exception }] });
    return (await world.say([answer("payouts", image)]))[0]!.answer;
  };
  assert.equal(await says({ image }), "ready");
  assert.equal(await says({ image: BASE }), "ready");
  assert.equal(await says({ image: digest("9") }), "holds");
  assert.equal(await says({}), "holds");
  assert.equal(await says({ image, ends: "2026-12-24" }), "holds");
  assert.equal(await says({ image, app: "ledger" }), "holds");
});

test("Yesterday ready, today not", async () => {
  const world = new World(), payments = answer("payments", image);
  await world.say([payments], "2026-12-24");
  assert.equal(world.signatures.size, 1);
  const [said] = await world.say([{ ...payments, flaws: [flaw({ attacked: true })] }], "2026-12-25", { whole: true });
  assert.equal(said!.answer, "holds");
  assert.deepEqual([world.signatures.size, world.taken, said!.ready], [0, [1], null]);
});

test("Three days in staging", async () => {
  const world = new World(), one = answer("refunds", image);
  await world.say([one], "2026-12-21");
  await world.say([one], "2026-12-24");
  assert.deepEqual([...world.signatures.keys()], [2], "the new one takes the place of the old one");
  assert.equal(world.signatures.get(2)!.predicate.until, "2026-12-26T06:00:00.000Z");
});

test("An ordinary morning", async () => {
  const world = new World();
  const said = await world.say([answer("refunds", image), answer("ledger", digest("b"))], undefined, { whole: true });
  assert.deepEqual(said.map(one => one.answer), ["ready", "ready"]);
  assert.equal(world.signatures.size, 0, "the daily look signs nothing");
  assert.match(world.github.issues.find(one => one.title === "What Porthos said last")!.body, /refunds@aaaaaaaaaaaa` \| ready/);
});

test("The list of flaws does not come", async () => {
  const world = new World(), who = { name: "refunds", image };
  await world.say([answer("refunds", image, { flaws: [flaw()] })], "2026-12-24");
  assert.equal(world.signatures.size, 1);
  const [said] = await world.say([nothing(who, "not-looked", "list-too-old")]);
  assert.deepEqual([said!.answer, said!.why], ["not-looked", "list-too-old"]);
  assert.equal(world.signatures.size, 1, "no new one, and the one of yesterday counts until its end");
  assert.equal(world.findings().length, 1, "yesterday's findings stay open");
});

test("Pushed by hand", async () => {
  const world = new World();
  const [said] = await world.say([nothing({ name: "refunds", image }, "no-proof", "build-record")]);
  assert.equal(said!.answer, "holds");
  const [finding] = world.findings();
  assert.equal(finding!.title, "Nobody can prove where an image of refunds comes from");
  assert.ok(finding!.labels.some(label => label.name === "holds") && finding!.body.includes(image));
});

test("a ready that was signed before the run broke off is taken back by the next no", async () => {
  const world = new World(), real = world.github.call, one = answer("payments", image);
  world.github.call = async (method, path, body) => { if (world.signatures.size > 0 && ["POST", "PATCH"].includes(method) && path.includes("/issues")) throw new Error("GitHub does not answer"); return real(method, path, body); };
  await assert.rejects(world.say([one]), /does not answer/);
  world.github.call = real;
  assert.equal(world.signatures.size, 1, "it is there, and nobody has written it down");
  await world.say([{ ...one, flaws: [flaw({ attacked: true })] }], "2026-12-26", { whole: true });
  assert.deepEqual([world.signatures.size, world.taken], [0, [1]]);
});

test("a new ready is written down before the older one goes", async () => {
  const world = new World(), one = answer("payments", image);
  await world.say([one], "2026-12-24");
  world.stuck = true;
  await assert.rejects(world.say([one]), /does not take it back/);
  assert.equal(readSaid(world.github.issues.find(issue => issue.title === SAID)!.body)["payments@aaaaaaaaaaaa"]!.ready, 2);
});

test("when it can't sign, Porthos says not looked, and the older ready counts until its end", async () => {
  const world = new World(), one = answer("payments", image);
  await world.say([one], "2026-12-24");
  world.down = true;
  const [said] = await world.say([one]);
  assert.deepEqual([said!.answer, said!.why, said!.ready, world.signatures.size], ["not-looked", "not-signed", 1, 1]);
  assert.match(world.github.issues.find(issue => issue.title === SAID)!.body, /\*\*not looked\*\* \(not-signed\)/);
});

test("when a ready can't be taken back, the no is written all the same, and the next round tries again", async () => {
  const world = new World(), bad = answer("payments", image, { flaws: [flaw({ attacked: true })] });
  await world.say([answer("payments", image)], "2026-12-24");
  world.stuck = true;
  await assert.rejects(world.say([bad], "2026-12-25", { whole: true }), /does not take it back/);
  assert.ok(world.findings()[0]!.labels.some(label => label.name === "holds") && world.findings()[0]!.body.includes(image));
  world.stuck = false;
  await world.say([bad], "2026-12-26", { whole: true });
  assert.equal(world.signatures.size, 0);
});

test("the daily round takes back the ready of an image that has left everything that runs", async () => {
  const world = new World(), next = answer("payments", digest("b"));
  await world.say([answer("payments", image)], "2026-12-24");
  await world.say([next], "2026-12-24");
  await world.say([next], "2026-12-25", { whole: true });
  assert.deepEqual([[...world.signatures.keys()], world.taken], [[2], [1]], "and the one of the next version stays");
});

test("Where the image lies", async () => {
  const world = new World(), homes = new Map([...lists().homes, ["payments", { repository: "product-api-payments" }]]);
  world.lists = lists({ homes });
  await world.say([answer("payments", digest("1"), { under: "payments" }), answer("payments", digest("2"), { under: "app-api-payments" }), answer("payments", digest("3"), { under: "product-api-payments" })]);
  assert.deepEqual([...world.signatures.values()].map(one => (one as unknown as { name: string }).name), ["ghcr.io/pavedroads/payments", "ghcr.io/pavedroads/app-api-payments", "ghcr.io/pavedroads/product-api-payments"]);
  assert.deepEqual(Object.keys(readSaid(world.github.issues.find(issue => issue.title === SAID)!.body)), ["payments@111111111111", "payments@222222222222", "payments@333333333333"], "in our book an app has its own name");
});
