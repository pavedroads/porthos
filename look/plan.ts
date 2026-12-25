// Which images does this run look at? One, when Pave names one. Otherwise everything that runs, and every card in `images`.
// node look/plan.ts   reads the folders deployments, clusters and images, as they stand on main. Writes `everything`, `at`, `numbers` and `list` for the jobs that follow.
// What runs is public, so the list is printed. The one image that Pave asks about is not: with it a stranger could tell a no from a yes.
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type Asked, oneImage, readEvent } from "../shared/asked.ts";
import { field } from "../shared/lists.ts";
import { isDigest, isName, signerOf } from "../shared/names.ts";

const MOST = 200; // GitHub makes 256 jobs of one list at most

const yaml = (folder: string): string[] => existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).filter(one => one.isFile() && one.name.endsWith(".yaml")).map(one => join(folder, one.name)).sort() : [];

/** `deployments/apps/<app>/<environment>.yaml`: every place, also development, because the next version for production stands there already. */
function cells(folder: string): Asked[] {
  const apps = join(folder, "apps");
  if (!existsSync(apps)) return [];
  return readdirSync(apps, { withFileTypes: true }).filter(one => one.isDirectory()).flatMap(one => yaml(join(apps, one.name))).map(file => {
    const text = readFileSync(file, "utf8"), name = field(text, "app"), image = field(text, "image");
    if (!isName(name) || !isDigest(image)) throw new Error(`${file.slice(folder.length + 1)} names no app or no image`);
    const version = field(text, "version");
    return version ? { name, image, version } : { name, image };
  });
}

/** Our own names with a digest, in the package of the clusters: `clusters/programs/*.yaml` and `clusters/rules/named/*.txt`. */
function programs(folder: string): Asked[] {
  const named = join(folder, "rules/named"), lists = existsSync(named) ? readdirSync(named).filter(file => file.endsWith(".txt")).map(file => join(named, file)) : [];
  const found = yaml(join(folder, "programs")).flatMap(file => [...readFileSync(file, "utf8").matchAll(/(?:ghcr\.io|store\.pavedroads\.internal)\/pavedroads\/((?:images\/)?[a-z0-9][a-z0-9-]*)(?::[\w.-]+)?@(sha256:[0-9a-f]{64})/g)]);
  return [
    ...found.map(([, name, image]) => ({ name: name!, image: image! })),
    ...lists.flatMap(file => [...readFileSync(file, "utf8").matchAll(/^(sha256:[0-9a-f]{64}) *# *((?:images\/)?[a-z0-9][a-z0-9-]*)/gm)].map(([, image, name]) => ({ name: name!, image: image! }))),
  ];
}

/** The copy that each card names today: whatever is built next stands on it. */
const cards = (folder: string): Asked[] => yaml(folder).map(file => readFileSync(file, "utf8")).filter(text => field(text, "kind") === "Image" && field(text, "build") === undefined)
  .map(text => ({ name: `images/${field(text, "name")}`, image: field(text, "image")?.split("@")[1] ?? "" })).filter(one => isName(one.name) && isDigest(one.image));

export function everything(folders: { deployments: string; clusters: string; images: string }): Asked[] {
  const all = [...cells(folders.deployments), ...programs(folders.clusters), ...cards(folders.images)].filter(one => signerOf(one.name));
  const list = [...new Map(all.map(one => [`${one.name}@${one.image}`, one])).entries()].sort(([a], [b]) => a < b ? -1 : 1).map(([, one]) => one);
  if (list.length > MOST) throw new Error(`${list.length} images, and one run takes ${MOST}`);
  return list;
}

if (import.meta.main) {
  const one = oneImage(readEvent()), list = one ? [] : everything({ deployments: "deployments", clusters: "clusters", images: "images" });
  console.log(one ? "One image, because Pave asked." : `Everything that runs, and every image that we may build on: ${list.length}\n${list.map(each => `${each.name}@${each.image}`).join("\n")}`);
  appendFileSync(process.env["GITHUB_OUTPUT"]!, `everything=${!one}\nat=${new Date().toISOString()}\nnumbers=${JSON.stringify(one ? [0] : list.map((_, number) => number))}\nlist=${JSON.stringify(list)}\n`);
}
