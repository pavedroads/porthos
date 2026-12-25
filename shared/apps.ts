// An app has one name for good, such as payments. Its repository at GitHub is called product-api-payments, and org/repositories.yaml is the only list that ties the two together.
// GitHub keeps an image under the name of the day on which it was built, so an app has images under each name that its repository had. No other name ever counts.
import { appOf, namesOf } from "@pavedroads/specs/words";

/** `unclear`: why nobody can say which repository it is. */
export type Home = { repository: string; unclear?: string };
/** App by app. */
export type Homes = Map<string, Home>;

/** An app by its own name, also when somebody says the name of its repository. Every other name stays as it is. */
export const named = (name: string): string => appOf(name) ?? name;

/**
 * What a repository is called today, so that whatever we wrote down about it goes on under the new name. `there`: all repositories that are there at the same moment.
 * An app has one repository. When today's name is there too, or a newer one, any other is a repository of its own and keeps its name. While `org` gives no new name, a longer one counts for the app: GitHub was faster than the list of this run.
 */
export function calledNow(homes: Homes, repository: string, there: string[]): string {
  const home = homes.get(named(repository));
  if (!home || home.unclear || there.includes(home.repository)) return repository;
  const names = namesOf(home.repository), at = names.indexOf(repository);
  return (at < 0 ? home.repository === named(repository) : !names.slice(0, at).some(name => there.includes(name))) ? home.repository : repository;
}

/** Reads org/repositories.yaml without a YAML library, like our other lists: a line that nobody can read stops the look, and one that is unclear stops only its own app. So it knows the ways in which people write a line, and not only the usual one. Whatever is no app is left out. */
export function readHomes(text: string): Homes {
  const homes: Homes = new Map(), lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map(line => line.replace(/(^|\s)#.*$/, "").trimEnd()).filter(line => !["", "---", "..."].includes(line));
  const edge = Math.min(...lines.map(line => line.search(/\S/)));
  // Each name stands at the edge. What `org` says about it stands behind it, or below it with some spaces in front, up to a bracket that closes.
  for (const one of lines.map(line => line.slice(edge)).join("\n").split(/\n(?![ }])/).filter(Boolean)) {
    const [, repository] = one.match(/^["']?([\w.-]+)["']?\s*:(?:\s[^]*)?$/) ?? [];
    if (!repository) throw new Error("repositories.yaml: a line that names no repository");
    const app = appOf(repository);
    if (app) homes.set(app, homes.has(app) ? { repository, unclear: "has two repositories" } : { repository });
  }
  if (homes.size === 0) throw new Error("repositories.yaml: not one app");
  return homes;
}
