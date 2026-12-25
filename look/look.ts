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
import { bring, layersOf, movedTo } from "./image.ts";
import { fetchLists, flawsOf, keysOf } from "./open.ts";
import { checkProofs } from "./proofs.ts";
import { type FlawReport, type KeyReport, flawsIn, keysIn, listIs, packagesIn } from "./short.ts";
import { MUST_FIND, writeImage } from "./test-image.ts";

const CISA = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

/** The list of flaws in use, straight from CISA. The scanner brings a copy from last night, so a missing answer only makes ours a day older. */
async function flawsInUse(): Promise<Set<string>> {
  try {
    const answer = await fetch(CISA, { signal: AbortSignal.timeout(60_000) });
    const { vulnerabilities } = await answer.json() as { vulnerabilities: { cveID: string }[] };
    return new Set(vulnerabilities.map(one => one.cveID));
  } catch {
    return new Set();
  }
}

/** Do both scanners see what they have to see? */
async function scannersWork(folder: string, lists: string): Promise<boolean> {
  writeImage(folder);
  const flaws = flawsIn(JSON.parse(await flawsOf(folder, lists)) as FlawReport, new Set(), new Set()).flaws.map(flaw => flaw.id), keys = keysIn(JSON.parse(await keysOf(folder)) as KeyReport);
  return MUST_FIND.flaws.every(id => flaws.includes(id)) && keys.length >= MUST_FIND.keys;
}

export async function look({ name, image, version }: Asked): Promise<Answer> {
  const work = mkdtempSync(join(tmpdir(), "look-")), lists = join(work, "lists"), who = { name, image };
  mkdirSync(lists);
  chmodSync(lists, 0o777); // the scanner writes here, and in its container it is nobody
  const today = readLists("guardrails", "images");
  const [proof, fetched, inUse] = await Promise.all([checkProofs(name, image, today), fetchLists(lists).then(() => true, () => false), flawsInUse()]);
  if (proof.why) return nothing(who, "no-proof", proof.why);
  if (!fetched) return nothing(who, "not-looked", "list-missing");
  if (!await scannersWork(join(work, "test"), lists)) return nothing(who, "not-looked", "test-missed");
  const folder = join(work, "image");
  let brought, moved: string | null = null;
  if (version) try { moved = await movedTo(`${ORGANISATION}/${name}`, version, image); } catch { /* nobody starts an image by its name, so a name that is gone does no harm */ }
  try { brought = await bring(`${ORGANISATION}/${name}`, image, folder); } catch { return nothing(who, "not-looked", "cannot-fetch"); }
  try {
    const [flawText, keyText] = await Promise.all([flawsOf(folder, lists), keysOf(folder)]);
    const flawReport = JSON.parse(flawText) as FlawReport, keyReport = JSON.parse(keyText) as KeyReport, old = listIs(flawReport, new Date());
    if (old) return nothing(who, "not-looked", old);
    if (packagesIn(keyReport) === 0) return nothing(who, "not-looked", "cannot-read");
    const below = proof.base ? new Set(name.startsWith("images/") ? brought.layers : await layersOf(`${ORGANISATION}/images/${proof.base.name}`, proof.base.digest)) : new Set<string>();
    return { ...who, state: "looked", why: null, looked: new Date().toISOString(), build: proof.build, base: proof.base, moved, ...flawsIn(flawReport, below, inUse), keys: keysIn(keyReport) };
  } catch {
    return nothing(who, "not-looked", "cannot-read");
  }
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
