import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { folder } from "../../shared/test/folder.ts";
import { keysInHistory, writeTestRepository } from "../code.ts";

const docker = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0;

test("A key in an old commit", { skip: docker || process.env["CI"] ? false : "no Docker here" }, async t => {
  const work = folder(t), { now, old, forgotten } = writeTestRepository(join(work, "test"));
  const keys = await keysInHistory(join(work, "test"), join(work, "look"));
  assert.deepEqual(keys.sort((a, b) => a.at < b.at ? -1 : 1), [
    { kind: "aws-access-key-id", at: "cloud.env:1", commit: forgotten },
    { kind: "github-pat", at: "settings.env:1", commit: old },
    { kind: "github-pat", at: "tests/now.env:1", commit: now },
  ]);
});
