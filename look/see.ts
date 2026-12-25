// What both ways to look share: the job of our own run, and somebody who only wants to know about one image (alone.ts).
import type { Flaw, Key, Why } from "../shared/answer.ts";
import { type Brought, bring } from "./image.ts";
import { flawsOf, keysBehind, keysOf, lettersAt } from "./open.ts";
import { type FlawReport, type KeyReport, MOST_KEYS, flawsIn, keysIn, listIs, packagesIn, printOf } from "./short.ts";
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
  const layer = writeImage(folder), flaws = flawsIn(JSON.parse(await flawsOf(folder, lists)) as FlawReport, new Set(), new Set()).flaws.map(flaw => flaw.id);
  const keys = await keysAt(folder, { layers: [`sha256:${layer}`], files: [layer] }, JSON.parse(await keysOf(folder)) as KeyReport);
  return MUST_FIND.flaws.every(id => flaws.includes(id)) && MUST_FIND.keys.every(file => keys.some(key => key.at.startsWith(`${file}:`)));
}

/** All keys in an image: those that the scanner sees by itself, and those behind the places that it never opens. */
export async function keysAt(folder: string, { layers, files }: Pick<Brought, "layers" | "files">, report: KeyReport): Promise<Key[]> {
  const seen = keysIn(report), behind = keysIn(JSON.parse(await keysBehind(folder, files)) as KeyReport);
  const places = seen.map(key => ({ layer: files[layers.indexOf(key.layer ?? "")] ?? "", path: key.path.replace(/^\//, ""), offset: key.offset }));
  const letters = await lettersAt(folder, places.slice(0, MOST_PRINTS)).catch(() => []); // without them a key gets the name of its file
  return [
    ...seen.map(({ kind, at }, n) => ({ kind, at, print: printOf(kind, letters[n]) })),
    ...behind.map(({ kind, at }) => ({ kind, at: `/${at.replaceAll("node-modules/", "node_modules/").replaceAll("dot-git/", ".git/").replace(/\.txt(:\d+)$/, "$1")}`, print: null })),
  ].slice(0, MOST_KEYS);
}
const MOST_PRINTS = 20; // each one unpacks a layer

export type Seen = { flaws: Flaw[]; more: number; keys: Key[] };

/** Fetches one image and opens it. Gives back what is in it, or why nobody could look: that is never the same as "nothing found". */
export async function see(from: { repository: string; digest: string; registry?: string }, folder: string, lists: string, inUse: Set<string>, below: (own: string[]) => Promise<string[]>): Promise<Seen | NonNullable<Why>> {
  let brought;
  try { brought = await bring(from.repository, from.digest, folder, from.registry); } catch { return "cannot-fetch"; }
  try {
    const [flaws, report] = (await Promise.all([flawsOf(folder, lists), keysOf(folder)])).map(text => JSON.parse(text)) as [FlawReport, KeyReport], old = listIs(flaws, new Date());
    if (old) return old;
    if (packagesIn(report) === 0) return "cannot-read";
    return { ...flawsIn(flaws, new Set(await below(brought.layers)), inUse), keys: await keysAt(folder, brought, report) };
  } catch {
    return "cannot-read";
  }
}
