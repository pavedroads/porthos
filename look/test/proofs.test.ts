import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildHome } from "@pavedroads/specs/words";
import type { Lists } from "../../shared/lists.ts";
import { identityOf, signersOf } from "../../shared/signers.ts";
import { type Sources, checkProofs, compare, numberAt, statementsAt, trustedKeys } from "../proofs.ts";

const image = `sha256:${"a".repeat(64)}`, other = `sha256:${"b".repeat(64)}`, base = `sha256:${"c".repeat(64)}`;
/** The repository of `payments` has a new name already, and the one of `refunds` not yet. */
const homes: Lists["homes"] = new Map([["payments", { repository: "product-api-payments" }], ["refunds", { repository: "refunds" }], ["loyalty", { repository: "product-api-loyalty" }]]);
const lists = { versions: { app: ["v1.1.0", "v1.3.0"], tool: ["v1.3.0"] }, homes } as Lists;
type Record = { name: string; image: string; type: string; signer: string; repository: string; number: string; ref: string; owner: string; predicate?: object };
const partsList = { packages: [{ SPDXID: "SPDXRef-Base", name: "ghcr.io/pavedroads/images/node-26", checksums: [{ algorithm: "SHA256", checksumValue: base.slice(7) }] }] };
const signedBy = (version: string, change: Partial<Record> = {}): Record[] => ["https://slsa.dev/provenance/v1", "https://spdx.dev/Document/v2.3"].map(type => ({
  name: "refunds", image, type, signer: `https://github.com/pavedroads/${buildHome(version)}/.github/workflows/app.yml@refs/tags/${version}`, repository: "pavedroads/refunds", number: "7", ref: "refs/heads/main", owner: "372887418",
  ...(type.includes("spdx") ? { predicate: partsList } : {}), ...change,
}));

/** Plays GitHub, the registry and `gh attestation verify`: it knows the records above and compares all that it was asked to compare. An image lies under the name that its record says, or under those in `lies`. */
const github = (records: Record[], lies = ["refunds", ...records.map(one => one.name)]): Sources => ({
  statements: async (_repository, digest, type) => records.filter(one => digest === image && one.type === type),
  number: async () => "7",
  image: async (under, digest) => lies.includes(under) ? Buffer.from(`${under}@${digest}`) : undefined,
  compare: async (about, statements, args) => {
  const option = (name: string): string => args[args.indexOf(name) + 1] ?? "";
  const good = (statements as Record[]).filter(one => about.toString() === `${one.name}@${one.image}` && option("--repo") === one.repository && new RegExp(option("--cert-identity-regex")).test(one.signer)
    && option("--source-ref") === one.ref && option("--predicate-type") === one.type && args.includes("--deny-self-hosted-runners"));
  return good.length === 0 ? undefined : JSON.stringify(good.map(one => ({ verificationResult: {
    signature: { certificate: { sourceRepositoryOwnerIdentifier: one.owner, sourceRepositoryIdentifier: one.number, subjectAlternativeName: one.signer } },
    statement: { subject: [{ name: one.name, digest: { sha256: one.image.slice(7) } }], predicate: one.predicate ?? {} },
  } })));
  },
});
const why = async (name: string, records: Record[]): Promise<string | null> => (await checkProofs(name, image, lists, github(records))).why;

test("Pushed by hand", async () => {
  assert.equal(await why("refunds", []), "build-record");
  assert.equal(await why("refunds", signedBy("v1.3.0").slice(0, 1)), "parts-list", "a build record, but no list of its parts");
  assert.equal(await why("refunds", signedBy("v1.3.0").map(one => ({ ...one, predicate: { packages: [] } }))), "parts-list", "a list that does not name the base");
  assert.equal(await why("refunds", signedBy("v1.3.0", { image: other })), "build-record", "the record of another image");
  assert.equal(await why("refunds", signedBy("v1.3.0", { repository: "pavedroads/payments" })), "build-record", "built from another repository of ours");
  assert.equal(await why("refunds", signedBy("v1.3.0", { ref: "refs/heads/try" })), "build-record", "built from a branch");
  assert.equal(await why("refunds", signedBy("v1.3.0", { owner: "1" })), "build-record", "somebody else who took our name");
  assert.equal(await why("nobody/knows", []), "name");
  assert.equal(await why("handbook", signedBy("v1.3.0", { name: "handbook", repository: "pavedroads/handbook" })), "name", "a repository that builds no image");
});

/** What the shared build signs in this repository. It names the image after the repository. */
const builtIn = (repository: string, version = "v1.3.0", under = repository): Record[] => signedBy(version, { name: under, repository: `pavedroads/${repository}` });

test("Built before the new name", async () => {
  const good = { why: null, base: { name: "node-26", digest: base } };
  for (const older of ["payments", "app-api-payments"]) assert.deepEqual(await checkProofs("payments", image, lists, github(builtIn(older, "v1.1.0"))), { ...good, under: older, build: "v1.1.0" }, `last week, under ${older}`);
  assert.deepEqual(await checkProofs("payments", image, lists, github(builtIn("product-api-payments"))), { ...good, under: "product-api-payments", build: "v1.3.0" }, "and today, under the new one");
  assert.deepEqual(await checkProofs("loyalty", image, lists, github(builtIn("product-api-loyalty"))), { ...good, under: "product-api-loyalty", build: "v1.3.0" }, "an app that never had another name");
});

test("A build that runs while the name changes", async () => {
  const before = builtIn("payments"), after = builtIn("product-api-payments", "v1.3.0", "payments");
  assert.deepEqual([await why("payments", after), await why("payments", [before[0]!, after[1]!])], [null, null], "the image went out under the old name, and it was signed with the new one");
  assert.equal((await checkProofs("payments", image, lists, github(after))).under, "payments");
});

test("The minute before the new name", async () => {
  const there = github(builtIn("payments")), asked = new Set<string>(), minute: Sources = { ...there, statements: async (repository, ...rest) => { asked.add(repository); return repository === "payments" ? there.statements(repository, ...rest) : []; } };
  const { why, under } = await checkProofs("payments", image, lists, minute);
  assert.deepEqual([why, under, [...asked]], [null, "payments", ["product-api-payments", "app-api-payments", "payments"]], "GitHub knows only an old name, and that is no mistake of anybody");
  await assert.rejects(checkProofs("payments", image, lists, { ...minute, statements: async repository => { if (repository === "payments") throw new Error("not reached"); return []; } }), /not reached/, "an answer about one name is no answer about the other");
  await assert.rejects(checkProofs("payments", image, lists, github(builtIn("payments"), [])), /no such image/, "a record without its image is nothing that anybody could look at");
});

test("an app that is unclear in `org` is not looked at, and nothing is held against its image", async () => {
  const today = { ...lists, homes: new Map([...homes, ["loyalty", { repository: "product-web-loyalty", unclear: "has two repositories" }]]) };
  await assert.rejects(checkProofs("loyalty", image, today, github(builtIn("product-api-loyalty"))), /loyalty has two repositories/);
  assert.equal((await checkProofs("payments", image, today, github(builtIn("product-api-payments")))).why, null, "and every other app goes on");
});

test("Built in the repository of another app", async () => {
  for (const [repository, under] of [
    ["refunds", "payments"], ["product-api-refunds", "payments"], ["product-api-refunds", "product-api-payments"], ["product-web-payments", "product-api-payments"], ["app-web-payments", "app-api-payments"], ["app-api-refunds", "app-api-payments"], ["product-api-pay", "payments"], ["product-api-payment", "product-api-payments"],
  ] as const) assert.equal(await why("payments", builtIn(repository, "v1.3.0", under)), "build-record", `${repository}, and it lies under ${under}`);
  assert.equal(await why("refunds", builtIn("product-api-refunds", "v1.3.0", "refunds")), "build-record", "a new name counts only when `org` says it");
  for (const name of ["product-api-payments", "practice-app"]) assert.equal(await why(name, builtIn(name)), "name", `${name} is no app in the list of \`org\``);
});

test("Somebody takes the old name", async () => {
  // The repository of `payments` is called product-api-payments now, and somebody has made a new one called `payments`. The new one has another number.
  const there = github(builtIn("payments")), asked: string[] = [], real: Sources = { ...there, number: async repository => { asked.push(repository); return repository === "product-api-payments" ? "7" : "8"; } };
  assert.equal((await checkProofs("payments", image, lists, real)).why, null, "an image from before counts");
  assert.deepEqual(asked, ["product-api-payments"], "the name of today says which repository it is");
  const taken = builtIn("payments").map(one => ({ ...one, number: "8" }));
  assert.equal((await checkProofs("payments", image, lists, { ...github(taken), number: real.number })).why, "build-record", "and one that was built in the new repository does not");
  const minute: Sources = { ...there, number: async repository => repository === "payments" ? "7" : undefined };
  assert.equal((await checkProofs("payments", image, lists, minute)).why, null, "until GitHub knows the new name, the old one leads to the same repository");
});

test("A version nobody has added", async () => {
  assert.equal(await why("refunds", signedBy("v1.4.0")), "build-record");
  assert.equal(await why("refunds", signedBy("v1.3.0-more")), "build-record", "the pattern goes to the last letter");
  assert.equal(await why("refunds", signedBy("v1.3.0", { signer: "https://github.com/pavedroads/platform-workflows/.github/workflows/app.yml@refs/heads/main" })), "build-record");
});

test("the pattern for a signer goes from the first letter to the last, and a point is a point", () => {
  const fits = (signer: string): boolean => new RegExp(identityOf(signersOf("refunds", homes)[0]!, ["v1.3.0"])).test(signer), good = "https://github.com/pavedroads/platform-workflows/.github/workflows/app.yml@refs/tags/v1.3.0";
  assert.deepEqual([good, `${good}-more`, `https://example.com/${good}`, good.replace("v1.3.0", "v1x3.0"), good.replace("app.yml", "tool.yml")].map(fits), [true, false, false, false, false]);
  assert.ok(!new RegExp(identityOf(signersOf("refunds", homes)[0]!, [])).test(good), "no version on the list, no image");
});

test("The shared build had another name up to v1.1.0, and each version counts only under its own", () => {
  const signer = (repository: string, version: string, file = "app.yml"): string => `https://github.com/pavedroads/${repository}/.github/workflows/${file}@refs/tags/${version}`;
  for (const [name, file] of [["refunds", "app.yml"], ["pave", "tool.yml"]] as const) {
    const pattern = new RegExp(identityOf(signersOf(name, homes)[0]!, ["v1.0.0", "v1.1.0", "v1.3.0"]));
    assert.deepEqual([signer("workflows", "v1.0.0", file), signer("workflows", "v1.1.0", file), signer("platform-workflows", "v1.3.0", file)].map(one => pattern.test(one)), [true, true, true], name);
    assert.deepEqual([signer("workflows", "v1.3.0", file), signer("platform-workflows", "v1.1.0", file), `${signer("workflows", "v1.1.0", file)}|${signer("platform-workflows", "v1.3.0", file)}`].map(one => pattern.test(one)), [false, false, false], "nobody ever brought that out");
  }
});

test("an image of our shared build is opened, and so is our copy", async () => {
  assert.deepEqual(await checkProofs("refunds", image, lists, github(signedBy("v1.1.0"))), { why: null, under: "refunds", build: "v1.1.0", base: { name: "node-26", digest: base } });
  const copy: Record = { name: "images/node-26", image, type: "https://pavedroads.dev/evidence/copy/v1", signer: "https://github.com/pavedroads/platform-images/.github/workflows/copy.yml@refs/heads/main", repository: "pavedroads/platform-images", number: "7", ref: "refs/heads/main", owner: "372887418", predicate: { name: "node-26" } };
  assert.deepEqual(await checkProofs("images/node-26", image, lists, github([copy])), { why: null, under: "images/node-26", build: null, base: { name: "node-26", digest: image } });
  assert.equal(await why("images/node-26", [{ ...copy, predicate: { name: "java-25" } }]), "copy", "our copy of something else");
  assert.equal(await why("images/node-26", signedBy("v1.3.0", { name: "images/node-26", repository: "pavedroads/platform-images" })), "copy");
});

test("when GitHub, the registry or the keys can't be reached, nobody has looked, and that is no no", async t => {
  const good = github(signedBy("v1.3.0")), broken = async (): Promise<never> => { throw new Error("not reached"); };
  for (const change of [{ statements: broken }, { number: broken }, { number: async () => undefined }, { image: broken }, { compare: broken }]) await assert.rejects(checkProofs("refunds", image, lists, { ...good, ...change }), /not reached|no such repository/);
  let status = 503, body = "{}", asked = 0;
  const server = createServer((_, response) => { asked++; response.writeHead(status).end(body); });
  await new Promise<void>(done => { server.listen(0, "127.0.0.1", done); });
  t.after(() => server.close());
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ask = (api = address): Promise<object[]> => statementsAt("refunds", image, "x", api, 1);
  await assert.rejects(ask(), /does not say/);
  assert.equal(asked, 3, "it asks three times");
  await assert.rejects(ask("http://127.0.0.1:1"), /does not say/);
  [status, body] = [200, '{"attestations":[{"bundle":null}]}'];
  await assert.rejects(ask(), /does not say/, "a statement that does not come along");
  body = "<html>";
  await assert.rejects(ask(), /does not say/);
  [status, body] = [404, "{}"];
  assert.deepEqual(await ask(), [], "there is none, and that is an answer");
  [status, body] = [200, '{"attestations":[]}'];
  assert.deepEqual(await ask(), []);
  [status, body] = [200, '{"attestations":[{"bundle":{"a":1}}]}'];
  assert.deepEqual(await ask(), [{ a: 1 }]);
  const number = (): Promise<string | undefined> => numberAt("refunds", address, 1);
  await assert.rejects(number(), /does not say/, "an answer without a number");
  body = '{"id":7}';
  assert.equal(await number(), "7");
  [status, body] = [404, "{}"];
  assert.equal(await number(), undefined);
});

test("the real command says yes to our copy, no to another image, and nothing when the keys do not come", async t => {
  const { image: bytes, statement, args } = JSON.parse(readFileSync(new URL("../known-good.json", import.meta.url), "utf8")), before = process.env["HTTPS_PROXY"];
  t.after(() => { if (before === undefined) delete process.env["HTTPS_PROXY"]; else process.env["HTTPS_PROXY"] = before; });
  process.env["HTTPS_PROXY"] = "http://127.0.0.1:9";
  await assert.rejects(trustedKeys(), /do not come/);
  if (before === undefined) delete process.env["HTTPS_PROXY"]; else process.env["HTTPS_PROXY"] = before;
  assert.match(await compare(Buffer.from(bytes, "base64"), [statement], args) ?? "", /images\/node-26/);
  assert.equal(await compare(Buffer.from("{}"), [statement], args), undefined, "another image");
  const half = (await trustedKeys()).split("\n").find(line => !line.includes("fulcio.sigstore.dev"))!;
  await assert.rejects(compare(Buffer.from("{}"), [statement], args, async () => half), /no to a statement that is good/, "with keys that lack our signer nobody can say no");
  assert.equal(await compare(Buffer.from(bytes, "base64"), [statement], args.map((one: string) => one.replace("copy.yml", "other.yml"))), undefined, "another signer");
});
