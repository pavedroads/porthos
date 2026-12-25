// The first job, for one image of ours: is it ours, what is in it? Or for some that others made: which known flaws are in them? It has no right to write and no way to sign.
// node look/look.ts <number>, or <first>-<last>   Writes the locked answers into work/answer/answer, one behind the other.
// Strangers read every line that is printed here. So it always prints the same ones, whatever comes out.
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Answer, type Why, nothing } from "../shared/answer.ts";
import { type Asked, asked, numbersOf } from "../shared/asked.ts";
import { readLists } from "../shared/lists.ts";
import { ORGANISATION, isOthers } from "../shared/names.ts";
import { evenOut, handedOver } from "../shared/run.ts";
import { seal } from "../shared/seal.ts";
import { layersOf, movedTo } from "./image.ts";
import { fetchLists } from "./open.ts";
import { lookAtOthers } from "./others.ts";
import { REAL, checkProofs } from "./proofs.ts";
import { flawsInUse, scannersWork, see } from "./see.ts";

/** Fetches the newest lists, and tests that both scanners see what they have to see. */
async function prepare(work: string): Promise<{ lists: string; inUse: Set<string>; why: Why }> {
  const lists = join(work, "lists");
  mkdirSync(lists);
  chmodSync(lists, 0o777); // the scanner writes here, and in its container it is nobody
  const [fetched, inUse] = await Promise.all([fetchLists(lists).then(() => true, () => false), flawsInUse()]);
  return { lists, inUse, why: !fetched ? "list-missing" : await scannersWork(join(work, "test"), lists).catch(() => false) ? null : "test-missed" };
}

export async function look({ name, image, version, repository }: Asked): Promise<Answer> {
  const work = mkdtempSync(join(tmpdir(), "look-")), who = { name, image }, today = readLists("security-guardrails", "platform-images", "org");
  const [proof, { lists, inUse, why }] = await Promise.all([checkProofs(name, image, today, REAL, repository), prepare(work)]);
  if (proof.why) return nothing(who, "no-proof", proof.why);
  if (why) return nothing(who, "not-looked", why);
  let moved: string | null = null;
  const under = `${ORGANISATION}/${proof.under}`;
  if (version) try { moved = await movedTo(under, version, image); } catch { /* nobody starts an image by its name, so a name that is gone does no harm */ }
  // The layers of our copy are the base, and whatever lies on top is the team's.
  const { base } = proof, below = async (own: string[]): Promise<string[]> => name.startsWith("images/") ? own : base ? layersOf(`${ORGANISATION}/images/${base.name}`, base.digest) : [];
  const seen = await see({ repository: under, digest: image }, join(work, "image"), lists, inUse, below);
  return typeof seen === "string" ? nothing(who, "not-looked", seen) : { ...who, state: "looked", why: null, looked: new Date().toISOString(), under: proof.under, build: proof.build, base, moved, ...seen };
}

async function others(all: Asked[], end: number): Promise<Answer[]> {
  const work = mkdtempSync(join(tmpdir(), "look-")), { lists, inUse, why } = await prepare(work);
  return why ? all.map(({ name, image }) => nothing({ name, image }, "not-looked", why)) : lookAtOthers(all, work, lists, inUse, end);
}

if (import.meta.main) {
  const started = Date.now(), numbers = numbersOf(process.argv[2] ?? "0"), all = numbers.map(asked), theirs = all.every(one => isOthers(one.name));
  if (!theirs && all.length > 1) throw new Error("an image of ours has a job of its own");
  console.log(theirs ? `Others made these, and we run them. Each one is looked at for known flaws, in a container without a network:\n${all.map(one => `${one.name}@${one.image}`).join("\n")}` : "Fetching the lists. Checking where the image comes from. Opening it in a container without a network.");
  let answers: Answer[];
  try { answers = theirs ? await others(all, started + 30 * 60_000) : [await look(all[0]!)]; } catch { answers = all.map(({ name, image }) => nothing({ name, image }, "not-looked", "broken")); }
  const lock = (await handedOver("key", started + 40 * 60_000)).toString("utf8").trim();
  mkdirSync("work/answer", { recursive: true });
  writeFileSync("work/answer/answer", Buffer.concat(answers.map((answer, n) => seal(JSON.stringify(answer), lock, `${process.env["GITHUB_RUN_ID"]} ${numbers[n]}`))));
  await evenOut(started, 3);
  console.log("Done. The answer is locked for the next job. What came out, and whether something could not be opened, stands behind our sign-in.");
}
