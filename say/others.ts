// An image that others made has one entry, however many flaws are in it: one thing mends them all, and that is the next version of its maker.
// It holds no release up, it has no last day, and nothing is signed for it.
import type { Answer, Why } from "../shared/answer.ts";
import { isNewer } from "../shared/versions.ts";
import type { Finding } from "./findings.ts";
import type { Seen } from "./judge.ts";

/** One package inside: the version that is there, the one that it needs at least, and how many flaws are in it. At least, because the scanner knows the mend for the line that is there: in a newer line the same flaw may be mended later. */
type Package = { name: string; has: string; needs: string; flaws: number };
/** `flaws`: how many serious ones have a mend. `without`: how many have none yet. `attacked`: those that attackers use. `itself`: the first newer version of the program itself, when the scanner knows one. */
export type Mends = { flaws: number; without: number; attacked: string[]; itself: string | null; packages: Package[]; more: number; files: string[] };

const MOST = 25; // lines in one entry
const nameOf = (place: string): string => place.replace(/@[0-9a-f]{12}$/, "");
/** quay.io/keycloak/keycloak:26.8.4 without its version: one entry for all versions, so a newer one that needs a mend too stays in the same one. */
const withoutVersion = (name: string): string => name.replace(/:[^/]*$/, "");
const lastWord = (name: string): string => name.replace(/\/v\d+$/, "").split("/").at(-1)!;

/** Nothing when no flaw in it has a mend: then nobody can do anything, and there is no entry. */
export function theirs({ name, flaws }: Answer, files: string[] = []): Seen[] {
  const mended = flaws.filter(flaw => flaw.fix), ids = (list: typeof flaws): string[] => [...new Set(list.map(flaw => flaw.id))].sort(), all = ids(mended), packages = new Map<string, Package>();
  if (all.length === 0) return [];
  for (const { package: part, version, fix } of mended) {
    const one = packages.get(`${part} ${version}`) ?? { name: part, has: version, needs: fix!, flaws: 0 };
    one.flaws++;
    if (isNewer(fix!, one.needs)) one.needs = fix!;
    packages.set(`${part} ${version}`, one);
  }
  const rows = [...packages.values()].sort((a, b) => b.flaws - a.flaws || (a.name < b.name ? -1 : 1)), image = withoutVersion(name);
  return [{
    key: `others ${image}`, kind: "others", what: image, holds: false, since: null, lastDay: null, exception: null,
    mends: { flaws: all.length, without: ids(flaws.filter(flaw => !flaw.fix)).filter(id => !all.includes(id)).length, attacked: ids(flaws.filter(flaw => flaw.attacked)), itself: rows.find(one => lastWord(one.name) === lastWord(image))?.needs ?? null, packages: rows.slice(0, MOST), more: Math.max(0, rows.length - MOST), files },
  }];
}

const many = (count: number, one: string, more: string): string => count === 1 ? `1 ${one}` : `${count} ${more}`;
const code = (words: string[]): string => words.map(word => `\`${word}\``).join(", ");

export const titleOfTheirs = (finding: Finding): string => `${finding.what}: take a newer version`;

/** Everything that a person reads in such an entry. */
export function wordsOfTheirs(finding: Finding): string[] {
  const versions = new Map<string, { places: string[]; mends: Mends }>(); // the same image under two numbers, the maker's list and the part for our computers, says everything twice
  for (const [place, { mends }] of Object.entries(finding.images).sort(([a], [b]) => a < b ? -1 : 1)) if (mends) {
    const same = `${nameOf(place)} ${JSON.stringify({ ...mends, files: [] })}`, there = versions.get(same);
    versions.set(same, { places: [...there?.places ?? [], place], mends: { ...mends, files: [...new Set([...there?.mends.files ?? [], ...mends.files])].sort() } });
  }
  if (versions.size === 0) return ["Nothing that runs needs this mend any more."];
  return ["Others made this image, and our clusters run it. It is Platform's to renew. It holds no release up.", "", ...[...versions.values()].flatMap(({ places, mends: { flaws, without, attacked, itself, packages, more, files } }) => {
    const name = nameOf(places[0]!), version = name.slice(withoutVersion(name).length + 1);
    return [
      `### ${lastWord(withoutVersion(name))} ${version}`, "", `\`${name}\` (${places.map(place => place.split("@").at(-1)).join(", ")})`, "",
      `**${many(flaws, "serious flaw in it has a mend", "serious flaws in it have a mend")}.**${without > 0 ? ` ${many(without, "more has", "more have")} none yet.` : ""}`,
      attacked.length > 0 ? `**Attackers already use ${attacked.join(", ")}**, so do this first.` : "None of them is on the public list of flaws that attackers use.",
      itself ? `The first newer version of the program itself that the scanner knows is \`${itself}\`.` : "The scanner names no newer version of the program itself. It knows the packages inside, and which version each one needs at least.",
      "", `What to do: look for the maker's first version${version ? ` after \`${version}\`` : ""} that is built with at least the versions in the last column, read its notes, and write it where the package of the clusters names this image${files.length > 0 ? `: ${code(files)}` : ""}. When a chart brings it, renew the chart in \`charts.list\` too.`,
      "", "To see first what is in a newer version, run this in a clone of `security-scanning`: `LOOK_GB=3 node look/alone.ts NAME@DIGEST`. It changes nothing.",
      "", "| Package inside | Here | Needs at least | Serious flaws |", "|---|---|---|---|", ...packages.map(one => `| \`${one.name}\` | \`${one.has}\` | \`${one.needs}\` | ${one.flaws} |`), ...(more > 0 ? ["", `And ${many(more, "more package", "more packages")}.`] : []), "",
    ];
  }), "This entry closes by itself after the daily look that finds none of this any more."];
}

/** Why nobody could look, in words. */
export const WHY: Partial<Record<NonNullable<Why>, string>> = {
  "cannot-fetch": "Its registry did not give it to us.", "cannot-read": "The scanner knows nothing of what is inside.",
  "list-missing": "The list of flaws did not come.", "list-too-old": "The list of flaws is too old.", "test-missed": "The scanners missed what stands in our test image.", broken: "The look broke off.",
};
