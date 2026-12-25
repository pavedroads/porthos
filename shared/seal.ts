// Strangers can fetch everything that one job hands to the next. So the first job locks its answer with a key that the second job made for this one run,
// and that never leaves the second job. Every locked answer has the same length: a long one would say that something was found.
import { type KeyObject, createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";

const ROOM = 128 * 1024, HEAD = Buffer.from("302a300506032b656e032100", "hex"); // what stands before the 32 bytes of an X25519 key in DER
export const LENGTH = 32 + 12 + ROOM + 16;

/** `open` stays in the job that made it, `lock` goes to whoever answers. */
export function makeKey(): { open: string; lock: string } {
  const { privateKey, publicKey } = generateKeyPairSync("x25519");
  return { open: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"), lock: raw(publicKey).toString("base64") };
}

const raw = (key: KeyObject): Buffer => key.export({ type: "spki", format: "der" }).subarray(HEAD.length);
const publicKey = (bytes: Buffer): KeyObject => {
  if (bytes.length !== 32) throw new Error("this is not a key of ours");
  return createPublicKey({ key: Buffer.concat([HEAD, bytes]), type: "spki", format: "der" });
};
const agree = (mine: KeyObject, theirs: KeyObject, first: Buffer, second: Buffer): Buffer =>
  Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: mine, publicKey: theirs }), Buffer.concat([first, second]), "porthos answer", 32));

/** `about` says which run and which image. It is not hidden, but the lock opens only for the same words. */
export function seal(text: string, lock: string, about: string): Buffer {
  const answer = Buffer.from(text), to = Buffer.from(lock, "base64"), once = generateKeyPairSync("x25519"), from = raw(once.publicKey), iv = randomBytes(12);
  if (answer.length > ROOM - 4) throw new Error("the answer is too long");
  const padded = Buffer.alloc(ROOM);
  padded.writeUInt32BE(answer.length);
  answer.copy(padded, 4);
  const cipher = createCipheriv("aes-256-gcm", agree(once.privateKey, publicKey(to), from, to), iv).setAAD(Buffer.from(about));
  return Buffer.concat([from, iv, cipher.update(padded), cipher.final(), cipher.getAuthTag()]);
}

export function unseal(sealed: Buffer, open: string, about: string): string {
  if (sealed.length !== LENGTH) throw new Error("the answer has a wrong length");
  const key = createPrivateKey({ key: Buffer.from(open, "base64"), type: "pkcs8", format: "der" }), from = sealed.subarray(0, 32);
  const decipher = createDecipheriv("aes-256-gcm", agree(key, publicKey(from), from, raw(createPublicKey(key))), sealed.subarray(32, 44)).setAAD(Buffer.from(about)).setAuthTag(sealed.subarray(-16));
  const padded = Buffer.concat([decipher.update(sealed.subarray(44, -16)), decipher.final()]), length = padded.readUInt32BE();
  if (length > ROOM - 4) throw new Error("the answer has a wrong length");
  return padded.subarray(4, 4 + length).toString("utf8");
}
