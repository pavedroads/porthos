// The other half of the daily round: was there ever a key in one of our repositories, also in an old commit or on a forgotten branch?
// node look/code.ts   Writes the locked answer into work/answer/answer, like the jobs that look at an image. It has no right to write and no way to sign.
// What we wrote ourselves is looked at first: all branches, all tags, and pull requests from our own branches. Pull requests from outside come afterwards, with limits of their own, so nothing in them can spoil the first look.
// Which repositories we have is public, so their names are printed. What came out is not.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CodeAnswer, CodeKey, Part } from "../shared/answer.ts";
import { ORGANISATION } from "../shared/names.ts";
import { evenOut, github, handedOver } from "../shared/run.ts";
import { seal } from "../shared/seal.ts";
import { keysInFiles } from "./open.ts";
import { type KeyReport, cut, keysIn, printOf } from "./short.ts";
import { falseKeys } from "./test-image.ts";

const MB = 1024 * 1024, LARGEST = 2 * MB, PORTION = 128 * MB; // a key stands in a text, and larger files are pictures
/** How much one look takes in: files together, keys told, and minutes for each step of git. `all`: keys told from all repositories together, because the answer has one fixed length. */
const LIMITS = { ours: { files: 6_000 * MB, keys: 30, all: 150, minutes: 10 }, outside: { files: 256 * MB, keys: 5, all: 50, minutes: 2 } };
/** Our own branches, tags and pull requests, by the names that they get in `fetch`. */
const OURS = ["--glob=refs/heads", "--glob=refs/tags", "--glob=refs/ours"], REFS = { ours: OURS, outside: ["--glob=refs/outside", "--not", ...OURS] };

function git(folder: string, args: string[], input = "", minutes = LIMITS.ours.minutes): Buffer {
  const { status, stdout } = spawnSync("git", ["-C", folder, "-c", "core.quotePath=false", ...args], { input, maxBuffer: 1024 * MB, timeout: minutes * 60_000, killSignal: "SIGKILL", stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env["PATH"], HOME: folder, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" } });
  if (status !== 0) throw new Error("git ended with a mistake"); // and it says no more, because strangers read our lines
  return stdout;
}

/** Fetches a repository into `<work>/git`. `own`: the numbers of the pull requests that came from its own branches. The others are only fetched for the second look. Says whether there is anything to look at. */
function fetchAll(address: string, work: string, part: Part, own: number[]): boolean {
  const { minutes } = LIMITS[part], here = join(work, "git");
  mkdirSync(work, { recursive: true });
  git(work, ["clone", "--quiet", "--bare", address, "git"]);
  const there = git(here, ["ls-remote", "origin", "refs/pull/*/head"]).toString("latin1").split("\n").map(line => Number(line.match(/refs\/pull\/(\d+)\/head$/)?.[1])).filter(Boolean);
  const bring = (numbers: number[], to: Part): void => {
    if (numbers.length > 0) git(here, ["fetch", "--quiet", "--no-tags", "--stdin", "origin"], numbers.map(number => `+refs/pull/${number}/head:refs/${to}/${number}\n`).join(""), minutes);
  };
  const outside = there.filter(number => !own.includes(number));
  bring(there.filter(number => own.includes(number)), "ours");
  if (part === "outside") bring(outside, "outside");
  return part === "ours" || outside.length > 0;
}

/** Every file that ever stood there: each one once, named by its number. So a key in a folder called `tests` is a key too. */
function unpack(work: string, part: Part): void {
  const { minutes, files: most } = LIMITS[part], here = join(work, "git"), files = join(work, "files");
  mkdirSync(files, { recursive: true });
  const every = git(here, ["rev-list", "--objects", "--no-object-names", ...REFS[part]], "", minutes);
  const sizes = git(here, ["cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)"], every.toString("latin1"), minutes).toString("utf8").split("\n").map(line => line.split(" "));
  const small = sizes.filter(([, type, size]) => type === "blob" && Number(size) > 0 && Number(size) <= LARGEST).map(([id, , size]) => ({ id: id!, size: Number(size) }));
  if (small.reduce((sum, one) => sum + one.size, 0) > most) throw new Error("there is more in it than one look takes");
  // In portions, because all of it together may be larger than what git may hand over at once.
  for (let next = 0; next < small.length;) {
    const some: string[] = [];
    for (let size = 0; next < small.length && size < PORTION; next++) { some.push(small[next]!.id); size += small[next]!.size; }
    const all = git(here, ["cat-file", "--batch=%(objectname) %(objectsize)"], some.join("\n"), minutes);
    for (let at = 0; at < all.length;) {
      const end = all.indexOf(10, at), [id, size] = all.subarray(at, end).toString("latin1").split(" ") as [string, string];
      writeFileSync(join(files, id), all.subarray(end + 1, end + 1 + Number(size)));
      at = end + 2 + Number(size);
    }
  }
}

type Place = { file: string; commit: string | null; nth: number };

/** Where each file stood first: the oldest commit that has it, and its name there. Whoever copies or moves it later does not make a new key, and the place that we name does not change any more. */
function firstPlaces(repository: string, part: Part): Map<string, Place> {
  const places = new Map<string, Place>(), parts = git(repository, ["log", ...REFS[part], "--date-order", "--reverse", "-m", "--raw", "--no-abbrev", "--no-renames", "-z", "--format=%H"], "", LIMITS[part].minutes).toString("utf8").split("\0");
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

/** Every key that was ever in this repository: its kind, its file, and the commit that brought it in. The same key is told once, however often its file was changed, moved or copied. The newest come first, because the old ones were told before. */
export async function keysInHistory(address: string, work: string, part: Part = "ours", own: number[] = []): Promise<{ keys: CodeKey[]; more: number }> {
  if (!fetchAll(address, work, part, own)) return { keys: [], more: 0 };
  unpack(work, part);
  const places = firstPlaces(join(work, "git"), part), files = join(work, "files"), found = new Map<string, CodeKey & { nth: number }>();
  const seen = keysIn(JSON.parse(await keysInFiles(files)) as KeyReport, Infinity).map(({ kind, at, offset }) => {
    const [, id = "", line = "0"] = at.match(/([0-9a-f]{40}):(\d+)$/) ?? [], { file, commit, nth } = places.get(id) ?? { file: "", commit: null, nth: Infinity };
    return { kind, at: `${cut(file, 180)}:${line}`, commit, nth, print: id ? printOf(kind, readFileSync(join(files, id)).subarray(offset)) : null };
  });
  for (const key of seen.sort((a, b) => a.nth === b.nth ? 0 : a.nth - b.nth)) { // the oldest first, so that the first place counts
    const name = `${key.kind} ${key.print ?? key.at.replace(/:\d+$/, "")}`;
    if (!found.has(name)) found.set(name, key);
  }
  const keys = [...found.values()].reverse().map(({ nth: _, ...key }) => key), { keys: most } = LIMITS[part];
  return { keys: keys.slice(0, most), more: Math.max(0, keys.length - most) };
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

async function pages<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const some = await (await github(`${path}&per_page=100&page=${page}`)).json() as T[];
    all.push(...some);
    if (some.length < 100) return all;
  }
}

const repositories = async (): Promise<string[]> => (await pages<{ name: string; private: boolean }>(`/orgs/${ORGANISATION}/repos?type=public&sort=full_name`)).filter(one => !one.private).map(one => one.name);

/** The pull requests that came from a branch of the repository itself. Only somebody of ours can have made that branch. The number of the repository says so, because its name may change while we look. */
export const ownPulls = async (name: string): Promise<number[]> =>
  (await pages<{ number: number; head: { repo: { id: number } | null }; base: { repo: { id: number } } }>(`/repos/${ORGANISATION}/${name}/pulls?state=all`)).filter(one => one.head.repo?.id === one.base.repo.id).map(one => one.number);

if (import.meta.main) {
  const started = Date.now(), all = await repositories(), work = mkdtempSync(join(tmpdir(), "code-"));
  console.log(`Looking for keys in ${all.length} repositories, with all branches and their whole history:\n${all.join("\n")}`);
  const answer: CodeAnswer = { looked: new Date().toISOString(), repositories: [] };
  let works = false;
  try {
    const made = writeTestRepository(join(work, "test")), { keys } = await keysInHistory(join(work, "test"), join(work, "test-look"));
    works = Object.values(made).every(commit => keys.some(key => key.commit === commit));
  } catch { /* then no repository counts as looked at */ }
  const late = started + 25 * 60_000; // `say` waits for this answer, so the second look ends in time, also when somebody made it slow
  for (const part of ["ours", "outside"] as const) for (const name of all) {
    let { all: room } = LIMITS[part], found: { keys: CodeKey[]; more: number } | undefined;
    for (const one of answer.repositories) if (one.part === part) room -= one.keys.length;
    if (works && (part === "ours" || Date.now() < late)) try { found = await keysInHistory(`https://github.com/${ORGANISATION}/${name}.git`, join(work, part, name), part, await ownPulls(name)); } catch { /* not looked at */ }
    const keys = found?.keys.slice(0, Math.max(0, room)) ?? [];
    answer.repositories.push({ name, part, looked: found !== undefined, keys, more: found ? found.more + found.keys.length - keys.length : 0 });
    rmSync(join(work, part, name), { recursive: true, force: true });
  }
  const lock = (await handedOver("key", started + 40 * 60_000)).toString("utf8").trim();
  mkdirSync("work/answer", { recursive: true });
  writeFileSync("work/answer/answer", seal(JSON.stringify(answer), lock, `${process.env["GITHUB_RUN_ID"]} code`));
  await evenOut(started, 3);
  console.log("Done. The answer is locked for the next job. What came out stands behind our sign-in.");
}
