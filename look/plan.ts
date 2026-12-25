// Which images does this run look at? One, when Pave names one. Otherwise everything that runs, and every card in `platform-images`.
// node look/plan.ts   reads the folders platform-deployments, platform-clusters and platform-images, as they stand on main. Writes `everything`, `at`, `numbers` and `list` for the jobs that follow.
// What runs is public, so the list is printed. The one image that Pave asks about is not: with it a stranger could tell a no from a yes.
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { named } from "../shared/apps.ts";
import { type Asked, oneImage, readEvent } from "../shared/asked.ts";
import { field } from "../shared/lists.ts";
import { HERE, NOWHERE, isDigest, isName, isOthers } from "../shared/names.ts";
import { github } from "../shared/run.ts";

const MOST = 200; // GitHub makes 256 jobs of one list at most
const TOGETHER = 15; // so many images of others in one job, because looking for flaws alone takes seconds. More jobs would take GitHub's machines from somebody's release

const yaml = (folder: string): string[] => existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).filter(one => one.isFile() && one.name.endsWith(".yaml")).map(one => join(folder, one.name)).sort() : [];

/** `platform-deployments/apps/<app>/<environment>.yaml`: every place, also development, because the next version for production stands there already. */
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

/** Files that only play or explain. Every other file in the package of the clusters is read, so an image is found wherever somebody starts one, also in a place that is new. */
const PLAYED = /(^|\/)(\.git|\.github|test|check|openspec|node_modules)\/|\.md$|\.example\.|(^|\/)(package-lock\.json|proof\.sh)$/;
const texts = (folder: string): { file: string; text: string }[] => !existsSync(folder) ? [] : readdirSync(folder, { recursive: true, withFileTypes: true }).filter(one => one.isFile())
  .map(one => relative(folder, join(one.parentPath, one.name))).filter(file => !PLAYED.test(file)).sort().map(file => ({ file, text: readFileSync(join(folder, file), "utf8") }));
const EMPTY = `sha256:${"0".repeat(64)}`; // stands where a program is not built yet

/** Our own names with a digest, in the package of the clusters. They stand there in three ways: in one word, as a list with the name behind it, and in the values of a chart with the name one line above. An image of an app may stand there under the name of its repository. */
function programs(folder: string): Asked[] {
  const text = texts(folder).map(one => one.text).join("\n"), ours = "(?:ghcr\\.io|store\\.pavedroads\\.internal)\\/pavedroads\\/((?:images\\/)?[a-z0-9][a-z0-9-]*)", digest = "(sha256:[0-9a-f]{64})";
  return [
    ...[...text.matchAll(new RegExp(`${ours}(?::[\\w.-]+)?@${digest}`, "g")), ...text.matchAll(new RegExp(`repository: *"?${ours}"?,?\\s+tag: *"?[\\w.-]*@${digest}`, "g"))].map(([, name, image]) => ({ name: name!, image: image! })),
    ...[...text.matchAll(new RegExp(`^${digest} *# *((?:images\\/)?[a-z0-9][a-z0-9-]*)`, "gm"))].map(([, image, name]) => ({ name: name!, image: image! })),
  ].filter(one => one.image !== EMPTY).map(one => ({ ...one, name: named(one.name) }));
}

/** The whole name, as every registry takes it: Docker leaves out what is its own. Nothing when it is only a version, as in the values of a chart. */
function wholeName(name: string, line: string): string | undefined {
  const whole = /^[^/]+\.[^/]+\//.test(name) ? name : name.includes("/") ? `docker.io/${name}` : /^FROM /.test(line) ? `docker.io/library/${name}` : undefined;
  return isOthers(whole) ? whole : undefined;
}

/** Every other image in the package of the clusters: others made it. When a file names one only by its number, it is on the list under the name of that file, so that somebody hears of it. */
export function others(folder: string, list: Asked[]): Asked[] {
  const all = texts(folder), known = new Set([EMPTY, ...list.map(one => one.image)]), found = new Map<string, string>();
  const worth = (name: string | undefined): number => name === undefined ? 0 : name.startsWith(NOWHERE) ? 1 : name.includes(":") ? 3 : 2; // a name with its version says most
  for (const { file, text } of all) for (const line of text.split("\n")) for (const [, name, image] of [...line.matchAll(/([\w./:-]+)@(sha256:[0-9a-f]{64})/g), ...line.matchAll(/^([\w./:-]+) +(sha256:[0-9a-f]{64})/g)]) {
    const whole = wholeName(name!, line) ?? `${NOWHERE}/${file.toLowerCase().replace(/[^a-z0-9._/-]/g, "-")}`;
    if (!known.has(image!) && worth(whole) > worth(found.get(image!))) found.set(image!, whole);
  }
  // Some files name it without its number, and in the short way of Docker.
  const files = (name: string, image: string): string[] => all.filter(({ text }) => text.includes(image) || text.includes(name.replace(/^docker\.io\/(library\/)?/, ""))).map(one => one.file);
  return [...found].map(([image, name]) => ({ name, image, files: files(name, image) })).sort((a, b) => `${a.name}@${a.image}` < `${b.name}@${b.image}` ? -1 : 1);
}

/** The names under `images:` in its tool.yaml: what the repository of the clusters builds itself. Without them a new program would be taken for an app, and nobody could prove where its image comes from. */
function built(folder: string): string[] {
  const file = join(folder, "tool.yaml"), text = existsSync(file) ? readFileSync(file, "utf8") : "";
  return [...(text.match(/^images:\n((?:  .*\n?)+)/m)?.[1] ?? "").matchAll(/^  ([a-z0-9-]+):/gm)].map(([, name]) => name!);
}

/** The copy that each card names today: whatever is built next stands on it. */
const cards = (folder: string): Asked[] => yaml(folder).map(file => readFileSync(file, "utf8")).filter(text => field(text, "kind") === "Image" && field(text, "build") === undefined)
  .map(text => ({ name: `images/${field(text, "name")}`, image: field(text, "image")?.split("@")[1] ?? "" })).filter(one => isName(one.name) && isDigest(one.image));

/** Everything of ours. A name in our registry that no repository of ours builds is on the list too: then nobody can prove where it comes from, and Security hears of it. */
export function everything(folders: { deployments: string; clusters: string; images: string }): Asked[] {
  const theirs = built(folders.clusters), all = [...cells(folders.deployments), ...programs(folders.clusters).map(one => theirs.includes(one.name) ? { ...one, repository: "platform-clusters" } : one), ...cards(folders.images)];
  return [...new Map(all.map(one => [`${one.name}@${one.image}`, one])).entries()].sort(([a], [b]) => a < b ? -1 : 1).map(([, one]) => one);
}

/** Which images each job takes: one of ours, "7", or some that others made, "41-54". */
export function jobs(ours: number, others: number): string[] {
  if (ours + others > MOST) throw new Error(`${ours + others} images, and one run takes ${MOST}`);
  const each = Math.ceil(others / Math.ceil(others / TOGETHER)) || 1;
  return [...Array.from({ length: ours }, (_, n) => `${n}`), ...Array.from({ length: Math.ceil(others / each) }, (_, n) => `${ours + n * each}-${ours + Math.min((n + 1) * each, others) - 1}`)];
}

/** GitHub's own clock starts a round too, for a day on which Pave is down. Did a round over everything end well today? The name of a run says which kind it is. */
async function lookedToday(): Promise<boolean> {
  const { workflow_runs: runs } = await (await github(`/repos/${HERE}/actions/workflows/look.yml/runs?status=success&created=%3E%3D${new Date().toISOString().slice(0, 10)}&per_page=100`)).json() as { workflow_runs: { display_title: string }[] };
  return runs.some(run => run.display_title === "look, everything");
}

if (import.meta.main) {
  const one = oneImage(readEvent()), done = !one && process.env["GITHUB_EVENT_NAME"] === "schedule" && await lookedToday(), clusters = "platform-clusters";
  const ours = one || done ? [] : everything({ deployments: "platform-deployments", clusters, images: "platform-images" }), rest = one || done ? [] : others(clusters, ours), names = (list: Asked[]): string => list.map(each => `${each.name}@${each.image}`).join("\n");
  console.log(one ? "One image, because Pave asked." : done ? "Pave's round has looked at everything today, so there is nothing to do." : `Everything of ours that runs, and every image that we may build on: ${ours.length}\n${names(ours)}\nWhat others made and we run, looked at for known flaws: ${rest.length}\n${names(rest)}`);
  appendFileSync(process.env["GITHUB_OUTPUT"]!, `needed=${!done}\neverything=${!one && !done}\nat=${new Date().toISOString()}\nnumbers=${JSON.stringify(one ? ["0"] : jobs(ours.length, rest.length))}\nlist=${JSON.stringify([...ours, ...rest])}\n`);
}
