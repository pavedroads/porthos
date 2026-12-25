// Signs a statement with the sign-in of this run, the same way as GitHub's own action, in a few lines that we can read.
// Nobody else's program runs in the job that can sign. And one step does it all, so a stranger can't see from the steps whether there was something to sign.
import { type KeyObject, X509Certificate, createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import { HERE, READY } from "../shared/names.ts";
import { type Call, runPass } from "./github.ts";

const CERTIFICATES = "https://fulcio.sigstore.dev/api/v2/signingCert", LOG = "https://rekor.sigstore.dev/api/v1/log/entries";
const PAYLOAD = "application/vnd.in-toto+json";

export type Statement = { name: string; digest: string; type: string; predicate: object };

/** What is really signed: the type and the text, each with its length, so that nobody can move the border between them. */
export const pae = (type: string, text: Buffer): Buffer => Buffer.concat([Buffer.from(`DSSEv1 ${Buffer.byteLength(type)} ${type} ${text.length} `), text]);

export const textOf = (what: Statement): string => JSON.stringify({
  _type: "https://in-toto.io/Statement/v1", subject: [{ name: what.name, digest: { sha256: what.digest.slice("sha256:".length) } }], predicateType: what.type, predicate: what.predicate,
});

async function post(address: string, body: object): Promise<any> {
  const answer = await fetch(address, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`${new URL(address).host} answers ${answer.status}`);
  return answer.json();
}

/** A certificate for a key that lives as long as this call. It names this repository, file, branch and run. */
async function certificate(key: KeyObject, publicKey: string, pass: string): Promise<X509Certificate> {
  const { sub } = JSON.parse(Buffer.from(pass.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub: string };
  const made = await post(CERTIFICATES, {
    credentials: { oidcIdentityToken: pass },
    publicKeyRequest: { publicKey: { algorithm: "ECDSA", content: publicKey }, proofOfPossession: sign("sha256", Buffer.from(sub), key).toString("base64") },
  });
  const chain = made.signedCertificateEmbeddedSct ?? made.signedCertificateDetachedSct;
  return new X509Certificate(chain.chain.certificates[0]);
}

/** A Sigstore bundle, as `gh attestation verify` reads it. */
export async function signStatement(what: Statement, pass = () => runPass("sigstore")): Promise<object> {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" }), pem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const cert = await certificate(privateKey, pem, await pass());
  const payload = Buffer.from(textOf(what)), bytes = pae(PAYLOAD, payload), signature = sign("sha256", bytes, privateKey);
  if (!verify("sha256", bytes, cert.publicKey, signature)) throw new Error("the certificate is for another key");
  const envelope = { payload: payload.toString("base64"), payloadType: PAYLOAD, signatures: [{ sig: signature.toString("base64") }] };
  // The public log says when it was signed. It keeps the digest of our statement, not its text.
  const log = await post(LOG, { apiVersion: "0.0.1", kind: "dsse", spec: { proposedContent: { envelope: JSON.stringify({ ...envelope, signatures: [{ ...envelope.signatures[0], keyid: "" }] }), verifiers: [Buffer.from(cert.toString()).toString("base64")] } } });
  const entry = Object.values(log)[0] as any, proof = entry.verification.inclusionProof, base64 = (hex: string): string => Buffer.from(hex, "hex").toString("base64");
  return {
    mediaType: "application/vnd.dev.sigstore.bundle.v0.3+json",
    verificationMaterial: {
      certificate: { rawBytes: cert.raw.toString("base64") },
      tlogEntries: [{
        logIndex: String(entry.logIndex), logId: { keyId: base64(entry.logID) }, kindVersion: { kind: "dsse", version: "0.0.1" }, integratedTime: String(entry.integratedTime),
        inclusionPromise: { signedEntryTimestamp: entry.verification.signedEntryTimestamp },
        inclusionProof: { logIndex: String(proof.logIndex), rootHash: base64(proof.rootHash), treeSize: String(proof.treeSize), hashes: proof.hashes.map(base64), checkpoint: { envelope: proof.checkpoint } },
        canonicalizedBody: entry.body,
      }],
    },
    dsseEnvelope: envelope,
  };
}

/** Hands the bundle to GitHub, with the token of this job. Gives back its number there. */
export async function publish(call: Call, bundle: object): Promise<number> {
  const made = await call("POST", `/repos/${HERE}/attestations`, { bundle });
  if (made.status !== 201) throw new Error(`GitHub does not take the signature: ${made.status}`);
  return made.json.id as number;
}

/** The numbers of every "ready" that GitHub keeps for this image, also of one that was never written down, because its run broke off. GitHub says a number only in the address of the file. */
export async function readyFor(call: Call, digest: string): Promise<number[]> {
  const there = await call("GET", `/repos/${HERE}/attestations/${digest}?per_page=100&predicate_type=${encodeURIComponent(READY)}`);
  if (there.status === 404) return [];
  if (there.status !== 200) throw new Error(`GitHub does not say which signatures there are: ${there.status}`);
  return (there.json.attestations as { bundle_url?: string }[]).map(one => {
    const number = Number(one.bundle_url?.match(/\/(\d+)\.json/)?.[1]);
    if (!number) throw new Error("GitHub does not say the number of a signature");
    return number;
  });
}

/** Takes one signature back by its number. Afterwards nobody who asks GitHub finds it. */
export async function takeBack(call: Call, number: number): Promise<void> {
  const gone = await call("DELETE", `/orgs/${HERE.split("/")[0]}/attestations/${number}`);
  if (![200, 204, 404].includes(gone.status)) throw new Error(`GitHub does not take the signature back: ${gone.status}`);
}

export const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");
