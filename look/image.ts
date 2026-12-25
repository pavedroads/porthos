// Brings an image into a folder, in the form that every scanner reads (OCI layout). It checks each file against its digest, and it unpacks nothing.
import { createHash } from "node:crypto";
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isDigest } from "../shared/names.ts";

const LISTS = ["application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json"];
const IMAGES = ["application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json"];
const MOST = 6 * 1024 ** 3; // all files of an image together: the machine at GitHub has room for that twice

type Part = { mediaType: string; digest: string; size: number; platform?: { os?: string; architecture?: string } };
/** `layers` are the unpacked ones, from the lowest to the highest, as the scanners name them. `files` are the same ones as they lie in the folder. */
export type Brought = { layers: string[]; files: string[]; config: Record<string, unknown> };

/** `repository` is the path in the registry, such as pavedroads/product-api-payments. */
export async function bring(repository: string, digest: string, folder: string, registry = "https://ghcr.io"): Promise<Brought> {
  const from = new Source(registry, repository);
  const top = await from.document(digest);
  let image = top, picked = digest;
  if (LISTS.includes(top.mediaType)) {
    const one = (top.manifests as Part[]).find(part => part.platform?.os === "linux" && part.platform.architecture === "amd64");
    if (!one) throw new Error("the image has nothing for linux/amd64");
    picked = one.digest;
    image = await from.document(picked);
  }
  if (!IMAGES.includes(image.mediaType) || !Array.isArray(image.layers)) throw new Error("this is not an image");
  const parts = [image.config, ...image.layers] as Part[];
  if (parts.length > 200 || parts.some(part => !isDigest(part.digest) || !Number.isInteger(part.size) || part.size < 0) || parts.reduce((sum, part) => sum + part.size, 0) > MOST) throw new Error("the image is too large");
  mkdirSync(join(folder, "blobs/sha256"), { recursive: true });
  const at = (part: string): string => join(folder, "blobs/sha256", part.slice("sha256:".length));
  for (const part of parts) await from.save(part, at(part.digest));
  writeFileSync(at(picked), image.bytes);
  writeFileSync(join(folder, "oci-layout"), '{"imageLayoutVersion":"1.0.0"}');
  writeFileSync(join(folder, "index.json"), JSON.stringify({ schemaVersion: 2, mediaType: LISTS[0], manifests: [{ mediaType: image.mediaType, digest: picked, size: image.bytes.length }] }));
  const config = await from.document(image.config.digest, "blobs");
  if (!Array.isArray(config.rootfs?.diff_ids)) throw new Error("the image does not say what its layers are");
  return { layers: config.rootfs.diff_ids, files: (image.layers as Part[]).map(part => part.digest.slice("sha256:".length)), config };
}

/** Only the names of the unpacked layers, to tell the base from what a team put on top. */
export async function layersOf(repository: string, digest: string, registry = "https://ghcr.io"): Promise<string[]> {
  const from = new Source(registry, repository);
  let image = await from.document(digest);
  if (LISTS.includes(image.mediaType)) image = await from.document((image.manifests as Part[]).find(part => part.platform?.os === "linux" && part.platform.architecture === "amd64")!.digest);
  return (await from.document(image.config.digest, "blobs")).rootfs.diff_ids;
}

/** The registry has no such image, or nothing at all under this name. That is an answer, and a registry that can't be reached is none. */
class NotThere extends Error {}

/** The list that names all files of an image. Its checksum is the digest, and this is what a proof is about. Nothing when no such image lies under this name. */
export async function manifestOf(repository: string, digest: string, registry = "https://ghcr.io"): Promise<Buffer | undefined> {
  try { return (await new Source(registry, repository).document(digest)).bytes; } catch (error) { if (error instanceof NotThere) return undefined; throw error; }
}

/** Every version has its own name in the registry, and it should lead to one image for good. Gives back the other image when it doesn't. */
export async function movedTo(repository: string, version: string, digest: string, registry = "https://ghcr.io"): Promise<string | null> {
  const answer = await new Source(registry, repository).ask(`manifests/${version}`), there = `sha256:${createHash("sha256").update(Buffer.from(await answer.arrayBuffer())).digest("hex")}`;
  return there === digest ? null : there;
}

class Source {
  readonly registry: string;
  readonly repository: string;
  pass: string | undefined;
  constructor(registry: string, repository: string) { this.registry = registry; this.repository = repository; }

  async ask(path: string): Promise<Response> {
    for (let again = false; ; again = true) {
      const answer = await fetch(`${this.registry}/v2/${this.repository}/${path}`, { headers: { accept: [...LISTS, ...IMAGES].join(", "), ...(this.pass ? { authorization: `Bearer ${this.pass}` } : {}) }, signal: AbortSignal.timeout(600_000) });
      if (answer.ok) return answer;
      await answer.arrayBuffer();
      // The registry says where everybody gets a pass for reading. We send it nothing but the name of the image.
      const says = answer.headers.get("www-authenticate") ?? "", [where, service] = ["realm", "service"].map(word => says.match(new RegExp(`${word}="([^"]+)"`))?.[1]);
      if (answer.status !== 401 || again || !where) throw new (answer.status === 404 ? NotThere : Error)(`the registry answers ${answer.status}`);
      const token = await fetch(`${where}?${new URLSearchParams({ ...(service ? { service } : {}), scope: `repository:${this.repository}:pull` })}`, { signal: AbortSignal.timeout(30_000) });
      if (!token.ok) throw new (token.status === 403 ? NotThere : Error)(`the registry answers ${token.status}`); // 403 is what GitHub answers for a name that nobody has (tried on 25 December 2026)
      const pass = await token.json() as { token?: string; access_token?: string };
      this.pass = pass.token ?? pass.access_token;
    }
  }

  async document(digest: string, kind = "manifests"): Promise<any> {
    if (!isDigest(digest)) throw new Error("this is not a digest");
    const bytes = Buffer.from(await (await this.ask(`${kind}/${digest}`)).arrayBuffer());
    if (`sha256:${createHash("sha256").update(bytes).digest("hex")}` !== digest) throw new Error("the registry sent something else");
    const json = JSON.parse(bytes.toString("utf8"));
    return { ...json, mediaType: json.mediaType ?? (json.manifests ? LISTS[0] : IMAGES[0]), bytes };
  }

  async save(part: Part, file: string): Promise<void> {
    const answer = await this.ask(`blobs/${part.digest}`), hash = createHash("sha256");
    let size = 0;
    await pipeline(Readable.fromWeb(answer.body as any), async function* (pieces: AsyncIterable<Uint8Array>) {
      for await (const piece of pieces) {
        size += piece.length;
        if (size > part.size) throw new Error("the registry sent more than the image names");
        hash.update(piece);
        yield piece;
      }
    }, createWriteStream(file));
    if (`sha256:${hash.digest("hex")}` !== part.digest) throw new Error("the registry sent something else");
  }
}
