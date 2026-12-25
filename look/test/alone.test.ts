import assert from "node:assert/strict";
import { test } from "node:test";
import type { Flaw } from "../../shared/answer.ts";
import { added, placeOf } from "../alone.ts";

const digest = `sha256:${"a".repeat(64)}`;

test("an image is found by its registry, its name and its digest", () => {
  assert.deepEqual(placeOf(`docker.io/library/nats:2.15.4-alpine@${digest}`), { registry: "https://registry-1.docker.io", repository: "library/nats", digest });
  assert.deepEqual(placeOf(`gcr.io/distroless/nodejs26-debian13:nonroot@${digest}`), { registry: "https://gcr.io", repository: "distroless/nodejs26-debian13", digest });
  assert.throws(() => placeOf("docker.io/library/nats:latest"), /sha256/);
  assert.throws(() => placeOf(`nats@${digest}`), /registry/);
});

test("a new base is held up by a flaw that the last one did not have, and by no other", () => {
  const flaw = (id: string, name = "openssl"): Flaw => ({ id, package: name, version: "1", in: "app", serious: true, attacked: false, fix: null, since: null });
  assert.deepEqual(added([flaw("CVE-1"), flaw("CVE-2")], [flaw("CVE-1")]).map(one => one.id), ["CVE-2"]);
  assert.deepEqual(added([flaw("CVE-1", "zlib")], [flaw("CVE-1")]).length, 1, "the same number in another package");
  assert.deepEqual(added([flaw("CVE-1")], [flaw("CVE-1"), flaw("CVE-3")]), []);
});
