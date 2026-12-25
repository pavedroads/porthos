// One flaw is one finding, however many images have it. A finding is an issue in porthos-results, and its last lines hold it once more for programs.
// Each look writes it anew from what it sees. From the issue itself we take over only what this look can't know: the other images, and the exceptions.
import type { CodeKey } from "../shared/answer.ts";
import { SITE } from "../shared/names.ts";
import type { Seen } from "./judge.ts";

export type Place = { version: string | null; in: "base" | "app" | null; holds: boolean; exception: string | null; looked: string };
export type Finding = {
  key: string; kind: Seen["kind"]; what: string | null; at: string | null; id: string | null; package: string | null; serious: boolean; attacked: boolean;
  fix: string | null; since: string | null; lastDay: string | null; first: string;
  /** Full digests of the images that may not go live because of it. An image that only has the flaw is not named here. */
  holds: string[];
  /** Every image that has it: name@<first 12 letters of the digest>. */
  images: Record<string, Place>;
  /** App, then the number of its exception for this finding, and for no other. */
  exceptions: Record<string, string>;
};
export type Issue = { number: number; open: boolean; title: string; body: string; labels: string[] };
export type Looked = { name: string; image: string; looked: string; seen: Seen[] };

export const placeOf = (name: string, image: string): string => `${name}@${image.slice(7, 19)}`;
const START = "<!-- for programs -->\n```json\n", END = "\n```\n";

/** What stands in the last lines of an issue. Nothing when somebody has changed them so that they can't be read: then it is written anew. */
export function readFinding(body: string): Finding | undefined {
  const at = body.lastIndexOf(START);
  if (at < 0) return undefined;
  try {
    const finding = JSON.parse(body.slice(at + START.length, body.indexOf(END, at))) as Finding;
    return typeof finding.key === "string" && typeof finding.images === "object" && finding.images !== null && typeof finding.exceptions === "object" && finding.exceptions !== null ? finding : undefined;
  } catch {
    return undefined;
  }
}

const fresh = (one: Seen, today: string): Finding => ({
  key: one.key, kind: one.kind, what: one.what ?? null, at: one.at ?? null, id: one.flaw?.id ?? null, package: one.flaw?.package ?? null, serious: false, attacked: false,
  fix: null, since: null, lastDay: null, first: today, holds: [], images: {}, exceptions: {},
});

/**
 * Puts one look into the findings that are there. Gives back only those that changed.
 * `runs`: the places of everything that ran at the moment `at`, when this round looked at all of it. An image that runs no more leaves every finding.
 * One that was looked at after that moment stays: Pave asked for it while the round was under way.
 */
export function merge(before: Map<string, Finding>, look: Looked, today: string, runs?: { places: Set<string>; at: string }): Map<string, Finding> {
  const place = placeOf(look.name, look.image), changed = new Map<string, Finding>(), seen = new Map(look.seen.map(one => [one.key, one]));
  for (const key of new Set([...before.keys(), ...seen.keys()])) {
    const old = before.get(key), one = seen.get(key), next: Finding = structuredClone(old ?? fresh(one!, today));
    if (one) {
      Object.assign(next, { what: one.what ?? null, at: one.at ?? null, fix: one.flaw?.fix ?? next.fix, since: one.since ?? next.since, lastDay: one.lastDay, serious: one.flaw?.serious ?? false, attacked: one.flaw?.attacked ?? false });
      next.images[place] = { version: one.flaw?.version ?? null, in: one.flaw?.in ?? null, holds: one.holds, exception: one.holds ? null : one.exception, looked: look.looked };
      next.holds = [...new Set([...next.holds.filter(digest => digest !== look.image), ...(one.holds ? [look.image] : [])])].sort();
    } else if (old?.images[place]) {
      delete next.images[place];
      next.holds = next.holds.filter(digest => digest !== look.image);
    }
    if (runs) for (const [known, { looked }] of Object.entries(next.images)) if (!runs.places.has(known) && looked < runs.at) {
      delete next.images[known];
      next.holds = next.holds.filter(digest => digest.slice(7, 19) !== known.split("@")[1]);
    }
    if (JSON.stringify(next) !== JSON.stringify(old)) changed.set(key, next);
  }
  return changed;
}

/** Keys in the history of one of our repositories. History forgets nothing, so only a person can say that such a key is of no use to anybody any more. */
export function mergeCode(before: Map<string, Finding>, repository: string, keys: CodeKey[], today: string): Map<string, Finding> {
  return new Map(keys.map(({ kind, at, commit }) => ({ key: `key code/${repository} ${kind} ${at.replace(/:\d+$/, "")}`, kind: "key" as const, holds: false, what: kind, at: `${at}${commit ? ` in commit ${commit}` : ""}`, since: null, lastDay: null, exception: null }))
    .filter(one => !before.has(one.key)).map(one => [one.key, fresh(one, today)]));
}

export const has = (finding: Finding): number => Object.keys(finding.images).length;
/** A key stays open until a person has seen that the old one is refused, and says so with this label. */
export const CHANGED = "key-is-changed";
export const isOver = (finding: Finding, labels: string[]): boolean => has(finding) === 0 && (finding.kind !== "key" || labels.includes(CHANGED));

export function titleOf(finding: Finding): string {
  const app = finding.key.split(" ")[1] ?? "";
  switch (finding.kind) {
    case "flaw": return `${finding.id} in ${finding.package}`;
    case "key": return `A key in ${app.startsWith("code/") ? `the repository ${app.slice(5)}` : app}: ${finding.what}`;
    case "moved": return `A version of ${app} leads to another image now`;
    case "base": return `The base ${app} ${finding.what === "ended" ? "has ended" : "is not on our list any more"}`;
    case "blocked": return finding.what === "base" ? `Security blocked a build of the base ${finding.key.split(" ").at(-1)}` : `Security blocked an image of ${app}`;
    case "proof": return `Nobody can prove where an image of ${app} comes from`;
  }
}

const MISSING: Record<string, string> = {
  name: "No repository of ours builds an image with this name.",
  "build-record": "It has no build record of our shared build, from the main branch of its own repository, in a version that counts.",
  "parts-list": "It has a build record, but no signed list of its parts.",
  copy: "Nothing says that it is our copy.",
};
/** The page for each kind, for people. */
const PAGE: Record<Finding["kind"], string> = { flaw: "rules/sec-04", key: "no/a-key-got-out", base: "rules/sec-10", blocked: "rules/sec-01", proof: "rules/sec-01", moved: "rules/sec-01" };
const long = (day: string): string => new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The first lines, for a person: what is wrong, since when, until when, and what to do. */
function words(finding: Finding): string[] {
  const { fix, since, lastDay } = finding;
  switch (finding.kind) {
    case "flaw": return [
      finding.attacked ? "**Attackers already use this flaw.** Nothing new goes live with it, from now on. Security decides about what runs: go on, pause or block." : "This is a serious flaw.",
      fix ? `A fix is there: \`${finding.package} ${fix}\`${since ? `, since ${long(since)}` : ""}.` : "There is no fix yet, so there is no limit. Security looks at it every week.",
      ...(!finding.attacked && lastDay ? [`Last day: **${long(lastDay)}**. After it nothing new goes live with it (SEC-04). What runs goes on.`] : []),
    ];
    case "key": return [`There is a key or a password in ${finding.key.startsWith("key code/") ? "the history of this repository" : "this image"}. Somebody may have copied it, so taking it out is not enough.`, `Today: get a new one, and end the old one. When you have seen that the old one is refused, put the label \`${CHANGED}\` on this issue.`];
    case "base": return [finding.what === "ended" ? "The maker of this base no longer mends it. Nothing new goes live on it (SEC-10)." : "Security or Platform took this base off the list. Nothing new goes live on it (SEC-10).", "Take the base that the card names as the next one."];
    case "blocked": return ["It stands in `guardrails/blocked.yaml`. The run record behind the line says why."];
    case "moved": return [`The name of this version in our registry leads to another image: \`${finding.what}\`. Somebody has pushed over it.`, "Nothing of ours starts an image by its name, so what runs is still the right one. Security finds out who did it."];
    case "proof": return [MISSING[finding.what ?? ""] ?? MISSING["name"]!, "Porthos did not open it. Security finds out who pushed it."];
  }
}

export function bodyOf(finding: Finding): string {
  const rows = Object.entries(finding.images).sort(([a], [b]) => a < b ? -1 : 1).map(([place, one]) => {
    const goes = one.exception ? `yes, with ${one.exception}` : one.holds ? "**no**" : "yes";
    return `| \`${place}\` | ${[one.version && `\`${one.version}\``, one.in && `in the ${one.in}`].filter(Boolean).join(", ") || " "} | ${goes} | ${one.looked.slice(0, 16).replace("T", " ")} |`;
  });
  const where = finding.at ? [`Where: \`${finding.at}\` (${finding.what})`, ""] : [];
  const table = rows.length > 0 ? ["| Image | What | May go live | Looked at |", "|---|---|---|---|", ...rows] : [finding.key.startsWith("key code/") ? "No image is known to have it." : "Nothing that runs has it any more."];
  return `${[...words(finding), `What to do: ${SITE}/${PAGE[finding.kind]}/`, "", ...where, ...table, ""].join("\n")}\n${START}${JSON.stringify(finding)}${END}\nPorthos writes this text anew at every look. What somebody changes by hand is gone after the next one.\n`;
}

export const labelsOf = (finding: Finding, there: string[] = []): string[] =>
  ["finding", ...(finding.holds.length > 0 ? ["holds"] : []), ...(finding.attacked ? ["attacked"] : []), ...(finding.kind === "key" && there.includes(CHANGED) ? [CHANGED] : [])].sort();
