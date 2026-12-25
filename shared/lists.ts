// The lists that Security and Platform keep in `security-guardrails`, `platform-images` and `org`, as they stand on main. Each file is flat, so no YAML library is needed.
// A file that is missing or unclear stops the look: an empty list and a lost one must never look the same.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type Homes, readHomes } from "./apps.ts";

export type Card = { name: string; use: string; ends: string };
/** `image`: only for SEC-10, the one image that may go on with a base that has ended. */
export type Exception = { rule: string; app: string; ends: string; record: string; image?: string };
export type Lists = {
  versions: { app: string[]; tool: string[] };
  blocked: string[];
  rules: Record<string, number>;
  days: { serious: number; attacked: number };
  exceptions: Exception[];
  cards: Map<string, Card>;
  /** Which repository each app has. */
  homes: Homes;
};

export const field = (text: string, name: string): string | undefined => text.match(new RegExp(`^${name}: *["']?([^"'\\n#]+?)["']? *(?:#.*)?$`, "m"))?.[1];
const need = (text: string, name: string, file: string): string => field(text, name) ?? (() => { throw new Error(`${file}: no line "${name}"`); })();
const files = (folder: string): string[] => existsSync(folder) ? readdirSync(folder).filter(file => file.endsWith(".yaml")).sort() : [];

export function readBlocked(text: string): string[] {
  const lines = text.split("\n").filter(line => line.trim() !== "" && !/^\s*#/.test(line) && line.trim() !== "[]");
  return lines.map(line => line.match(/^- *["']?(sha256:[0-9a-f]{64})["']? *(?:#.*)?$/)?.[1] ?? (() => { throw new Error("blocked.yaml: a line that is not a digest"); })());
}

export function readVersions(text: string): Lists["versions"] {
  const of = (kind: string): string[] => {
    const list = text.match(new RegExp(`^${kind}: *\\[([^\\]\\n]*)\\] *(?:#.*)?$`, "m"))?.[1];
    if (list === undefined) throw new Error(`build-versions.yaml: no list "${kind}"`);
    const versions = list.split(",").map(version => version.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    if (!versions.every(version => /^v\d+\.\d+\.\d+$/.test(version))) throw new Error(`build-versions.yaml: "${kind}" holds something that is not a version`);
    return versions;
  };
  return { app: of("app"), tool: of("tool") };
}

function readRules(folder: string): Pick<Lists, "rules" | "days"> {
  const rules: Lists["rules"] = {};
  let days: Lists["days"] | undefined;
  for (const file of files(folder)) {
    const text = readFileSync(join(folder, file), "utf8"), name = need(text, "name", file).toUpperCase(), version = Number(need(text, "version", file));
    if (!/^SEC-\d\d$/.test(name) || !Number.isInteger(version)) throw new Error(`${file}: no name or no version`);
    rules[name] = version;
    if (name === "SEC-04") {
      const limit = (word: string): number => Number(text.match(new RegExp(`^limits: *\\{.*\\b${word}: *(\\d+) days?\\b`, "m"))?.[1] ?? NaN);
      days = { serious: limit("serious"), attacked: limit("attacked") };
    }
  }
  if (Object.keys(rules).length !== 10) throw new Error(`rules: ${Object.keys(rules).length} cards, and there are ten rules`);
  if (!days || !Number.isInteger(days.serious) || !Number.isInteger(days.attacked)) throw new Error("sec-04.yaml: no limits");
  return { rules, days };
}

/** `guardrails`, `images` and `org` are folders with `security-guardrails`, `platform-images` and `org` as they stand on main. */
export function readLists(guardrails: string, images: string, org: string): Lists {
  const cards = new Map(files(images).map(file => {
    const text = readFileSync(join(images, file), "utf8");
    if (field(text, "kind") !== "Image") return undefined;
    const card = { name: need(text, "name", file), use: need(text, "use", file), ends: need(text, "ends", file) };
    if (!/^\d{4}-\d\d$/.test(card.ends)) throw new Error(`${file}: "ends" is not a month`);
    return [card.name, card] as const;
  }).filter(card => card !== undefined));
  if (cards.size === 0) throw new Error("platform-images: not one card");
  return {
    versions: readVersions(readFileSync(join(guardrails, "build-versions.yaml"), "utf8")),
    blocked: readBlocked(readFileSync(join(guardrails, "blocked.yaml"), "utf8")),
    ...readRules(join(guardrails, "rules")),
    exceptions: files(join(guardrails, "exceptions")).map(file => {
      const text = readFileSync(join(guardrails, "exceptions", file), "utf8");
      const image = field(text, "image");
      return { rule: need(text, "rule", file), app: need(text, "app", file), ends: need(text, "ends", file), record: need(text, "record", file), ...(image ? { image } : {}) };
    }),
    cards,
    homes: readHomes(readFileSync(join(org, "repositories.yaml"), "utf8")),
  };
}
