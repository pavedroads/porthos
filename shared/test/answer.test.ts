import assert from "node:assert/strict";
import { test } from "node:test";
import { type Answer, readAnswer, readCodeAnswer } from "../answer.ts";

const image = `sha256:${"a".repeat(64)}`, asked = { name: "refunds", image, under: ["product-api-refunds", "refunds"] };
const flaw = { id: "CVE-2024-9143", package: "openssl", version: "1.1.1w-0+deb11u1", in: "base", serious: true, attacked: false, fix: "1.1.1w-0+deb11u2", since: "2026-02-27" } as const;
const answer: Answer = { name: "refunds", image, state: "looked", why: null, looked: "2026-12-25T06:00:00.000Z", under: "refunds", build: "v1.0.0", base: { name: "node-26", digest: image }, moved: null, flaws: [flaw], keys: [{ kind: "github-pat", at: "/app/settings.env:2", print: "0a1b2c3d" }], more: 12 };
const between = { from: Date.parse("2026-12-25T05:58:00Z"), to: Date.parse("2026-12-25T06:04:00Z") };
const read = (change: object): Answer => readAnswer(JSON.stringify({ ...answer, ...change }), asked, between);

test("an answer in the right form is taken", () => {
  assert.deepEqual(read({}), answer);
});

test("an image that others made is named with its registry, and nothing else is a name", () => {
  const about = (name: string) => readAnswer(JSON.stringify({ ...answer, name, under: null, build: null, base: null, keys: [] }), { name, image, under: [] }, between).name;
  for (const name of ["quay.io/keycloak/keycloak:26.8.4", "docker.io/library/busybox:1.37.0", "ghcr.io/project-zot/zot-minimal-linux-amd64", "images/nats", "refunds"]) assert.equal(about(name), name);
  for (const name of ["quay.io/a b", "quay.io/a`b", "quay.io/a](https://example.com)", "Quay.io/a", "quay.io/", "quay.io/a:1:2", "a/b/c"]) assert.throws(() => about(name), /wrong form/, name);
});

test("An image that attacks the scanner", () => {
  assert.throws(() => read({ flaws: Array(401).fill(flaw) }), /too many lines/, "an answer that is too long");
  assert.throws(() => read({ sign: "this one too" }), /a field too many/, "an answer with a field too many");
  assert.throws(() => read({ flaws: [{ ...flaw, note: "x" }] }), /a field too many/);
  assert.throws(() => read({ image: `sha256:${"b".repeat(64)}` }), /another image/, "an answer about another image");
  assert.throws(() => read({ name: "payments" }), /another image/);
  assert.throws(() => read({ flaws: [{ ...flaw, package: "](https://example.com) @somebody" }] }), /wrong form/, "a name that would be a link in our finding");
  assert.throws(() => read({ flaws: [{ ...flaw, version: "1\n2" }] }), /wrong form/);
  assert.throws(() => read({ looked: "tomorrow" }), /wrong form/);
  assert.throws(() => read({ more: -1 }), /too small/);
  assert.throws(() => read({ state: "not-looked", why: "cannot-read" }), /contradicts itself/, "not looked, and yet it found something");
  assert.throws(() => read({ state: "looked", why: "broken" }), /contradicts itself/);
  assert.equal(read({ under: "product-api-refunds" }).under, "product-api-refunds");
  for (const under of ["product-api-payments", "payments", "images/node-26", null]) assert.throws(() => read({ under }), /no place where this image can lie/, "nobody signs for a place that the answer made up");
});

test("the answer about our code has a form too", () => {
  const key = { kind: "github-pat", at: "settings.env:1", commit: "a".repeat(40), print: null }, code = (keys: object[], more = {}) => JSON.stringify({ looked: "2026-12-25T06:00:00.000Z", repositories: [{ name: "refunds", part: "ours", looked: true, more: 0, keys }], ...more });
  assert.equal(readCodeAnswer(code([key]), between).repositories[0]!.keys.length, 1);
  assert.throws(() => readCodeAnswer(code([{ ...key, text: "the key itself" }]), between), /a field too many/);
  assert.throws(() => readCodeAnswer(code([{ ...key, commit: "main" }]), between), /wrong form/);
  assert.throws(() => readCodeAnswer(code([{ ...key, at: "a`b" }]), between), /wrong form/);
  assert.throws(() => readCodeAnswer(code(Array(31).fill(key)), between), /too many lines/);
});

test("an answer counts only when it was made in this run, by the clock of whoever signs", () => {
  for (const looked of ["2099-12-31T00:00:00.000Z", "2026-12-25T06:07:00.000Z", "2026-12-25T05:55:00.000Z", "2026-12-24T06:00:00.000Z"]) assert.throws(() => read({ looked }), /not in this run/, looked);
  for (const looked of ["2026-12-25T99:99:99Z", "2026-02-31T00:00:00Z"]) assert.throws(() => read({ looked }), /not in this run/, "a time that does not exist");
  assert.equal(read({ looked: "2026-12-25T06:05:00.000Z" }).looked, "2026-12-25T06:05:00.000Z", "two clocks may differ a little");
  for (const since of ["2026-13-45", "2026-02-31", "2027-03-01"]) assert.throws(() => read({ flaws: [{ ...flaw, since }] }), /a day that does not exist or has not come yet/, since);
  assert.throws(() => readCodeAnswer(JSON.stringify({ looked: "2099-12-31T00:00:00.000Z", repositories: [] }), between), /not in this run/);
});
