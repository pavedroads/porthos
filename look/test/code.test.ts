import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { folder } from "../../shared/test/folder.ts";
import { keysInHistory, writeTestRepository } from "../code.ts";

const docker = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0, skip = docker || process.env["CI"] ? false : "no Docker here";

test("A key in an old commit", { skip }, async t => {
  const work = folder(t), { now, old, forgotten } = writeTestRepository(join(work, "test"));
  const keys = await keysInHistory(join(work, "test"), join(work, "look"));
  assert.deepEqual(keys.sort((a, b) => a.at < b.at ? -1 : 1), [
    { kind: "aws-access-key-id", at: "cloud.env:1", commit: forgotten },
    { kind: "github-pat", at: "settings.env:1", commit: old },
    { kind: "github-pat", at: "tests/now.env:1", commit: now },
  ]);
});

// Seen on 25 December: somebody copied a file with a key, and the next round told the same key again, at a place that never was.
test("A copy of a file is not a second key", { skip }, async t => {
  const work = folder(t), repository = join(work, "test"), { now, old } = writeTestRepository(repository);
  const git = (...args: string[]): Buffer => execFileSync("git", ["-C", repository, "-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgSign=false", ...args]);
  const commit = (message: string): void => { git("add", "--all"); git("commit", "--quiet", "--message", message); };
  mkdirSync(join(repository, "a"));
  writeFileSync(join(repository, "a/copy.env"), git("show", `${old}:settings.env`));
  commit("copy");
  for (let n = 1; n <= 4; n++) {
    appendFileSync(join(repository, "tests/now.env"), `LINE=${n}\n`);
    commit("the same key in a longer file");
  }
  const keys = await keysInHistory(repository, join(work, "look"));
  assert.deepEqual(keys.filter(key => key.kind === "github-pat"), [{ kind: "github-pat", at: "tests/now.env:1", commit: now }, { kind: "github-pat", at: "settings.env:1", commit: old }]);
});
