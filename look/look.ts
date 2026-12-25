// The first job, for one image: is it ours, what is in it? It has no right to write and no way to sign.
// node look/look.ts <number>   Writes the locked answer into work/answer/answer.
// Strangers read every line that is printed here. So it always prints the same ones, whatever comes out.
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Answer, nothing } from "../shared/answer.ts";
import { type Asked, asked } from "../shared/asked.ts";
import { readLists } from "../shared/lists.ts";
import { ORGANISATION } from "../shared/names.ts";
import { evenOut, handedOver } from "../shared/run.ts";
import { seal } from "../shared/seal.ts";
import { layersOf, movedTo } from "./image.ts";
import { fetchLists } from "./open.ts";
import { REAL, checkProofs } from "./proofs.ts";
import { flawsInUse, scannersWork, see } from "./see.ts";

export async function look({ name, image, version, repository }: Asked): Promise<Answer> {
  const work = mkdtempSync(join(tmpdir(), "look-")), lists = join(work, "lists"), who = { name, image };
  mkdirSync(lists);
  chmodSync(lists, 0o777); // the scanner writes here, and in its container it is nobody
  const today = readLists("guardrails", "images");
  const [proof, fetched, inUse] = await Promise.all([checkProofs(name, image, today, REAL, repository), fetchLists(lists).then(() => true, () => false), flawsInUse()]);
  if (proof.why) return nothing(who, "no-proof", proof.why);
  if (!fetched) return nothing(who, "not-looked", "list-missing");
  if (!await scannersWork(join(work, "test"), lists)) return nothing(who, "not-looked", "test-missed");
  let moved: string | null = null;
  if (version) try { moved = await movedTo(`${ORGANISATION}/${name}`, version, image); } catch { /* nobody starts an image by its name, so a name that is gone does no harm */ }
  // The layers of our copy are the base, and whatever lies on top is the team's.
  const { base } = proof, below = async (own: string[]): Promise<string[]> => name.startsWith("images/") ? own : base ? layersOf(`${ORGANISATION}/images/${base.name}`, base.digest) : [];
  const seen = await see({ repository: `${ORGANISATION}/${name}`, digest: image }, join(work, "image"), lists, inUse, below);
  return typeof seen === "string" ? nothing(who, "not-looked", seen) : { ...who, state: "looked", why: null, looked: new Date().toISOString(), build: proof.build, base, moved, ...seen };
}

if (import.meta.main) {
  const started = Date.now(), number = Number(process.argv[2] ?? 0), what = asked(number), { name, image } = what;
  console.log("Fetching the lists. Checking where the image comes from. Opening it in a container without a network.");
  let answer: Answer;
  try { answer = await look(what); } catch { answer = nothing({ name, image }, "not-looked", "broken"); }
  const lock = (await handedOver("key", started + 40 * 60_000)).toString("utf8").trim();
  mkdirSync("work/answer", { recursive: true });
  writeFileSync("work/answer/answer", seal(JSON.stringify(answer), lock, `${process.env["GITHUB_RUN_ID"]} ${number}`));
  await evenOut(started, 3);
  console.log("Done. The answer is locked for the next job. What came out stands behind our sign-in.");
}
