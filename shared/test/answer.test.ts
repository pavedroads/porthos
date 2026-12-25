import assert from "node:assert/strict";
import { test } from "node:test";
import { type Answer, readAnswer, readCodeAnswer } from "../answer.ts";

const image = `sha256:${"a".repeat(64)}`, asked = { name: "refunds", image };
const flaw = { id: "CVE-2024-9143", package: "openssl", version: "1.1.1w-0+deb11u1", in: "base", serious: true, attacked: false, fix: "1.1.1w-0+deb11u2", since: "2026-02-27" } as const;
const answer: Answer = { ...asked, state: "looked", why: null, looked: "2026-12-25T06:00:00.000Z", build: "v1.0.0", base: { name: "node-26", digest: image }, moved: null, flaws: [flaw], keys: [{ kind: "github-pat", at: "/app/settings.env:2" }], more: 12 };
const read = (change: object): Answer => readAnswer(JSON.stringify({ ...answer, ...change }), asked);

test("an answer in the right form is taken", () => {
  assert.deepEqual(read({}), answer);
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
});

test("the answer about our code has a form too", () => {
  const key = { kind: "github-pat", at: "settings.env:1", commit: "a".repeat(40) }, code = (keys: object[], more = {}) => JSON.stringify({ looked: "2026-12-25T06:00:00.000Z", repositories: [{ name: "refunds", looked: true, keys }], ...more });
  assert.equal(readCodeAnswer(code([key])).repositories[0]!.keys.length, 1);
  assert.throws(() => readCodeAnswer(code([{ ...key, text: "the key itself" }])), /a field too many/);
  assert.throws(() => readCodeAnswer(code([{ ...key, commit: "main" }])), /wrong form/);
  assert.throws(() => readCodeAnswer(code([{ ...key, at: "a`b" }])), /wrong form/);
  assert.throws(() => readCodeAnswer(code(Array(31).fill(key))), /too many lines/);
});
