// Which names in our registry are what, and whose signature each one needs.
import { buildHome, namesOf } from "@pavedroads/specs/words";
import type { Homes } from "./apps.ts";
import { BUILD_RECORD, COPY, ORGANISATION, PARTS_LIST, isName } from "./names.ts";

/** Our own programs that run in the clusters: the name of the image, then the repository that builds it. */
export const PROGRAMS: Record<string, string> = {
  pave: "platform-pave", portal: "platform-pave",
  people: "platform-clusters", letterbox: "platform-clusters", outward: "platform-clusters", look: "platform-clusters", "by-hand": "platform-clusters", "staff-door": "platform-clusters",
  "pave-approval": "security-guardrails",
  agents: "platform-agents",
};

export type Kind = "app" | "program" | "copy" | "test";
/** `under`: the name under which such an image lies in our registry. */
export type Signer = { kind: Kind; repository: string; file: string; types: string[]; under: string };

/** Who may have signed an image with this name. An app has one signer for each name that its repository had, today's first. Nobody for a name that can't be ours. `repository`: the one whose tool.yaml names this program. */
export function signersOf(name: string, homes: Homes, repository?: string): Signer[] {
  if (!isName(name)) return [];
  if (name.startsWith("images/")) return [{ kind: "copy", repository: "platform-images", file: "copy.yml", types: [COPY], under: name }];
  if (name === "porthos-test") return [{ kind: "test", repository: "security-scanning", file: "test-images.yml", types: [BUILD_RECORD], under: name }];
  const program = Object.hasOwn(PROGRAMS, name) ? PROGRAMS[name] : repository;
  if (program) return [{ kind: "program", repository: program, file: "tool.yml", types: [BUILD_RECORD, PARTS_LIST], under: name }];
  const home = homes.get(name);
  if (home?.unclear) throw new Error(`repositories.yaml: ${name} ${home.unclear}`); // that is no "nobody", so nothing is held against the image either
  return home ? namesOf(home.repository).map(repository => ({ kind: "app", repository, file: "app.yml", types: [BUILD_RECORD, PARTS_LIST], under: repository })) : [];
}

/** The name in the certificate, as a pattern from the first letter to the last. The shared build counts only in a version that Security has added, and each version under the name that its repository had when it came out. */
export function identityOf(signer: Signer, versions: string[]): string {
  const at = (repository: string, ref: string): string => escape(`https://github.com/${ORGANISATION}/${repository}/.github/workflows/${signer.file}@${ref}`);
  if (signer.kind === "copy" || signer.kind === "test") return `^${at(signer.repository, "refs/heads/main")}$`;
  return `^(${versions.map(version => at(buildHome(version), `refs/tags/${version}`)).join("|") || "none"})$`;
}
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
