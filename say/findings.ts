// One flaw is one finding, however many images have it. A finding is an issue in security-scanning-results, and its last lines hold it once more for programs.
// Each look writes it anew from what it sees. From the issue itself we take over only what this look can't know: the other images, and the exceptions.
import type { Answer, CodeAnswer } from "../shared/answer.ts";
import { HANDBOOK } from "../shared/handbook.ts";
import { type Seen, keyName } from "./judge.ts";
import { type Mends, WHY, titleOfTheirs, wordsOfTheirs } from "./others.ts";

/** One image that has it. Each maker mends a flaw on a day of their own, so the fix and its days stand here, with the image. */
export type Place = { version: string | null; in: "base" | "app" | null; serious: boolean; attacked: boolean; fix: string | null; since: string | null; lastDay: string | null; holds: boolean; exception: string | null; looked: string; note?: string; mends?: Mends };
export type Finding = {
  key: string; kind: Seen["kind"]; what: string | null; at: string | null; id: string | null; package: string | null; serious: boolean; attacked: boolean;
  /** Those of the image whose last day comes first. */
  fix: string | null; since: string | null; lastDay: string | null; first: string;
  /** Each fix that we have seen, and the first day on which we knew it. */
  fixes: Record<string, string>;
  /** Full digests of the images that may not go live because of it. An image that only has the flaw is not named here. */
  holds: string[];
  /** Every image that has it: name@<first 12 letters of the digest>. For the finding of what nobody could look at: code/<repository>. */
  images: Record<string, Place>;
  /** App, then the number of its exception for this finding, and for no other. */
  exceptions: Record<string, string>;
  /** Who can mend it, when that is not the team of an app. */
  team?: "platform";
};
export type Issue = { number: number; open: boolean; title: string; body: string; labels: string[] };
export type Looked = { name: string; image: string; looked: string; seen: Seen[] };

export const placeOf = (name: string, image: string): string => `${name}@${image.slice(7, 19)}`;
const START = "<!-- for programs -->\n```json\n", END = "\n```\n";

const isMap = (value: unknown): boolean => typeof value === "object" && value !== null;

/** What stands in the last lines of an issue. Nothing when somebody has changed them so that they can't be read: then it is written anew. */
export function readFinding(body: string): Finding | undefined {
  const at = body.lastIndexOf(START);
  if (at < 0) return undefined;
  try {
    const finding = JSON.parse(body.slice(at + START.length, body.indexOf(END, at))) as Finding;
    // What was written before 25 December 2026, 05:00, has no `fixes`: there the days of several makers were mixed, so they are taken from the scanner again.
    return typeof finding.key === "string" && isMap(finding.images) && isMap(finding.exceptions) ? { ...finding, fixes: isMap(finding.fixes) ? finding.fixes : {} } : undefined;
  } catch {
    return undefined;
  }
}

const fresh = (one: Seen, today: string): Finding => ({
  key: one.key, kind: one.kind, what: one.what ?? null, at: one.at ?? null, id: one.flaw?.id ?? null, package: one.flaw?.package ?? null, serious: false, attacked: false,
  fix: null, since: null, lastDay: null, first: today, fixes: {}, holds: [], images: {}, exceptions: {}, ...(one.kind === "others" ? { team: "platform" } : {}),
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
      const { flaw, since, lastDay, holds, mends } = one, fix = flaw?.fix ?? null;
      Object.assign(next, { what: one.what ?? null, at: one.at ?? null });
      if (fix && since) next.fixes[fix] = since;
      next.images[place] = { version: flaw?.version ?? null, in: flaw?.in ?? null, serious: flaw?.serious ?? false, attacked: flaw?.attacked ?? (mends?.attacked.length ?? 0) > 0, fix, since, lastDay, holds, exception: holds ? null : one.exception, looked: look.looked, ...(mends ? { mends } : {}) };
      next.holds = [...new Set([...next.holds.filter(digest => digest !== look.image), ...(one.holds ? [look.image] : [])])].sort();
    } else if (old?.images[place]) {
      delete next.images[place];
      next.holds = next.holds.filter(digest => digest !== look.image);
    }
    if (runs) for (const [known, { looked }] of Object.entries(next.images)) if (!runs.places.has(known) && looked < runs.at) {
      delete next.images[known];
      next.holds = next.holds.filter(digest => digest.slice(7, 19) !== known.split("@")[1]);
    }
    sum(next);
    if (JSON.stringify(next) !== JSON.stringify(old)) changed.set(key, next);
  }
  return changed;
}

/** What the first lines say, out of what stands with each image: the fix whose last day comes first. When nothing has it any more, it stays as it was. */
function sum(finding: Finding): void {
  const all = Object.values(finding.images);
  if (finding.kind === "others" && all.length > 0) Object.assign(finding, { serious: true, attacked: all.some(one => one.attacked) });
  if (finding.kind !== "flaw" || all.length === 0) return;
  const first = all.filter(one => one.fix).sort((a, b) => (a.lastDay ?? "9999") < (b.lastDay ?? "9999") ? -1 : 1)[0];
  Object.assign(finding, { fix: first?.fix ?? null, since: first?.since ?? null, lastDay: first?.lastDay ?? null, serious: all.some(one => one.serious), attacked: all.some(one => one.attacked) });
}

/** The one finding that says where nobody could look for keys. It closes when a later round has looked everywhere. */
export const BLIND = "blind code";
export const codeOf = (repository: string): string => `code/${repository}`;

/** Keys in the history of our repositories, and what nobody could look at. History forgets nothing, so only a person can say that such a key is of no use to anybody any more. */
export function mergeCode(before: Map<string, Finding>, { looked, repositories }: CodeAnswer, today: string): Map<string, Finding> {
  const changed = new Map<string, Finding>(), nothing = { holds: false, since: null, lastDay: null, exception: null };
  for (const { name, keys } of repositories) for (const one of keys) {
    const key = keyName(codeOf(name), one);
    if (!before.has(key)) changed.set(key, fresh({ ...nothing, key, kind: "key", what: one.kind, at: `${one.at}${one.commit ? ` in commit ${one.commit}` : ""}` }, today));
  }
  const images: Finding["images"] = {};
  for (const { name, part, looked: could, more } of repositories) {
    const notes = [!could && (part === "ours" ? "not looked at" : "pull requests from outside: not looked at"), more > 0 && `${more} more keys than Porthos can list${part === "ours" ? "" : ", in pull requests from outside"}`].filter(Boolean).join(", ");
    if (notes) images[codeOf(name)] = { version: null, in: null, serious: false, attacked: false, fix: null, since: null, lastDay: null, holds: false, exception: null, looked, note: [images[codeOf(name)]?.note, notes].filter(Boolean).join(", ") };
  }
  const old = before.get(BLIND);
  if (old || Object.keys(images).length > 0) changed.set(BLIND, { ...(old ?? fresh({ ...nothing, key: BLIND, kind: "blind" }, today)), images });
  return changed;
}

/** Which images that others made nobody could look at in this round. It closes when a later round has looked at all of them. */
export const BLIND_OTHERS = "blind others";
export function mergeUnseen(before: Map<string, Finding>, answers: Answer[], today: string): Map<string, Finding> {
  const images: Finding["images"] = {}, old = before.get(BLIND_OTHERS), nothing = { holds: false, since: null, lastDay: null, exception: null };
  for (const { name, image, why, looked } of answers) if (why) images[placeOf(name, image)] = { version: null, in: null, serious: false, attacked: false, fix: null, ...nothing, looked, note: WHY[why] ?? "The look broke off." };
  return old || Object.keys(images).length > 0 ? new Map([[BLIND_OTHERS, { ...(old ?? fresh({ ...nothing, key: BLIND_OTHERS, kind: "blind" }, today)), team: "platform", images }]]) : new Map();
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
    case "blind": return finding.key === BLIND_OTHERS ? "Porthos could not look at every image that others made" : "Porthos could not look for keys everywhere";
    case "others": return titleOfTheirs(finding);
  }
}

const MISSING: Record<string, string> = {
  name: "No repository of ours builds an image with this name.",
  "build-record": "It has no build record of our shared build, from the main branch of its own repository, in a version that counts.",
  "parts-list": "It has a build record, but no signed list of its parts.",
  copy: "Nothing says that it is our copy.",
};
/** The page for each kind, for people. */
const PAGE: Record<Exclude<Finding["kind"], "others">, string> = { flaw: "rules/sec-04", key: "no/a-key-got-out", base: "rules/sec-10", blocked: "rules/sec-01", proof: "rules/sec-01", moved: "rules/sec-01", blind: "no/not-looked" };
const long = (day: string): string => new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The first lines, for a person: what is wrong, since when, until when, and what to do. */
function words(finding: Finding): string[] {
  if (finding.key === BLIND_OTHERS) return ["That is not the same as \"nothing found\". The next daily round tries again. When an image stands here two days in a row, Platform looks at what its maker says about flaws."];
  const { fix, since, lastDay } = finding, several = new Set(Object.values(finding.images).map(one => one.fix).filter(Boolean)).size > 1;
  switch (finding.kind) {
    case "flaw": return [
      finding.attacked ? "**Attackers already use this flaw.** Nothing new goes live with it, from now on. Security decides about what runs: go on, pause or block." : "This is a serious flaw.",
      !fix ? "There is no fix yet, so there is no limit. Security looks at it every week." : several ? `Its makers mend it one by one. The table says which fix belongs to which image. The first one: \`${finding.package} ${fix}\`${since ? `, since ${long(since)}` : ""}.` : `A fix is there: \`${finding.package} ${fix}\`${since ? `, since ${long(since)}` : ""}.`,
      ...(!finding.attacked && lastDay ? [`${several ? "Its last day" : "Last day"}: **${long(lastDay)}**. After it nothing new goes live with it (SEC-04). What runs goes on.`] : []),
    ];
    case "key": return [...(finding.at?.includes("/node_modules/") ? ["It lies in a package that somebody else made, so it stops no release. Often it is only a key for their tests: then Security puts the label on, and that is all."] : []), `There is a key or a password in ${finding.key.startsWith("key code/") ? "the history of this repository" : "this image"}. Somebody may have copied it, so taking it out is not enough.`, `Today: get a new one, and end the old one. When you have seen that the old one is refused, put the label \`${CHANGED}\` on this issue.`];
    case "base": return [finding.what === "ended" ? "The maker of this base no longer mends it. Nothing new goes live on it (SEC-10)." : "Security or Platform took this base off the list. Nothing new goes live on it (SEC-10).", "Take the base that the card names as the next one."];
    case "blocked": return ["It stands in `security-guardrails/blocked.yaml`. The run record behind the line says why."];
    case "moved": return [`The name of this version in our registry leads to another image: \`${finding.what}\`. Somebody has pushed over it.`, "Nothing of ours starts an image by its name, so what runs is still the right one. Security finds out who did it."];
    case "proof": return [MISSING[finding.what ?? ""] ?? MISSING["name"]!, "Porthos did not open it. Security finds out who pushed it."];
    case "others": return wordsOfTheirs(finding);
    case "blind": return ["That is not the same as \"nothing found\". The next daily round tries again. When a repository stands here two days in a row, Security finds out why."];
  }
}

export function bodyOf(finding: Finding, handbook = HANDBOOK): string {
  const end = `${START}${JSON.stringify(finding)}${END}\nPorthos writes this text anew at every look. What somebody changes by hand is gone after the next one.\n`;
  if (finding.kind === "others") return `${words(finding).join("\n")}\n\n${end}`;
  const rows = Object.entries(finding.images).sort(([a], [b]) => a < b ? -1 : 1).map(([place, one]) => {
    const goes = one.exception ? `yes, with ${one.exception}` : one.holds ? "**no**" : "yes";
    const looked = one.looked.slice(0, 16).replace("T", " "), what = [one.version && `\`${one.version}\``, one.in && `in the ${one.in}`].filter(Boolean).join(", ") || " ";
    if (finding.kind === "blind") return `| \`${place}\` | ${one.note} | ${looked} |`;
    return finding.kind === "flaw" ? `| \`${place}\` | ${what} | ${one.fix ? `\`${one.fix}\`` : "none yet"} | ${one.lastDay ? long(one.lastDay) : " "} | ${goes} | ${looked} |` : `| \`${place}\` | ${what} | ${goes} | ${looked} |`;
  });
  const where = finding.at ? [`Where: \`${finding.at}\` (${finding.what})`, ""] : [];
  const head = { blind: [finding.key === BLIND_OTHERS ? "Image" : "Repository", "What", "When"], flaw: ["Image", "What", "Fix", "Last day", "May go live", "Looked at"] }[finding.kind as string] ?? ["Image", "What", "May go live", "Looked at"];
  const table = rows.length > 0 ? [`| ${head.join(" | ")} |`, `|${"---|".repeat(head.length)}`, ...rows] : [finding.key.startsWith("key code/") ? "No image is known to have it." : finding.kind === "blind" ? "Everything has been looked at again." : "Nothing that runs has it any more."];
  return `${[...words(finding), `What to do: ${handbook}/${PAGE[finding.kind]}/`, "", ...where, ...table, ""].join("\n")}\n${end}`;
}

export const labelsOf = (finding: Finding, there: string[] = []): string[] =>
  ["finding", ...(finding.holds.length > 0 ? ["holds"] : []), ...(finding.attacked ? ["attacked"] : []), ...(finding.team ? [finding.team] : []), ...(finding.kind === "key" && there.includes(CHANGED) ? [CHANGED] : [])].sort();
