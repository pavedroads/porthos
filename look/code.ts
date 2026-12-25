// The other half of the daily round: was there ever a key in one of our repositories, also in an old commit or on a forgotten branch?
// node look/code.ts   Writes the locked answer into work/answer/answer, like the jobs that look at an image. It has no right to write and no way to sign.
// Which repositories we have is public, so their names are printed. What came out is not.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CodeAnswer, CodeKey } from "../shared/answer.ts";
import { ORGANISATION } from "../shared/names.ts";
import { evenOut, github, handedOver } from "../shared/run.ts";
import { seal } from "../shared/seal.ts";
import { keysInFiles } from "./open.ts";
import { type KeyReport, cut, keysIn } from "./short.ts";
import { falseKeys } from "./test-image.ts";

const LARGEST = 2 * 1024 * 1024, MOST = 30; // a key stands in a text, and larger files are pictures

function git(folder: string, args: string[], input = ""): Buffer {
  const { status, stdout } = spawnSync("git", ["-C", folder, "-c", "core.quotePath=false", ...args], { input, maxBuffer: 1024 ** 3, stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env["PATH"], HOME: folder, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" } });
  if (status !== 0) throw new Error("git ended with a mistake"); // and it says no more, because strangers read our lines
  return stdout;
}

/** All branches, tags and pull requests, and every file that ever stood in them: each one once, named by its number. So a key in a folder called `tests` is a key too. */
function unpack(address: string, work: string): void {
  mkdirSync(join(work, "files"), { recursive: true });
  git(work, ["clone", "--quiet", "--mirror", address, "git"]);
  const every = git(join(work, "git"), ["rev-list", "--objects", "--no-object-names", "--all"]);
  const sizes = git(join(work, "git"), ["cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)"], every.toString("latin1")).toString("utf8").split("\n").map(line => line.split(" "));
  const files = sizes.filter(([, type, size]) => type === "blob" && Number(size) > 0 && Number(size) <= LARGEST).map(([id]) => id!);
  const all = git(join(work, "git"), ["cat-file", "--batch=%(objectname) %(objectsize)"], files.join("\n"));
  for (let at = 0; at < all.length;) {
    const end = all.indexOf(10, at), [id, size] = all.subarray(at, end).toString("latin1").split(" ") as [string, string];
    writeFileSync(join(work, "files", id), all.subarray(end + 1, end + 1 + Number(size)));
    at = end + 2 + Number(size);
  }
}

type Place = { file: string; commit: string | null; nth: number };

/** Where each file stood first: the oldest commit that has it, and its name there. Whoever copies or moves it later does not make a new key, and the place that we name does not change any more. */
function firstPlaces(repository: string): Map<string, Place> {
  const places = new Map<string, Place>(), parts = git(repository, ["log", "--all", "--date-order", "--reverse", "-m", "--raw", "--no-abbrev", "--no-renames", "-z", "--format=%H"]).toString("utf8").split("\0");
  let commit = "";
  for (let n = 0; n < parts.length; n++) {
    const part = parts[n]!.trim(), id = part.match(/^:\d{6} \d{6} [0-9a-f]{40} ([0-9a-f]{40}) [A-Z]$/)?.[1];
    if (/^[0-9a-f]{40}$/.test(part)) commit = part;
    if (!id) continue;
    const file = parts[++n]!; // its name is the next part
    if (!places.has(id)) places.set(id, { file, commit, nth: places.size });
  }
  return places;
}

/** Every key that was ever in this repository: its kind, its file, and the commit that brought it in. The same kind in the same file is one key, however often the file was changed since. */
export async function keysInHistory(address: string, work: string): Promise<CodeKey[]> {
  unpack(address, work);
  const places = firstPlaces(join(work, "git")), found = new Map<string, CodeKey>();
  const seen = keysIn(JSON.parse(await keysInFiles(join(work, "files"))) as KeyReport).map(({ kind, at }) => {
    const [, id = "", line = "0"] = at.match(/([0-9a-f]{40}):(\d+)$/) ?? [];
    return { kind, line, ...places.get(id) ?? { file: "", commit: null, nth: Infinity } };
  });
  for (const { kind, line, file, commit } of seen.sort((a, b) => a.nth === b.nth ? 0 : a.nth - b.nth)) { // the oldest first
    const name = cut(file, 180);
    if (found.has(`${kind} ${name}`) || found.size === MOST) continue;
    found.set(`${kind} ${name}`, { kind, at: `${name}:${line}`, commit });
  }
  return [...found.values()];
}

/** A repository made on the spot: one key that stands there now, one that was taken out again a commit later, and one on a branch that nobody remembers. */
export function writeTestRepository(folder: string): { now: string; old: string; forgotten: string } {
  mkdirSync(join(folder, "tests"), { recursive: true });
  const { cloud, hub } = falseKeys();
  const commit = (file: string, text: string): string => {
    writeFileSync(join(folder, file), text);
    git(folder, ["add", "--all"]);
    git(folder, ["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgSign=false", "commit", "--quiet", "--message", "test"]);
    return git(folder, ["rev-parse", "HEAD"]).toString("latin1").trim();
  };
  git(folder, ["init", "--quiet", "--initial-branch", "main"]);
  const now = commit("tests/now.env", `HUB=${falseKeys().hub}\n`);
  const old = commit("settings.env", `HUB=${hub}\n`);
  commit("settings.env", "HUB=\n");
  git(folder, ["switch", "--quiet", "--create", "forgotten"]);
  const forgotten = commit("cloud.env", `AWS_ACCESS_KEY_ID=${cloud}\n`);
  git(folder, ["switch", "--quiet", "main"]);
  return { now, old, forgotten };
}

async function repositories(): Promise<string[]> {
  const names: string[] = [];
  for (let page = 1; ; page++) {
    const some = await (await github(`/orgs/${ORGANISATION}/repos?type=public&sort=full_name&per_page=100&page=${page}`)).json() as { name: string; private: boolean }[];
    names.push(...some.filter(one => !one.private).map(one => one.name));
    if (some.length < 100) return names;
  }
}

if (import.meta.main) {
  const started = Date.now(), all = await repositories(), work = mkdtempSync(join(tmpdir(), "code-"));
  console.log(`Looking for keys in ${all.length} repositories, with all branches and their whole history:\n${all.join("\n")}`);
  const answer: CodeAnswer = { looked: new Date().toISOString(), repositories: [] };
  let works = false;
  try {
    const made = writeTestRepository(join(work, "test")), found = await keysInHistory(join(work, "test"), join(work, "test-look"));
    works = Object.values(made).every(commit => found.some(key => key.commit === commit));
  } catch { /* then no repository counts as looked at */ }
  for (const name of all) {
    let keys: CodeKey[] | undefined;
    if (works) try { keys = await keysInHistory(`https://github.com/${ORGANISATION}/${name}.git`, join(work, name)); } catch { /* not looked at */ }
    answer.repositories.push({ name, looked: keys !== undefined, keys: keys ?? [] });
  }
  const lock = (await handedOver("key", started + 40 * 60_000)).toString("utf8").trim();
  mkdirSync("work/answer", { recursive: true });
  writeFileSync("work/answer/answer", seal(JSON.stringify(answer), lock, `${process.env["GITHUB_RUN_ID"]} code`));
  await evenOut(started, 3);
  console.log("Done. The answer is locked for the next job. What came out stands behind our sign-in.");
}
