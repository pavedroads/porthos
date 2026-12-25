import assert from "node:assert/strict";
import { test } from "node:test";
import { LENGTH, makeKey, seal, unseal } from "../seal.ts";

test("only the job that made the lock can open the answer", () => {
  const mine = makeKey(), other = makeKey(), sealed = seal("nothing found", mine.lock, "run 1 0");
  assert.equal(unseal(sealed, mine.open, "run 1 0"), "nothing found");
  assert.throws(() => unseal(sealed, other.open, "run 1 0"));
  assert.throws(() => unseal(sealed, mine.open, "run 2 0"), "an answer of another run");
  const changed = Buffer.from(sealed);
  changed[100]! ^= 1;
  assert.throws(() => unseal(changed, mine.open, "run 1 0"));
});

test("a long answer and a short one have the same length", () => {
  const { lock } = makeKey();
  assert.equal(seal("", lock, "x").length, LENGTH);
  assert.equal(seal("a".repeat(100_000), lock, "x").length, LENGTH);
  assert.throws(() => seal("a".repeat(LENGTH), lock, "x"), /too long/);
});
