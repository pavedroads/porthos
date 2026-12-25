// Makes the short answer out of the two long reports. Whatever a report says that does not fit our form is cut to it, because an image can carry any name.
import { createHash } from "node:crypto";
import type { Flaw, Key, Why } from "../shared/answer.ts";
import { nextOf } from "../shared/versions.ts";

export const MOST_FLAWS = 400, MOST_KEYS = 100, OLDEST_LIST = 48 * 3_600_000;

type Found = {
  vulnerability: {
    id: string; severity?: string; cvss?: { metrics?: { baseScore?: number } }[] | null; knownExploited?: unknown[] | null;
    fix?: { state?: string; versions?: string[] | null; available?: { version?: string; date?: string }[] | null };
  };
  relatedVulnerabilities?: { id: string; cvss?: { metrics?: { baseScore?: number } }[] | null }[] | null;
  artifact: { name: string; version: string; locations?: { layerID?: string }[] | null; upstreams?: { name?: string }[] | null };
};
export type FlawReport = { matches: Found[]; descriptor?: { db?: { status?: { built?: string } } } };
export type KeyReport = { Results?: { Target?: string; Packages?: unknown[]; Secrets?: { RuleID?: string; StartLine?: number; Offset?: number; Layer?: { DiffID?: string } }[] }[] };

export const cut = (text: string, most: number): string => text.replace(/[^A-Za-z0-9@._+/:~-]/g, "_").slice(0, most) || "unknown";
const day = (text: string | undefined): string | null => text && /^20\d\d-\d\d-\d\d/.test(text) ? text.slice(0, 10) : null;

/** Is the list of flaws there, and young enough? A list that does not say when it was made is no list. */
export function listIs(report: FlawReport, now: Date): Why {
  const built = Date.parse(report.descriptor?.db?.status?.built ?? "");
  return Number.isNaN(built) ? "list-missing" : now.getTime() - built > OLDEST_LIST ? "list-too-old" : null;
}

/**
 * Serious: whoever makes the package says so (High or Critical). When they say nothing, 7.0 or more on the public scale.
 * Attacked: it stands on the list of flaws in use that the American agency CISA keeps. `attacked` holds the numbers from there, the report brings its own copy.
 */
export function flawsIn(report: FlawReport, base: Set<string>, attacked: Set<string>): { flaws: Flaw[]; more: number } {
  const all = new Map<string, Flaw>();
  for (const { vulnerability: about, relatedVulnerabilities: related, artifact } of report.matches) {
    const numbers = [about.id, ...(related ?? []).map(one => one.id)], id = numbers.find(one => one.startsWith("CVE-")) ?? about.id;
    const name = cut(artifact.upstreams?.find(one => one.name)?.name ?? artifact.name, 120), key = `${id} ${name}`;
    const score = Math.max(0, ...[about, ...(related ?? [])].flatMap(one => (one.cvss ?? []).map(each => each.metrics?.baseScore ?? 0)));
    const word = (about.severity ?? "").toLowerCase();
    const has = artifact.version, versions = about.fix?.state === "fixed" ? about.fix.versions ?? [] : [];
    const flaw: Flaw = {
      id: /^[A-Z][A-Za-z0-9-]{4,39}$/.test(id) ? id : "UNKNOWN",
      package: name,
      version: cut(has, 80),
      in: (artifact.locations ?? []).some(at => at.layerID !== undefined && base.has(at.layerID)) ? "base" : "app",
      serious: ["critical", "high"].includes(word) || (["", "unknown"].includes(word) && score >= 7),
      attacked: (about.knownExploited ?? []).length > 0 || numbers.some(one => attacked.has(one)),
      fix: versions.length > 0 ? cut(nextOf(has, versions)!, 80) : null,
      since: versions.length > 0 ? (about.fix?.available ?? []).map(one => day(one.date)).filter(one => one !== null).sort()[0] ?? null : null,
    };
    const before = all.get(key);
    all.set(key, before ? { ...before, serious: before.serious || flaw.serious, attacked: before.attacked || flaw.attacked, fix: before.fix ?? flaw.fix, since: [before.since, flaw.since].filter(one => one !== null).sort()[0] ?? null } : flaw);
  }
  // What can stop a release comes first, so that cutting a very long list never hides it.
  const rank = (flaw: Flaw): string => [flaw.attacked ? 0 : 1, flaw.fix ? 0 : 1, flaw.since ?? "0", flaw.id, flaw.package].join(" ");
  const matter = [...all.values()].filter(flaw => flaw.serious || flaw.attacked).sort((a, b) => rank(a) < rank(b) ? -1 : 1);
  return { flaws: matter.slice(0, MOST_FLAWS), more: all.size - Math.min(matter.length, MOST_FLAWS) };
}

/** Kind and place of each key, and where exactly its letters begin. The key itself is never taken over. */
export type FoundKey = Pick<Key, "kind" | "at"> & { path: string; layer: string | undefined; offset: number };
export function keysIn(report: KeyReport, most = MOST_KEYS): FoundKey[] {
  const found = (report.Results ?? []).flatMap(one => (one.Secrets ?? []).map(key => ({
    kind: (key.RuleID ?? "key").toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 60) || "key", at: `${cut(one.Target ?? "", 280)}:${Number(key.StartLine) || 0}`,
    path: one.Target ?? "", layer: key.Layer?.DiffID, offset: Number(key.Offset) || 0,
  })));
  return [...new Map(found.map(key => [`${key.kind} ${key.at}`, key])).values()].slice(0, most);
}

/** The first 8 letters of a checksum of the key that begins here. Too few to find the key with them, and enough to tell two keys of ours apart. Nothing when we can't see the key. */
export function printOf(kind: string, letters: Buffer | undefined): string | null {
  const text = letters?.toString("latin1") ?? "", end = text.indexOf("-----END");
  // The first line of a private key is the same in many of them, so there the whole key counts, however its lines are written.
  const key = kind.includes("private-key") && end > 0 ? text.slice(0, end).replace(/\\[nr]|\s/g, "") : text.match(/^[^\s"'`,;<>(){}\\]+/)?.[0] ?? "";
  return key.length < 8 ? null : createHash("sha256").update(key).digest("hex").slice(0, 8);
}

/** How many packages can be read. None at all means that the scanners don't understand this image, and that is not the same as "clean". */
export const packagesIn = (report: KeyReport): number => (report.Results ?? []).reduce((sum, one) => sum + (one.Packages ?? []).length, 0);
/** The same for an image that others made, out of the list of parts that the scanner for flaws writes. A single file is no package. */
export type PartReport = { components?: { type?: string }[] };
export const partsIn = (report: PartReport): number => (report.components ?? []).filter(one => one.type !== "file").length;
