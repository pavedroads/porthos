import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { keysInHistory, writeTestRepository } from "../code.ts";

const docker = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0;

test("A key in an old commit", { skip: docker || process.env["CI"] ? false : "no Docker here" }, async () => {
  const folder = mkdtempSync(join(tmpdir(), "code-")), { old, forgotten } = writeTestRepository(join(folder, "test"));
  const keys = await keysInHistory(join(folder, "test"), join(folder, "look"));
  assert.deepEqual(keys.sort((a, b) => a.at < b.at ? -1 : 1), [
    { kind: "aws-access-key-id", at: "cloud.env:1", commit: forgotten },
    { kind: "github-pat", at: "settings.env:1", commit: old },
  ]);
});
