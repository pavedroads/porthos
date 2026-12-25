// First the proofs, then the look: is this image really ours? Nothing of it is fetched or opened before that is clear.
import { execFile } from "node:child_process";
import type { Why } from "../shared/answer.ts";
import type { Lists } from "../shared/lists.ts";
import { BUILD_RECORD, COPY, NUMBER, ORGANISATION, REGISTRY, identityOf, isDigest, signerOf } from "../shared/names.ts";

/** One checked signature, as `gh attestation verify --format json` prints it. */
type Checked = { verificationResult: { signature: { certificate: Record<string, string> }; statement: { subject: { name: string; digest: Record<string, string> }[]; predicate: any } } };
/** Runs GitHub's own command. Gives back what it printed, or undefined when it says no. */
export type Ask = (args: string[]) => Promise<string | undefined>;
export type Proof = { why: Why; build: string | null; base: { name: string; digest: string } | null };

export const gh: Ask = args => new Promise((done, failed) => {
  execFile("gh", args, { maxBuffer: 64 * 1024 * 1024, timeout: 120_000 }, (error, out) => {
    if (!error) return done(out);
    if (typeof error.code === "number") return done(undefined);
    failed(new Error("gh did not run"));
  });
});

export async function checkProofs(name: string, image: string, lists: Lists, ask: Ask = gh): Promise<Proof> {
  const no = (why: Why): Proof => ({ why, build: null, base: null });
  const signer = signerOf(name);
  if (!signer || !isDigest(image)) return no("name");
  const versions = signer.kind === "app" ? lists.versions.app : lists.versions.tool;
  let build: string | null = null, base: Proof["base"] = null;
  for (const type of signer.types) {
    const out = await ask(["attestation", "verify", `oci://${REGISTRY}/${name}@${image}`, "--repo", `${ORGANISATION}/${signer.repository}`,
      "--cert-identity-regex", identityOf(signer, versions), "--source-ref", "refs/heads/main", "--deny-self-hosted-runners", "--predicate-type", type, "--format", "json"]);
    const missing: Why = type === COPY ? "copy" : type === BUILD_RECORD ? "build-record" : "parts-list";
    if (out === undefined) return no(missing);
    // The number of the organisation and the digest once more by ourselves: the command has no switch for the first, and the second is what everything hangs on.
    const good = (JSON.parse(out) as Checked[]).map(one => one.verificationResult).filter(one =>
      one.signature.certificate["sourceRepositoryOwnerIdentifier"] === NUMBER && one.statement.subject.some(about => `sha256:${about.digest["sha256"]}` === image));
    if (good.length === 0) return no(missing);
    if (type === COPY) {
      if (!good.some(one => `images/${one.statement.predicate?.name}` === name)) return no("copy");
      base = { name: name.slice("images/".length), digest: image };
    } else if (type === BUILD_RECORD) {
      build = good.map(one => one.signature.certificate["subjectAlternativeName"]?.match(/@refs\/tags\/(v\d+\.\d+\.\d+)$/)?.[1]).find(Boolean) ?? null;
      if (!build && signer.kind !== "test") return no("build-record");
    } else {
      base = good.map(one => baseIn(one.statement.predicate)).find(found => found !== undefined) ?? null;
      if (!base) return no("parts-list");
    }
  }
  return { why: null, build, base };
}

/** The base, as our shared build writes it into the parts list that it signs. */
function baseIn(list: any): { name: string; digest: string } | undefined {
  const part = list?.packages?.find((one: any) => one.SPDXID === "SPDXRef-Base");
  const name = String(part?.name ?? "").match(/^ghcr\.io\/pavedroads\/images\/([a-z0-9][a-z0-9.-]{0,39})$/)?.[1];
  const digest = `sha256:${part?.checksums?.find((one: any) => one.algorithm === "SHA256")?.checksumValue}`;
  return name && isDigest(digest) ? { name, digest } : undefined;
}
