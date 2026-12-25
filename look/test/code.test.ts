import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import type { CodeKey, Part } from "../../shared/answer.ts";
import { folder } from "../../shared/test/folder.ts";
import { keysInHistory, ownPulls, writeTestRepository } from "../code.ts";
import { falseKeys } from "../test-image.ts";

const docker = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0, skip = docker || process.env["CI"] ? false : "no Docker here";

test("A key in an old commit", { skip }, async t => {
  const work = folder(t), { now, old, forgotten } = writeTestRepository(join(work, "test"));
  const { keys, more } = await keysInHistory(join(work, "test"), join(work, "look"));
  assert.equal(more, 0);
  assert.deepEqual(plain(keys).sort((a, b) => a.at < b.at ? -1 : 1), [
    { kind: "aws-access-key-id", at: "cloud.env:1", commit: forgotten },
    { kind: "github-pat", at: "settings.env:1", commit: old },
    { kind: "github-pat", at: "tests/now.env:1", commit: now },
  ]);
  assert.equal(new Set(keys.map(key => key.print)).size, 3, "each key has a checksum of its own");
});

/** A repository to play with, and a hand to change it. */
function play(t: TestContext) {
  const work = folder(t), repository = join(work, "test"), made = writeTestRepository(repository);
  const git = (...args: string[]): Buffer => execFileSync("git", ["-C", repository, "-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgSign=false", ...args], { stdio: ["ignore", "pipe", "ignore"] });
  const write = (file: string, text: string | Buffer): void => { mkdirSync(dirname(join(repository, file)), { recursive: true }); writeFileSync(join(repository, file), text); };
  const commit = (message: string): string => { git("add", "--all"); git("commit", "--quiet", "--message", message); return git("rev-parse", "HEAD").toString().trim(); };
  let looks = 0;
  return { ...made, repository, git, write, commit, look: (part?: Part, own?: number[]) => keysInHistory(repository, join(work, `look${looks++}`), part, own) };
}
const plain = (keys: CodeKey[]): Omit<CodeKey, "print">[] => keys.map(({ print: _, ...key }) => key);
const line = (): string => `HUB=${falseKeys().hub}\n`;

// Seen on 25 December: somebody copied a file with a key, and the next round told the same key again, at a place that never was.
test("One key is told once, also when its file is copied, moved or changed", { skip }, async t => {
  const { repository, now, old, git, write, commit, look } = play(t);
  write("a/copy.env", git("show", `${old}:settings.env`));
  commit("copy");
  for (let n = 1; n <= 4; n++) {
    appendFileSync(join(repository, "tests/now.env"), `LINE=${n}\n`);
    commit("the same key in a longer file");
  }
  mkdirSync(join(repository, "config"));
  git("mv", "tests/now.env", "config/later.env");
  commit("move");
  write("config/later.env", `FIRST=1\n${readFileSync(join(repository, "config/later.env"), "utf8")}`);
  commit("and the key stands on another line now");
  assert.deepEqual(plain((await look()).keys).filter(key => key.kind === "github-pat"), [{ kind: "github-pat", at: "settings.env:1", commit: old }, { kind: "github-pat", at: "tests/now.env:1", commit: now }]);
});

test("A second key in the same file is told too", { skip }, async t => {
  const { old, write, commit, look } = play(t);
  write("settings.env", line());
  const second = commit("another key, a week later"), keys = (await look()).keys.filter(key => key.at === "settings.env:1");
  assert.deepEqual(keys.map(key => key.commit), [second, old], "the newest first");
  assert.notEqual(keys[0]!.print, keys[1]!.print);
});

test("Pull requests from outside have a look of their own, and never touch the one at our own code", { skip }, async t => {
  const { old, now, forgotten, git, write, commit, look } = play(t), propose = (number: number, files: number): string => {
    git("switch", "--quiet", "--create", `try-${number}`);
    for (let n = 0; n < files; n++) write(`pull-${number}/${n}.env`, line());
    const made = commit("a proposal");
    git("update-ref", `refs/pull/${number}/head`, made);
    git("switch", "--quiet", "main");
    git("branch", "--quiet", "-D", `try-${number}`);
    return made;
  };
  const mine = propose(7, 1), theirs = propose(8, 40);
  const ours = await look("ours", [7]);
  assert.deepEqual(new Set(ours.keys.map(key => key.commit)), new Set([old, now, forgotten, mine]), "with the pull request from a branch of our own");
  assert.equal(ours.more, 0);
  const outside = await look("outside", [7]);
  assert.deepEqual([outside.keys.length, outside.more, new Set(outside.keys.map(key => key.commit))], [5, 35, new Set([theirs])], "only what is not ours, and it says how many more there are");
  assert.deepEqual(await look("outside", [7, 8]), { keys: [], more: 0 });
});

test("pull requests from our own branches stay ours, also when the repository gets a new name meanwhile", async t => {
  const real = globalThis.fetch, before = process.env["GH_TOKEN"], asked: string[] = [];
  t.after(() => { globalThis.fetch = real; if (before === undefined) delete process.env["GH_TOKEN"]; else process.env["GH_TOKEN"] = before; });
  process.env["GH_TOKEN"] = "not-a-real-one";
  // We ask with the old name, and GitHub answers with the new one.
  const base = { repo: { id: 7, full_name: "pavedroads/product-api-payments" } };
  globalThis.fetch = async address => { asked.push(String(address)); return Response.json([{ number: 1, head: base, base }, { number: 2, head: { repo: { id: 9, full_name: "somebody/payments" } }, base }, { number: 3, head: { repo: null }, base }]); };
  assert.deepEqual(await ownPulls("payments"), [1], "one from outside is no pull request of ours, and neither is one whose repository is gone");
  assert.match(asked[0]!, /\/repos\/pavedroads\/payments\/pulls\?state=all/);
});
