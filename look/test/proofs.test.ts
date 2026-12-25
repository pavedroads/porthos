import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Lists } from "../../shared/lists.ts";
import { identityOf, signerOf } from "../../shared/names.ts";
import { type Sources, checkProofs, compare, statementsAt, trustedKeys } from "../proofs.ts";

const image = `sha256:${"a".repeat(64)}`, other = `sha256:${"b".repeat(64)}`, base = `sha256:${"c".repeat(64)}`;
const lists = { versions: { app: ["v1.0.0", "v1.1.0"], tool: ["v1.0.0"] } } as Lists;
type Record = { name: string; image: string; type: string; signer: string; repository: string; ref: string; owner: string; predicate?: object };
const partsList = { packages: [{ SPDXID: "SPDXRef-Base", name: "ghcr.io/pavedroads/images/node-26", checksums: [{ algorithm: "SHA256", checksumValue: base.slice(7) }] }] };
const signedBy = (version: string, change: Partial<Record> = {}): Record[] => ["https://slsa.dev/provenance/v1", "https://spdx.dev/Document/v2.3"].map(type => ({
  name: "refunds", image, type, signer: `https://github.com/pavedroads/workflows/.github/workflows/app.yml@refs/tags/${version}`, repository: "pavedroads/refunds", ref: "refs/heads/main", owner: "372887418",
  ...(type.includes("spdx") ? { predicate: partsList } : {}), ...change,
}));

/** Plays GitHub, the registry and `gh attestation verify`: it knows the records above and compares all that it was asked to compare. */
const github = (records: Record[]): Sources => ({
  statements: async (_repository, digest, type) => records.filter(one => digest === image && one.type === type),
  image: async (name, digest) => Buffer.from(`${name}@${digest}`),
  compare: async (about, statements, args) => {
  const option = (name: string): string => args[args.indexOf(name) + 1] ?? "";
  const good = (statements as Record[]).filter(one => about.toString() === `${one.name}@${one.image}` && option("--repo") === one.repository && new RegExp(option("--cert-identity-regex")).test(one.signer)
    && option("--source-ref") === one.ref && option("--predicate-type") === one.type && args.includes("--deny-self-hosted-runners"));
  return good.length === 0 ? undefined : JSON.stringify(good.map(one => ({ verificationResult: {
    signature: { certificate: { sourceRepositoryOwnerIdentifier: one.owner, subjectAlternativeName: one.signer } },
    statement: { subject: [{ name: one.name, digest: { sha256: one.image.slice(7) } }], predicate: one.predicate ?? {} },
  } })));
  },
});
const why = async (name: string, records: Record[]): Promise<string | null> => (await checkProofs(name, image, lists, github(records))).why;

test("Pushed by hand", async () => {
  assert.equal(await why("refunds", []), "build-record");
  assert.equal(await why("refunds", signedBy("v1.0.0").slice(0, 1)), "parts-list", "a build record, but no list of its parts");
  assert.equal(await why("refunds", signedBy("v1.0.0").map(one => ({ ...one, predicate: { packages: [] } }))), "parts-list", "a list that does not name the base");
  assert.equal(await why("refunds", signedBy("v1.0.0", { image: other })), "build-record", "the record of another image");
  assert.equal(await why("refunds", signedBy("v1.0.0", { repository: "pavedroads/payments" })), "build-record", "built from another repository of ours");
  assert.equal(await why("refunds", signedBy("v1.0.0", { ref: "refs/heads/try" })), "build-record", "built from a branch");
  assert.equal(await why("refunds", signedBy("v1.0.0", { owner: "1" })), "build-record", "somebody else who took our name");
  assert.equal(await why("nobody/knows", []), "name");
  assert.equal(await why("handbook", signedBy("v1.0.0", { name: "handbook", repository: "pavedroads/handbook" })), "name", "a repository that builds no image");
});

test("A version nobody has added", async () => {
  assert.equal(await why("refunds", signedBy("v1.2.0")), "build-record");
  assert.equal(await why("refunds", signedBy("v1.0.0-more")), "build-record", "the pattern goes to the last letter");
  assert.equal(await why("refunds", signedBy("v1.0.0", { signer: "https://github.com/pavedroads/workflows/.github/workflows/app.yml@refs/heads/main" })), "build-record");
});

test("the pattern for a signer goes from the first letter to the last, and a point is a point", () => {
  const fits = (signer: string): boolean => new RegExp(identityOf(signerOf("refunds")!, ["v1.0.0"])).test(signer), good = "https://github.com/pavedroads/workflows/.github/workflows/app.yml@refs/tags/v1.0.0";
  assert.deepEqual([good, `${good}-more`, `https://example.com/${good}`, good.replace("v1.0.0", "v1x0.0"), good.replace("app.yml", "tool.yml")].map(fits), [true, false, false, false, false]);
  assert.ok(!new RegExp(identityOf(signerOf("refunds")!, [])).test(good), "no version on the list, no image");
});

test("an image of our shared build is opened, and so is our copy", async () => {
  assert.deepEqual(await checkProofs("refunds", image, lists, github(signedBy("v1.1.0"))), { why: null, build: "v1.1.0", base: { name: "node-26", digest: base } });
  const copy: Record = { name: "images/node-26", image, type: "https://pavedroads.dev/evidence/copy/v1", signer: "https://github.com/pavedroads/images/.github/workflows/copy.yml@refs/heads/main", repository: "pavedroads/images", ref: "refs/heads/main", owner: "372887418", predicate: { name: "node-26" } };
  assert.deepEqual(await checkProofs("images/node-26", image, lists, github([copy])), { why: null, build: null, base: { name: "node-26", digest: image } });
  assert.equal(await why("images/node-26", [{ ...copy, predicate: { name: "java-25" } }]), "copy", "our copy of something else");
  assert.equal(await why("images/node-26", signedBy("v1.0.0", { name: "images/node-26", repository: "pavedroads/images" })), "copy");
});

test("when GitHub, the registry or the keys can't be reached, nobody has looked, and that is no no", async t => {
  const good = github(signedBy("v1.0.0")), broken = async (): Promise<never> => { throw new Error("not reached"); };
  for (const change of [{ statements: broken }, { image: broken }, { compare: broken }]) await assert.rejects(checkProofs("refunds", image, lists, { ...good, ...change }), /not reached/);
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
