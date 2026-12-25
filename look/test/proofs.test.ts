import assert from "node:assert/strict";
import { test } from "node:test";
import type { Lists } from "../../shared/lists.ts";
import { identityOf, signerOf } from "../../shared/names.ts";
import { type Ask, checkProofs } from "../proofs.ts";

const image = `sha256:${"a".repeat(64)}`, other = `sha256:${"b".repeat(64)}`, base = `sha256:${"c".repeat(64)}`;
const lists = { versions: { app: ["v1.0.0", "v1.1.0"], tool: ["v1.0.0"] } } as Lists;
type Record = { name: string; image: string; type: string; signer: string; repository: string; ref: string; owner: string; predicate?: object };
const partsList = { packages: [{ SPDXID: "SPDXRef-Base", name: "ghcr.io/pavedroads/images/node-26", checksums: [{ algorithm: "SHA256", checksumValue: base.slice(7) }] }] };
const signedBy = (version: string, change: Partial<Record> = {}): Record[] => ["https://slsa.dev/provenance/v1", "https://spdx.dev/Document/v2.3"].map(type => ({
  name: "refunds", image, type, signer: `https://github.com/pavedroads/workflows/.github/workflows/app.yml@refs/tags/${version}`, repository: "pavedroads/refunds", ref: "refs/heads/main", owner: "372887418",
  ...(type.includes("spdx") ? { predicate: partsList } : {}), ...change,
}));

/** Answers as `gh attestation verify` does: it knows the records above and compares all that it was asked to compare. */
const github = (records: Record[]): Ask => async args => {
  const option = (name: string): string => args[args.indexOf(name) + 1] ?? "", [, , address = ""] = args;
  const good = records.filter(one => address === `oci://ghcr.io/pavedroads/${one.name}@${one.image}` && option("--repo") === one.repository && new RegExp(option("--cert-identity-regex")).test(one.signer)
    && option("--source-ref") === one.ref && option("--predicate-type") === one.type && args.includes("--deny-self-hosted-runners"));
  return good.length === 0 ? undefined : JSON.stringify(good.map(one => ({ verificationResult: {
    signature: { certificate: { sourceRepositoryOwnerIdentifier: one.owner, subjectAlternativeName: one.signer } },
    statement: { subject: [{ name: one.name, digest: { sha256: one.image.slice(7) } }], predicate: one.predicate ?? {} },
  } })));
};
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
