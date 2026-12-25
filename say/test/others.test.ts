import assert from "node:assert/strict";
import { test } from "node:test";
import type { Asked } from "../../shared/asked.ts";
import { LENGTH, makeKey, seal } from "../../shared/seal.ts";
import { placeOf, readFinding } from "../findings.ts";
import { answersIn } from "../say.ts";
import { World, answer, digest, flaw, others } from "./play.ts";

const cilium = "quay.io/cilium/cilium", whole = { whole: true }, go = { package: "stdlib", version: "go1.27.4" };
const labels = (one: { labels: { name: string }[] }): string => one.labels.map(label => label.name).sort().join();

test("Twenty flaws in one Cilium", async () => {
  const world = new World(), old = others(`${cilium}:v1.19.12`, digest("a"), [
    ...Array.from({ length: 19 }, (_, n) => flaw({ ...go, id: `CVE-2026-${1000 + n}`, fix: n === 7 ? "1.27.6" : "1.27.5" })),
    flaw({ id: "CVE-2026-2000", package: "golang.org/x/net", version: "v0.63.0", fix: "0.64.0" }), flaw({ id: "CVE-2026-1000", package: "golang.org/x/net", version: "v0.63.0", fix: "0.63.1" }),
    flaw({ id: "CVE-2026-3000", package: "zlib", fix: null, since: null }),
  ]), files = { [placeOf(old.name, old.image)]: ["stores/images.list", "rules/start-images/platform.txt"] };
  const said = await world.say([old], "2026-12-25", { ...whole, files }), [entry, ...more] = world.findings();
  assert.equal(more.length, 0, "one entry, not one for each flaw");
  assert.equal(entry!.title, `${cilium}: take a newer version`);
  assert.equal(labels(entry!), "finding,platform");
  assert.match(entry!.body, /\*\*20 serious flaws in it have a mend\.\*\* 1 more has none yet\./, "a flaw in two packages counts once");
  assert.match(entry!.body, /None of them is on the public list of flaws that attackers use/);
  assert.match(entry!.body, /\| `stdlib` \| `go1\.27\.4` \| `1\.27\.6` \| 19 \|\n\| `golang\.org\/x\/net` \| `v0\.63\.0` \| `0\.64\.0` \| 2 \|/, "which version the package needs at least");
  assert.match(entry!.body, /\| Needs at least \|/, "the scanner knows the mend for the line that is there, and a newer line may be mended later");
  assert.match(entry!.body, /The scanner names no newer version of the program itself/);
  assert.match(entry!.body, /What to do: look for the maker's first version after `v1\.19\.12` .* names this image: `rules\/start-images\/platform\.txt`, `stores\/images\.list`/);
  assert.equal(readFinding(entry!.body)!.team, "platform");
  // pave-approval looks for the whole digest in open findings, and Pave for the name of an app before the @. Neither may ever find an image of others here.
  assert.ok(!entry!.body.includes(digest("a")));
  assert.deepEqual([said[0]!.answer, said[0]!.ready, world.signatures.size], ["looked", null, 0], "no ready and no no");

  // Platform takes the next version. It has one flaw too, so the entry stays the same one, and says what is new.
  const next = others(`${cilium}:v1.19.13`, digest("b"), [flaw({ package: "github.com/cilium/cilium", version: "v1.19.13", fix: "1.19.14", attacked: true })]);
  await world.say([next], "2026-12-26", whole);
  assert.deepEqual(world.findings().map(one => one.number), [entry!.number]);
  assert.match(world.findings()[0]!.body, /\*\*1 serious flaw in it has a mend\.\*\*\n\*\*Attackers already use CVE-2026-1234\*\*, so do this first\.\nThe first newer version of the program itself that the scanner knows is `1\.19\.14`\./);
  assert.ok(!world.findings()[0]!.body.includes("v1.19.12"));
  assert.equal(labels(world.findings()[0]!), "attacked,finding,platform");

  await world.say([others(`${cilium}:v1.19.14`, digest("c"), [flaw({ fix: null, since: null })])], "2026-12-27", whole);
  assert.deepEqual([world.findings().length, world.findings("closed").length], [0, 1], "without a flaw that has a mend it closes by itself");
});

test("an entry closes when the image is gone, and stays when nobody could look", async () => {
  const world = new World(), one = others("quay.io/keycloak/keycloak:26.8.4", digest("a"), [flaw()]), open = () => world.findings().map(each => each.title);
  await world.say([one], "2026-12-25", whole);
  await world.say([others(one.name, one.image, [], { state: "not-looked", why: "cannot-fetch" })], "2026-12-26", whole);
  assert.deepEqual(open(), ["quay.io/keycloak/keycloak: take a newer version", "Porthos could not look at every image that others made"]);
  await world.say([answer("refunds", digest("b"))], "2026-12-27", whole);
  assert.deepEqual(open(), [], "it runs no more, so both close");
});

test("An image that nobody can read", async () => {
  const world = new World(), pause = (why: "cannot-read" | null) => others("cr.example.dev/platform/empty:3.6", digest("a"), [], { state: why ? "not-looked" : "looked", why });
  await world.say([pause("cannot-read"), others(`${cilium}:v1`, digest("b"))], "2026-12-25", whole);
  const [entry, ...more] = world.findings();
  assert.equal(more.length, 0);
  assert.equal(entry!.title, "Porthos could not look at every image that others made");
  assert.match(entry!.body, /^That is not the same as "nothing found"/);
  assert.match(entry!.body, /\| `cr\.example\.dev\/platform\/empty:3\.6@a{12}` \| The scanner knows nothing of what is inside\. \|/);
  assert.ok(!entry!.body.includes("cilium"));
  assert.equal(labels(entry!), "finding,platform");
  assert.match(world.github.issues.find(one => one.title === "What Porthos said last")!.body, /empty:3\.6@a{12}` \| \*\*not looked\*\* \(cannot-read\)/);
  await world.say([pause(null)], "2026-12-26", whole);
  assert.equal(world.findings().length, 0, "the next round could look, so it closes");
});

test("the same image under two numbers is told once, with both", async () => {
  const world = new World(), name = "reg.kyverno.io/kyverno/kyverno:v1.20";
  const files = { [placeOf(name, digest("a"))]: ["stores/images.list"], [placeOf(name, digest("b"))]: ["rules/kyverno/values.yaml", "stores/images.list"] };
  await world.say([others(name, digest("a"), [flaw(go)]), others(name, digest("b"), [flaw(go)])], "2026-12-25", { ...whole, files });
  const [entry, ...more] = world.findings();
  assert.equal(more.length, 0);
  assert.equal(entry!.body.split("What to do").length, 2);
  assert.match(entry!.body, /`reg\.kyverno\.io\/kyverno\/kyverno:v1\.20` \(a{12}, b{12}\)/);
  assert.match(entry!.body, /names this image: `rules\/kyverno\/values\.yaml`, `stores\/images\.list`\. /, "with every file, whichever number stands there");
});

test("a flaw in an image of others touches no finding of ours, and holds nothing up", async () => {
  const world = new World(), mine = answer("refunds", digest("a"), { flaws: [flaw({ since: "2026-11-01" })] });
  await world.say([mine, others(`${cilium}:v1`, digest("b"), [flaw({ since: "2026-11-01", attacked: true })])], "2026-12-25", whole);
  const [first, second] = world.findings();
  assert.deepEqual([first!.title, labels(first!)], ["CVE-2026-1234 in openssl", "finding,holds"]);
  assert.ok(!first!.body.includes("cilium"));
  assert.deepEqual([second!.title, labels(second!)], [`${cilium}: take a newer version`, "attacked,finding,platform"]);
});

test("a very long list of packages stays readable, and says how many are left", async () => {
  const world = new World();
  await world.say([others("cr.example.dev/ui:1", digest("a"), Array.from({ length: 400 }, (_, n) => flaw({ id: `CVE-2026-${1000 + n}`, package: `part-${n % 60}` })))], "2026-12-25", whole);
  assert.match(world.findings()[0]!.body, /\*\*400 serious flaws/);
  assert.match(world.findings()[0]!.body, /And 35 more packages\./);
  assert.ok(world.findings()[0]!.body.length < 20_000);
});

test("one job hands over many answers, and one that is broken spoils no other", () => {
  const { open, lock } = makeKey(), images: Asked[] = ["quay.io/x/one:1", "quay.io/x/two:2", "quay.io/x/three:3"].map(name => ({ name, image: digest("a"), files: ["lib.sh"] })), now = new Date(), between = { from: now.getTime() - 1000, to: now.getTime() + 1000 };
  const locked = images.map(({ name, image }, n) => seal(JSON.stringify(others(name, image, [flaw()], { looked: now.toISOString() })), lock, `77 ${n + 5}`)), at = Object.assign([], { 5: images[0], 6: images[1], 7: images[2] }) as Asked[];
  const read = (handed?: Buffer) => answersIn(handed, [5, 6, 7], at, new Map(), open, "77", between).map(one => one.why ?? one.flaws.length);
  assert.deepEqual(read(Buffer.concat(locked)), [1, 1, 1]);
  assert.deepEqual(read(Buffer.concat([locked[0]!, Buffer.alloc(LENGTH), locked[2]!])), [1, "broken", 1]);
  assert.deepEqual(read(Buffer.concat([locked[1]!, locked[0]!, locked[2]!])), ["broken", "broken", 1], "no answer counts for another image");
  assert.deepEqual([read(locked[0]!), read()], [[1, "broken", "broken"], ["broken", "broken", "broken"]], "what is missing was not looked at");
  const homes = new Map([["loyalty", { repository: "product-web-loyalty", unclear: "has two repositories" }]]), two = Object.assign([], { 5: { ...images[0]!, name: "loyalty" }, 6: images[1] }) as Asked[];
  assert.deepEqual(answersIn(Buffer.concat(locked), [5, 6], two, homes, open, "77", between).map(one => one.why), ["broken", null], "an app that is unclear in `org` stops only itself");
});
