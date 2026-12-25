// First the proofs, then the look: is this image really ours? Nothing of it is opened before that is clear.
// Only a real answer is a no: GitHub has no such statement, or has one that does not fit. When something can't be reached, nobody has looked, and that is an error here.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Why } from "../shared/answer.ts";
import type { Lists } from "../shared/lists.ts";
import { BUILD_RECORD, COPY, NUMBER, ORGANISATION, identityOf, isDigest, signerOf } from "../shared/names.ts";
import { manifestOf } from "./image.ts";

/** One checked signature, as `gh attestation verify --format json` prints it. */
type Checked = { verificationResult: { signature: { certificate: Record<string, string> }; statement: { subject: { name: string; digest: Record<string, string> }[]; predicate: any } } };
export type Proof = { why: Why; build: string | null; base: { name: string; digest: string } | null };

/** Where the proofs come from. Each of the three throws when it can't be sure. */
export type Sources = {
  /** The statements of one type that GitHub keeps for this digest with this repository. An empty list is an answer. */
  statements(repository: string, digest: string, type: string): Promise<object[]>;
  /** What the registry says the image is made of, byte for byte. The digest is its checksum. */
  image(repository: string, digest: string): Promise<Buffer>;
  /** GitHub's own command compares them, without a network. Gives back what it printed, or nothing when no statement fits. */
  compare(image: Buffer, statements: object[], args: string[]): Promise<string | undefined>;
};

/** Asks three times. "There is none" (404) is an answer, and anything else is not. */
export async function statementsAt(repository: string, digest: string, type: string, api = "https://api.github.com", wait = 5_000): Promise<object[]> {
  for (let tries = 1; ; tries++) {
    const answer = await fetch(`${api}/repos/${ORGANISATION}/${repository}/attestations/${digest}?per_page=100&predicate_type=${encodeURIComponent(type)}`, {
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(process.env["GH_TOKEN"] ? { authorization: `Bearer ${process.env["GH_TOKEN"]}` } : {}) }, signal: AbortSignal.timeout(60_000),
    }).catch(() => undefined);
    if (answer?.status === 404) return [];
    const found = answer?.ok ? (await answer.json().catch(() => undefined) as { attestations?: { bundle?: object | null }[] } | undefined)?.attestations : undefined;
    if (found?.every(one => one.bundle)) return found.map(one => one.bundle!);
    if (tries === 3) throw new Error("GitHub does not say which statements there are");
    await sleep(wait * tries);
  }
}

/** Runs `gh`. It ends with 1 for every mistake, whatever it was. So it only gets work here in which nothing but the statements can be wrong. */
const gh = (args: string[], env: NodeJS.ProcessEnv): Promise<string | undefined> => new Promise((done, failed) => {
  execFile("gh", args, { maxBuffer: 64 * 1024 * 1024, timeout: 120_000, env }, (error, out) => {
    if (!error) return done(out);
    if (typeof error.code === "number") return done(undefined);
    failed(new Error("gh did not run"));
  });
});

/** The keys of the signing services, as they are today. Fetched once for each run. */
let keys: Promise<string> | undefined;
export const trustedKeys = async (): Promise<string> => await gh(["attestation", "trusted-root"], process.env) || (() => { throw new Error("the keys of the signing services do not come"); })();

/** A statement of ours that is good for ever, about the copy of node-26 from 25 December 2026. Whoever says no to this one can't tell a good statement from a bad one. */
const KNOWN = JSON.parse(readFileSync(new URL("known-good.json", import.meta.url), "utf8")) as { image: string; statement: object; args: string[] };

export async function compare(image: Buffer, statements: object[], args: string[], trusted = (): Promise<string> => keys ??= trustedKeys()): Promise<string | undefined> {
  const trust = await trusted(), folder = mkdtempSync(join(tmpdir(), "proof-")), at = (name: string): string => join(folder, name);
  const fits = (what: Buffer, those: object[], how: string[]): Promise<string | undefined> => {
    writeFileSync(at("image.json"), what);
    writeFileSync(at("statements.jsonl"), those.map(one => JSON.stringify(one)).join("\n"));
    return gh(["attestation", "verify", at("image.json"), "--bundle", at("statements.jsonl"), "--custom-trusted-root", at("keys.jsonl"), ...how], { PATH: process.env["PATH"], HOME: folder, GH_CONFIG_DIR: folder, GH_NO_UPDATE_NOTIFIER: "1" });
  };
  try {
    writeFileSync(at("keys.jsonl"), trust);
    const said = await fits(image, statements, args);
    if (said === undefined && await fits(Buffer.from(KNOWN.image, "base64"), [KNOWN.statement], KNOWN.args) === undefined) throw new Error("gh says no to a statement that is good");
    return said;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export const REAL: Sources = { statements: statementsAt, image: (repository, digest) => manifestOf(`${ORGANISATION}/${repository}`, digest), compare };

export async function checkProofs(name: string, image: string, lists: Lists, from: Sources = REAL, repository?: string): Promise<Proof> {
  const no = (why: Why): Proof => ({ why, build: null, base: null });
  const signer = signerOf(name, repository);
  if (!signer || !isDigest(image)) return no("name");
  const versions = signer.kind === "app" ? lists.versions.app : lists.versions.tool;
  let build: string | null = null, base: Proof["base"] = null;
  for (const type of signer.types) {
    const missing: Why = type === COPY ? "copy" : type === BUILD_RECORD ? "build-record" : "parts-list", statements = await from.statements(signer.repository, image, type);
    if (statements.length === 0) return no(missing);
    const out = await from.compare(await from.image(name, image), statements, ["--repo", `${ORGANISATION}/${signer.repository}`,
      "--cert-identity-regex", identityOf(signer, versions), "--source-ref", "refs/heads/main", "--deny-self-hosted-runners", "--predicate-type", type, "--format", "json"]);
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
