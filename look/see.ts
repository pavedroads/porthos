// What both ways to look share: the job of our own run, and somebody who only wants to know about one image (alone.ts).
import type { Flaw, Key, Why } from "../shared/answer.ts";
import { bring } from "./image.ts";
import { flawsOf, keysOf } from "./open.ts";
import { type FlawReport, type KeyReport, flawsIn, keysIn, listIs, packagesIn } from "./short.ts";
import { MUST_FIND, writeImage } from "./test-image.ts";

const CISA = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

/** The list of flaws in use, straight from CISA. The scanner brings a copy from last night, so a missing answer only makes ours a day older. */
export async function flawsInUse(): Promise<Set<string>> {
  try {
    const answer = await fetch(CISA, { signal: AbortSignal.timeout(60_000) });
    const { vulnerabilities } = await answer.json() as { vulnerabilities: { cveID: string }[] };
    return new Set(vulnerabilities.map(one => one.cveID));
  } catch {
    return new Set();
  }
}

/** Do both scanners see what they have to see? */
export async function scannersWork(folder: string, lists: string): Promise<boolean> {
  writeImage(folder);
  const flaws = flawsIn(JSON.parse(await flawsOf(folder, lists)) as FlawReport, new Set(), new Set()).flaws.map(flaw => flaw.id), keys = keysIn(JSON.parse(await keysOf(folder)) as KeyReport);
  return MUST_FIND.flaws.every(id => flaws.includes(id)) && keys.length >= MUST_FIND.keys;
}

export type Seen = { flaws: Flaw[]; more: number; keys: Key[] };

/** Fetches one image and opens it. Gives back what is in it, or why nobody could look: that is never the same as "nothing found". */
export async function see(from: { repository: string; digest: string; registry?: string }, folder: string, lists: string, inUse: Set<string>, below: (own: string[]) => Promise<string[]>): Promise<Seen | NonNullable<Why>> {
  let brought;
  try { brought = await bring(from.repository, from.digest, folder, from.registry); } catch { return "cannot-fetch"; }
  try {
    const [flaws, keys] = (await Promise.all([flawsOf(folder, lists), keysOf(folder)])).map(text => JSON.parse(text)) as [FlawReport, KeyReport], old = listIs(flaws, new Date());
    if (old) return old;
    if (packagesIn(keys) === 0) return "cannot-read";
    return { ...flawsIn(flaws, new Set(await below(brought.layers)), inUse), keys: keysIn(keys) };
  } catch {
    return "cannot-read";
  }
}
