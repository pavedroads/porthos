// First the proofs, then the look: is this image really ours? Nothing of it is opened before that is clear.
// Only a real answer is a no: GitHub has no such statement, or has one that does not fit. When something can't be reached, nobody has looked, and that is an error here.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Why } from "../shared/answer.ts";
import type { Lists } from "../shared/lists.ts";
import { BUILD_RECORD, COPY, NUMBER, ORGANISATION, isDigest } from "../shared/names.ts";
import { type Signer, identityOf, signersOf } from "../shared/signers.ts";
import { manifestOf } from "./image.ts";

/** One checked signature, as `gh attestation verify --format json` prints it. */
type Checked = { verificationResult: { signature: { certificate: Record<string, string> }; statement: { subject: { name: string; digest: Record<string, string> }[]; predicate: any } } };
/** `under`: the name under which our registry keeps the image, when every proof fits. */
export type Proof = { why: Why; under: string | null; build: string | null; base: { name: string; digest: string } | null };

/** Where the proofs come from. Each of the four throws when it can't be sure. */
export type Sources = {
  /** The statements of one type that GitHub keeps for this digest with this repository. An empty list is an answer. */
  statements(repository: string, digest: string, type: string): Promise<object[]>;
  /** The number of this repository at GitHub, by its name of today or by one from before. Nothing when nobody has this name. */
  number(repository: string): Promise<string | undefined>;
  /** What the registry says the image is made of, byte for byte. The digest is its checksum. Nothing when no such image lies under this name. */
  image(under: string, digest: string): Promise<Buffer | undefined>;
  /** GitHub's own command compares them, without a network. Gives back what it printed, or nothing when no statement fits. */
  compare(image: Buffer, statements: object[], args: string[]): Promise<string | undefined>;
};

/** Asks GitHub three times. "There is none" (404) is an answer, and gives back nothing. Anything else is no answer. `whole` gives back what we want to know, when all of it came. */
async function answerOf<T>(path: string, whole: (json: any) => T | undefined, api: string, wait: number): Promise<T | undefined> {
  for (let tries = 1; ; tries++) {
    const answer = await fetch(`${api}/repos/${ORGANISATION}/${path}`, {
      headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(process.env["GH_TOKEN"] ? { authorization: `Bearer ${process.env["GH_TOKEN"]}` } : {}) }, signal: AbortSignal.timeout(60_000),
    }).catch(() => undefined);
    if (answer?.status === 404) return undefined;
    const found = answer?.ok ? await answer.json().then(whole).catch(() => undefined) : undefined;
    if (found !== undefined) return found;
    if (tries === 3) throw new Error("GitHub does not say what we need to know");
    await sleep(wait * tries);
  }
}
const GITHUB = "https://api.github.com", WAIT = 5_000;
export const statementsAt = async (repository: string, digest: string, type: string, api = GITHUB, wait = WAIT): Promise<object[]> =>
  await answerOf(`${repository}/attestations/${digest}?per_page=100&predicate_type=${encodeURIComponent(type)}`, ({ attestations }: { attestations: { bundle?: object | null }[] }) => attestations.every(one => one.bundle) ? attestations.map(one => one.bundle!) : undefined, api, wait) ?? [];
export const numberAt = (repository: string, api = GITHUB, wait = WAIT): Promise<string | undefined> => answerOf(repository, ({ id }) => Number.isInteger(id) ? String(id) : undefined, api, wait);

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

export const REAL: Sources = { statements: statementsAt, number: numberAt, image: (under, digest) => manifestOf(`${ORGANISATION}/${under}`, digest), compare };

export async function checkProofs(name: string, image: string, lists: Lists, from: Sources = REAL, repository?: string): Promise<Proof> {
  const no = (why: Why): Proof => ({ why, under: null, build: null, base: null }), signers = signersOf(name, lists.homes, repository), proof = no(null);
  if (signers.length === 0 || !isDigest(image)) return no("name");
  let about: Buffer | undefined, number: string | undefined;
  for (const type of signers[0]!.types) {
    const missing: Why = type === COPY ? "copy" : type === BUILD_RECORD ? "build-record" : "parts-list";
    // For GitHub all names of a repository are one. But between the line in `org` and the new name at GitHub lies a minute, and then only the old one gives an answer.
    const statements = (await Promise.all(signers.map(signer => from.statements(signer.repository, image, type)))).flat();
    if (statements.length === 0) return no(missing);
    for (const { under } of signers) if (!about) { about = await from.image(under, image); proof.under = under; }
    if (!about) throw new Error("our registry has no such image");
    for (const { repository } of signers) number ??= await from.number(repository);
    if (!number) throw new Error("GitHub has no such repository");
    // A build that runs while the name changes pushes the image under the old one and signs with the new one. So each statement may say one of the two, wherever the image lies.
    let says: Partial<Proof> | undefined;
    for (const signer of signers) says ??= await whatFits(type, signer, number, name, image, about, statements, lists, from);
    if (!says) return no(missing);
    Object.assign(proof, says);
  }
  return proof;
}

/** What the statements of one type say about this image, when this signer made one of them. `number`: of the repository in which it was built. Nothing when none fits. */
async function whatFits(type: string, signer: Signer, number: string, name: string, image: string, about: Buffer, statements: object[], { versions }: Lists, from: Sources): Promise<Partial<Proof> | undefined> {
  const out = await from.compare(about, statements, ["--repo", `${ORGANISATION}/${signer.repository}`,
    "--cert-identity-regex", identityOf(signer, signer.kind === "app" ? versions.app : versions.tool), "--source-ref", "refs/heads/main", "--deny-self-hosted-runners", "--predicate-type", type, "--format", "json"]);
  if (out === undefined) return undefined;
  // The numbers of the organisation and of the repository, and the digest, once more by ourselves. The command has no switch for the first two: with them nobody counts who took a name of ours later. The digest is what everything hangs on.
  const good = (JSON.parse(out) as Checked[]).map(one => one.verificationResult).filter(({ signature: { certificate }, statement }) =>
    certificate["sourceRepositoryOwnerIdentifier"] === NUMBER && certificate["sourceRepositoryIdentifier"] === number && statement.subject.some(({ digest }) => `sha256:${digest["sha256"]}` === image));
  if (type === COPY) return good.some(one => `images/${one.statement.predicate?.name}` === name) ? { base: { name: name.slice("images/".length), digest: image } } : undefined;
  if (type === BUILD_RECORD) {
    const build = good.map(one => one.signature.certificate["subjectAlternativeName"]?.match(/@refs\/tags\/(v\d+\.\d+\.\d+)$/)?.[1]).find(Boolean);
    return build ? { build } : good.length > 0 && signer.kind === "test" ? {} : undefined;
  }
  const base = good.map(one => baseIn(one.statement.predicate)).find(found => found !== undefined);
  return base && { base };
}

/** The base, as our shared build writes it into the parts list that it signs. */
function baseIn(list: any): { name: string; digest: string } | undefined {
  const part = list?.packages?.find((one: any) => one.SPDXID === "SPDXRef-Base");
  const name = String(part?.name ?? "").match(/^ghcr\.io\/pavedroads\/images\/([a-z0-9][a-z0-9.-]{0,39})$/)?.[1];
  const digest = `sha256:${part?.checksums?.find((one: any) => one.algorithm === "SHA256")?.checksumValue}`;
  return name && isDigest(digest) ? { name, digest } : undefined;
}
