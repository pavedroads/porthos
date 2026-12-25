// Which names in our registry are what, and whose signature each one needs.
export const ORGANISATION = "pavedroads";
/** The number of our organisation at GitHub. A name can change hands, a number can't. */
export const NUMBER = "372887418";
export const REGISTRY = "ghcr.io/pavedroads";
export const HERE = "pavedroads/porthos";
export const RESULTS = "pavedroads/porthos-results";
/** What Porthos signs in as, and the only one whose findings count. */
export const US = "pavedroads-porthos[bot]";
/** The only one who may start a look. */
export const PAVE = "pavedroads-pave[bot]";

export const BUILD_RECORD = "https://slsa.dev/provenance/v1";
export const PARTS_LIST = "https://spdx.dev/Document/v2.3";
export const COPY = "https://pavedroads.dev/evidence/copy/v1";
export const READY = "https://pavedroads.dev/evidence/ready/v1";

/** Our own programs that run in the clusters: the name of the image, then the repository that builds it. */
export const PROGRAMS: Record<string, string> = {
  pave: "pave", portal: "pave",
  people: "clusters", letterbox: "clusters", outward: "clusters", look: "clusters", "by-hand": "clusters", "staff-door": "clusters",
  "pave-approval": "guardrails",
  agents: "agents",
};
/** Repositories that build no image of this name, so nothing with such a name can be ours. */
const NO_IMAGE = ["golden-paths", "workflows", "clusters", "guardrails", ".github", "deployments", "handbook", "images", "org", "specs", "porthos", "porthos-results"];

export const isDigest = (text: unknown): text is string => typeof text === "string" && /^sha256:[0-9a-f]{64}$/.test(text);
/** An app, a program of ours, or images/<card>. */
export const isName = (text: unknown): text is string => typeof text === "string" && /^(images\/)?[a-z0-9][a-z0-9-]{0,39}$/.test(text);
/** Stands in front when a file names an image only by its number. No registry has this name, and none ever will. */
export const NOWHERE = "unknown.invalid";
/** An image that others made, with the registry in front: quay.io/keycloak/keycloak:26.8.4. */
export const isOthers = (text: unknown): text is string => typeof text === "string" && text.length <= 200 && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[a-z0-9._-]+)+(:[\w.-]{1,128})?$/.test(text);

export type Kind = "app" | "program" | "copy" | "test";
export type Signer = { kind: Kind; repository: string; file: string; types: string[] };

/** Who has to have signed an image with this name. Nothing for a name that can't be ours. `repository`: the one whose tool.yaml names this program. */
export function signerOf(name: string, repository?: string): Signer | undefined {
  if (!isName(name)) return undefined;
  if (name.startsWith("images/")) return { kind: "copy", repository: "images", file: "copy.yml", types: [COPY] };
  if (name === "porthos-test") return { kind: "test", repository: "porthos", file: "test-images.yml", types: [BUILD_RECORD] };
  const program = Object.hasOwn(PROGRAMS, name) ? PROGRAMS[name] : repository;
  if (program) return { kind: "program", repository: program, file: "tool.yml", types: [BUILD_RECORD, PARTS_LIST] };
  if (NO_IMAGE.includes(name) || name.startsWith("team-")) return undefined;
  return { kind: "app", repository: name, file: "app.yml", types: [BUILD_RECORD, PARTS_LIST] };
}

/** The name in the certificate, as a pattern from the first letter to the last. The shared build counts only in a version that Security has added. */
export function identityOf(signer: Signer, versions: string[]): string {
  const file = `https://github.com/${ORGANISATION}/${signer.kind === "app" || signer.kind === "program" ? "workflows" : signer.repository}/.github/workflows/${signer.file}`;
  const at = signer.kind === "app" || signer.kind === "program" ? `refs/tags/(${versions.map(escape).join("|") || "none"})` : "refs/heads/main";
  return `^${escape(file)}@${at}$`;
}
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
