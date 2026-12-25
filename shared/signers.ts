// Which names in our registry are what, and whose signature each one needs.
import { type Homes, namesOf } from "./apps.ts";
import { BUILD_RECORD, COPY, ORGANISATION, PARTS_LIST, isName } from "./names.ts";

/** Our own programs that run in the clusters: the name of the image, then the repository that builds it. */
export const PROGRAMS: Record<string, string> = {
  pave: "pave", portal: "pave",
  people: "clusters", letterbox: "clusters", outward: "clusters", look: "clusters", "by-hand": "clusters", "staff-door": "clusters",
  "pave-approval": "guardrails",
  agents: "agents",
};

export type Kind = "app" | "program" | "copy" | "test";
/** `under`: the name under which such an image lies in our registry. */
export type Signer = { kind: Kind; repository: string; file: string; types: string[]; under: string };

/** Who may have signed an image with this name. An app has one signer for each name that its repository had, today's first. Nobody for a name that can't be ours. `repository`: the one whose tool.yaml names this program. */
export function signersOf(name: string, homes: Homes, repository?: string): Signer[] {
  if (!isName(name)) return [];
  if (name.startsWith("images/")) return [{ kind: "copy", repository: "images", file: "copy.yml", types: [COPY], under: name }];
  if (name === "porthos-test") return [{ kind: "test", repository: "porthos", file: "test-images.yml", types: [BUILD_RECORD], under: name }];
  const program = Object.hasOwn(PROGRAMS, name) ? PROGRAMS[name] : repository;
  if (program) return [{ kind: "program", repository: program, file: "tool.yml", types: [BUILD_RECORD, PARTS_LIST], under: name }];
  const home = homes.get(name);
  if (home?.unclear) throw new Error(`repositories.yaml: ${name} ${home.unclear}`); // that is no "nobody", so nothing is held against the image either
  return home ? namesOf(home).map(repository => ({ kind: "app", repository, file: "app.yml", types: [BUILD_RECORD, PARTS_LIST], under: repository })) : [];
}

/** The name in the certificate, as a pattern from the first letter to the last. The shared build counts only in a version that Security has added. */
export function identityOf(signer: Signer, versions: string[]): string {
  const file = `https://github.com/${ORGANISATION}/${signer.kind === "app" || signer.kind === "program" ? "workflows" : signer.repository}/.github/workflows/${signer.file}`;
  const at = signer.kind === "app" || signer.kind === "program" ? `refs/tags/(${versions.map(escape).join("|") || "none"})` : "refs/heads/main";
  return `^${escape(file)}@${at}$`;
}
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
