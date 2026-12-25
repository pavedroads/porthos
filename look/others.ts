// What others made and we run: Keycloak, Cilium, the operator of the databases. Known flaws only. Nobody of ours signed it, and no key of ours is in it.
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Answer, type Flaw, type Why, nothing } from "../shared/answer.ts";
import type { Asked } from "../shared/asked.ts";
import { placeOf } from "./alone.ts";
import { bring } from "./image.ts";
import { flawsOf, partsOf } from "./open.ts";
import { type FlawReport, type PartReport, flawsIn, listIs, partsIn } from "./short.ts";

/** Go names a commit without a version v0.0.0 and the day of the commit, and the scanner takes that for older than every version. A fix from before that day is in it already. */
export function isInAlready({ version, since }: Pick<Flaw, "version" | "since">): boolean {
  const day = version.match(/^v\d+\.\d+\.\d+-(?:[\w.]+\.)?(\d{8})\d{6}-[0-9a-f]{12}$/)?.[1];
  return day !== undefined && since !== null && since.replaceAll("-", "") < day;
}

/** Opens one image, and says why when it can't. */
export async function lookAtOne({ name, image }: Asked, folder: string, lists: string, inUse: Set<string>, tools = { bring, flawsOf, partsOf }): Promise<Answer> {
  const who = { name, image }, no = (why: Why): Answer => nothing(who, "not-looked", why);
  try {
    const { registry, repository, digest } = placeOf(`${name}@${image}`);
    await tools.bring(repository, digest, folder, registry);
  } catch { return no("cannot-fetch"); }
  try {
    const report = JSON.parse(await tools.flawsOf(folder, lists)) as FlawReport, old = listIs(report, new Date());
    if (old) return no(old);
    // Without one flaw we ask what the scanner could read at all. "Nothing known" and "nothing readable" look the same to it.
    if (report.matches.length === 0 && partsIn(JSON.parse(await tools.partsOf(folder, lists)) as PartReport) === 0) return no("cannot-read");
    const { flaws, more } = flawsIn(report, new Set(), inUse);
    return { ...nothing(who, "looked", null), flaws: flaws.filter(flaw => !isInAlready(flaw)), more };
  } catch { return no("cannot-read"); }
}

/** One after the other, with one list for all. A registry that did not answer is asked once more at the end. After `end` no new one is begun, and what is left counts as not looked at. */
export async function lookAtOthers(all: Asked[], work: string, lists: string, inUse: Set<string>, end: number, look: (one: Asked, folder: string, lists: string, inUse: Set<string>) => Promise<Answer> = lookAtOne): Promise<Answer[]> {
  const answers = new Map<Asked, Answer>();
  for (const again of [false, true]) for (const one of all) {
    if (again && (answers.get(one)!.why !== "cannot-fetch" || Date.now() > end)) continue;
    const folder = join(work, "image");
    mkdirSync(folder);
    answers.set(one, Date.now() > end ? nothing({ name: one.name, image: one.image }, "not-looked", "broken") : await look(one, folder, lists, inUse));
    rmSync(folder, { recursive: true });
  }
  return all.map(one => answers.get(one)!);
}
