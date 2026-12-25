// Every round begins with an image that we make on the spot: two old packages with known flaws, and false keys in three places. A scanner that misses one of them says nothing about others.
// The key is new each time and opens nothing. It is made here, so no key stands in Git.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The two other files with keys lie where a scanner likes to pass over them. */
export const MUST_FIND = { flaws: ["CVE-2019-10744", "CVE-2024-9143"], keys: ["/app/settings.env", "/app/tests/settings.env", "/app/node_modules/pay/config.json"] };

const sha256 = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

/** One file in a tar archive. */
function entry(name: string, text: string): Buffer {
  const body = Buffer.from(text), head = Buffer.alloc(512);
  const put = (value: string, at: number): void => { head.write(value, at, "latin1"); };
  put(name, 0); put("0000644\0", 100); put("0000000\0", 108); put("0000000\0", 116);
  put(body.length.toString(8).padStart(11, "0") + "\0", 124); put("00000000000\0", 136); put("        ", 148); put("0", 156); put("ustar\0" + "00", 257);
  put(head.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, "0") + "\0 ", 148);
  return Buffer.concat([head, body, Buffer.alloc((512 - body.length % 512) % 512)]);
}
export const tar = (files: Record<string, string>): Buffer => Buffer.concat([...Object.entries(files).map(([name, text]) => entry(name, text)), Buffer.alloc(1024)]);

const letters = (many: number, from: string): string => [...randomBytes(many)].map(byte => from[byte % from.length]).join("");
export function falseKeys(): { cloud: string; hub: string } {
  const small = "abcdefghijklmnopqrstuvwxyz", large = small.toUpperCase(), figures = "0123456789";
  return { cloud: "AKIA" + letters(16, large + "234567"), hub: "ghp" + "_" + letters(36, small + large + figures) };
}

export const testFiles = (keys = falseKeys()): Record<string, string> => ({
  "etc/os-release": 'NAME="Debian GNU/Linux"\nID=debian\nVERSION_ID="11"\nVERSION="11 (bullseye)"\n',
  "etc/debian_version": "11.10\n",
  "var/lib/dpkg/status": "Package: libssl1.1\nStatus: install ok installed\nInstalled-Size: 4128\nMaintainer: nobody\nArchitecture: amd64\nSource: openssl\nVersion: 1.1.1w-0+deb11u1\nDescription: old on purpose\n\n",
  "app/node_modules/lodash/package.json": JSON.stringify({ name: "lodash", version: "4.17.4", license: "MIT" }),
  "app/settings.env": `AWS_ACCESS_KEY_ID=${keys.cloud}\nGITHUB_TOKEN=${keys.hub}\n`,
  "app/tests/settings.env": `GITHUB_TOKEN=${falseKeys().hub}\n`,
  "app/node_modules/pay/config.json": JSON.stringify({ token: falseKeys().hub }),
});

/** Writes an image with one layer into a folder (OCI layout). Gives back the name of the layer there. */
export function writeImage(folder: string, files = testFiles()): string {
  const blobs = join(folder, "blobs/sha256");
  mkdirSync(blobs, { recursive: true });
  const put = (data: Buffer): { digest: string; size: number } => {
    writeFileSync(join(blobs, sha256(data)), data);
    return { digest: `sha256:${sha256(data)}`, size: data.length };
  };
  const layer = put(tar(files));
  const config = put(Buffer.from(JSON.stringify({ architecture: "amd64", os: "linux", config: {}, rootfs: { type: "layers", diff_ids: [layer.digest] } })));
  const image = put(Buffer.from(JSON.stringify({
    schemaVersion: 2, mediaType: "application/vnd.oci.image.manifest.v1+json",
    config: { mediaType: "application/vnd.oci.image.config.v1+json", ...config }, layers: [{ mediaType: "application/vnd.oci.image.layer.v1.tar", ...layer }],
  })));
  writeFileSync(join(folder, "oci-layout"), '{"imageLayoutVersion":"1.0.0"}');
  writeFileSync(join(folder, "index.json"), JSON.stringify({ schemaVersion: 2, manifests: [{ mediaType: "application/vnd.oci.image.manifest.v1+json", ...image }] }));
  return layer.digest.slice("sha256:".length);
}
