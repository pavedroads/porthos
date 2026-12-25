import assert from "node:assert/strict";
import { test } from "node:test";
import { isNewer, nextOf } from "../versions.ts";

test("the newer one of two versions, as makers write them", () => {
  const rising = [["go1.27.4", "1.27.5"], ["go1.9.1", "1.27.0"], ["v0.63.0", "0.64.0"], ["1.1.1w-0+deb11u1", "1.1.1w-0+deb11u2"], ["1.27.0-rc.1", "1.27.0"], ["1.27.0", "1.27.0.1"], ["2.0.0~rc1", "2.0.0"], ["3.24.4-r0", "3.24.4-r1"], ["v0.0.0-20260605182440-f18fd540c0e8", "1.11.7"]];
  for (const [old, young] of rising as [string, string][]) assert.deepEqual([isNewer(young, old), isNewer(old, young)], [true, false], `${old} and ${young}`);
  assert.equal(isNewer("v1.2.3", "1.2.3"), false, "the same one is not newer than itself");
});

test("a fix is the first version after what is there, and never an older one", () => {
  assert.equal(nextOf("go1.27.4", ["1.26.12", "1.27.5"]), "1.27.5");
  assert.equal(nextOf("go1.26.4", ["1.26.12", "1.27.5"]), "1.26.12");
  assert.equal(nextOf("26.15.0", ["22.24.0", "24.24.0", "26.16.0"]), "26.16.0");
  assert.equal(nextOf("unknown", ["1.0.0"]), "1.0.0", "when nobody can compare, the scanner's own word counts");
  assert.equal(nextOf("1.0.0", []), undefined);
});
