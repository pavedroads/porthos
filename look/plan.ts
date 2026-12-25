// Which images does this run look at? One, when Pave names one. Otherwise everything of ours that runs, and every card in `images`.
// node look/plan.ts   reads the folders deployments, clusters and images, as they stand on main. Writes `everything`, `at`, `numbers` and `list` for the jobs that follow.
// What runs is public, so the list is printed. The one image that Pave asks about is not: with it a stranger could tell a no from a yes.
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type Asked, oneImage, readEvent } from "../shared/asked.ts";
import { field } from "../shared/lists.ts";
import { HERE, isDigest, isName, signerOf } from "../shared/names.ts";
import { github } from "../shared/run.ts";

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

const ending = (folder: string, end: string): string[] => existsSync(folder) ? readdirSync(folder).filter(file => file.endsWith(end)).map(file => join(folder, file)).sort() : [];
/** Every file in the package of the clusters that says which image starts. */
const parts = (folder: string): string[] =>
  [...yaml(join(folder, "programs")), ...yaml(join(folder, "sign-in")), ...ending(join(folder, "rules"), ".json"), ...ending(join(folder, "rules/named"), ".txt"), ...ending(join(folder, "rules/start-images"), ".txt"), join(folder, "stores/images.list")].filter(file => existsSync(file));
const EMPTY = `sha256:${"0".repeat(64)}`; // stands where a program is not built yet

/** Our own names with a digest, in the package of the clusters. They stand there in three ways: in one word, as a list with the name behind it, and in the values of a chart with the name one line above. */
function programs(folder: string): Asked[] {
  const text = parts(folder).map(file => readFileSync(file, "utf8")).join("\n"), ours = "(?:ghcr\\.io|store\\.pavedroads\\.internal)\\/pavedroads\\/((?:images\\/)?[a-z0-9][a-z0-9-]*)", digest = "(sha256:[0-9a-f]{64})";
  return [
    ...[...text.matchAll(new RegExp(`${ours}(?::[\\w.-]+)?@${digest}`, "g")), ...text.matchAll(new RegExp(`repository: *"?${ours}"?\\s+tag: *"?[\\w.-]*@${digest}`, "g"))].map(([, name, image]) => ({ name: name!, image: image! })),
    ...[...text.matchAll(new RegExp(`^${digest} *# *((?:images\\/)?[a-z0-9][a-z0-9-]*)`, "gm"))].map(([, image, name]) => ({ name: name!, image: image! })),
  ].filter(one => one.image !== EMPTY);
}

/** Every other digest in the package of the clusters, with the words in front of it. Others made these images, and nobody has looked at them. */
export function leftOut(folder: string, list: Asked[]): string[] {
  const seen = new Set([EMPTY, ...list.map(one => one.image)]), rest = new Map<string, string>();
  for (const line of parts(folder).flatMap(file => readFileSync(file, "utf8").split("\n"))) for (const [, before = "", image] of line.matchAll(/([\w.\/:-]*)[@\s]*(sha256:[0-9a-f]{64})/g)) if (!seen.has(image!) && !rest.has(image!)) rest.set(image!, before || "no name");
  return [...rest].map(([image, name]) => `${name}@${image}`).sort();
}

/** The names under `images:` in its tool.yaml: what the repository of the clusters builds itself. Without them a new program would be taken for an app, and nobody could prove where its image comes from. */
function built(folder: string): string[] {
  const file = join(folder, "tool.yaml"), text = existsSync(file) ? readFileSync(file, "utf8") : "";
  return [...(text.match(/^images:\n((?:  .*\n?)+)/m)?.[1] ?? "").matchAll(/^  ([a-z0-9-]+):/gm)].map(([, name]) => name!);
}

/** The copy that each card names today: whatever is built next stands on it. */
const cards = (folder: string): Asked[] => yaml(folder).map(file => readFileSync(file, "utf8")).filter(text => field(text, "kind") === "Image" && field(text, "build") === undefined)
  .map(text => ({ name: `images/${field(text, "name")}`, image: field(text, "image")?.split("@")[1] ?? "" })).filter(one => isName(one.name) && isDigest(one.image));

export function everything(folders: { deployments: string; clusters: string; images: string }): Asked[] {
  const theirs = built(folders.clusters), all = [...cells(folders.deployments), ...programs(folders.clusters).map(one => theirs.includes(one.name) ? { ...one, repository: "clusters" } : one), ...cards(folders.images)].filter(one => signerOf(one.name));
  const list = [...new Map(all.map(one => [`${one.name}@${one.image}`, one])).entries()].sort(([a], [b]) => a < b ? -1 : 1).map(([, one]) => one);
  if (list.length > MOST) throw new Error(`${list.length} images, and one run takes ${MOST}`);
  return list;
}

/** GitHub's own clock starts a round too, for a day on which Pave is down. Did a round over everything end well today? The name of a run says which kind it is. */
async function lookedToday(): Promise<boolean> {
  const { workflow_runs: runs } = await (await github(`/repos/${HERE}/actions/workflows/look.yml/runs?status=success&created=%3E%3D${new Date().toISOString().slice(0, 10)}&per_page=100`)).json() as { workflow_runs: { display_title: string }[] };
  return runs.some(run => run.display_title === "look, everything");
}

if (import.meta.main) {
  const one = oneImage(readEvent()), done = !one && process.env["GITHUB_EVENT_NAME"] === "schedule" && await lookedToday(), clusters = "clusters";
  const list = one || done ? [] : everything({ deployments: "deployments", clusters, images: "images" }), rest = one || done ? [] : leftOut(clusters, list);
  console.log(one ? "One image, because Pave asked." : done ? "Pave's round has looked at everything today, so there is nothing to do." : `Everything of ours that runs, and every image that we may build on: ${list.length}\n${list.map(each => `${each.name}@${each.image}`).join("\n")}`);
  if (rest.length > 0) console.log(`Not looked at, because others made them: ${rest.length}\n${rest.join("\n")}`);
  appendFileSync(process.env["GITHUB_OUTPUT"]!, `needed=${!done}\neverything=${!one && !done}\nat=${new Date().toISOString()}\nnumbers=${JSON.stringify(one ? [0] : list.map((_, number) => number))}\nlist=${JSON.stringify(list)}\n`);
}
