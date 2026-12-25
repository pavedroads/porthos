import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { folder } from "../../shared/test/folder.ts";
import { bring, layersOf, manifestOf, movedTo } from "../image.ts";
import { writeImage } from "../test-image.ts";

const TYPE = "application/vnd.oci.image.manifest.v1+json";

/** A registry with one image in it, called pavedroads/refunds:v1.0.0. `change` may answer something else for a digest. It wants a pass, like the real one. */
async function registry(t: TestContext, change: Record<string, string> = {}): Promise<{ address: string; image: string; layer: string; files: string }> {
  const files = folder(t);
  writeImage(files);
  const image = JSON.parse(readFileSync(join(files, "index.json"), "utf8")).manifests[0].digest as string, layer = JSON.parse(readFileSync(join(files, "blobs/sha256", image.slice(7)), "utf8")).layers[0].digest as string;
  const it = createServer((request, response) => {
    const [, kind, name = ""] = request.url!.match(/^\/v2\/pavedroads\/refunds\/(manifests|blobs)\/(.+)$/) ?? [], digest = name === "v1.0.0" ? image : name;
    if (request.url!.startsWith("/token")) return void response.end('{"token":"for-everybody"}');
    if (!request.headers.authorization) return void response.writeHead(401, { "www-authenticate": `Bearer realm="http://${request.headers.host}/token",service="here"` }).end();
    const text = change[digest === image ? "image" : digest === layer ? "layer" : ""] ?? (kind && /^sha256:[0-9a-f]{64}$/.test(digest) && existsSync(join(files, "blobs/sha256", digest.slice(7))) ? readFileSync(join(files, "blobs/sha256", digest.slice(7))) : undefined);
    if (text === undefined) return void response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPE }).end(text);
  });
  await new Promise<void>(done => { it.listen(0, "127.0.0.1", done); });
  t.after(() => it.close());
  return { address: `http://127.0.0.1:${(it.address() as AddressInfo).port}`, image, layer, files };
}

test("an image is fetched whole, file for file", async t => {
  const { address, image, files } = await registry(t), here = folder(t), blobs = join(here, "blobs/sha256");
  const { layers } = await bring("pavedroads/refunds", image, here, address);
  assert.deepEqual(readdirSync(blobs).sort(), readdirSync(join(files, "blobs/sha256")).sort());
  for (const file of readdirSync(blobs)) assert.ok(readFileSync(join(blobs, file)).equals(readFileSync(join(files, "blobs/sha256", file))));
  assert.deepEqual(layers, await layersOf("pavedroads/refunds", image, address));
});

test("a registry that sends something else is not believed", async t => {
  const first = await registry(t, { image: '{"schemaVersion":2}' });
  await assert.rejects(bring("pavedroads/refunds", first.image, folder(t), first.address), /something else/);
  const second = await registry(t, { layer: "short" });
  await assert.rejects(bring("pavedroads/refunds", second.image, folder(t), second.address), /something else/);
  const third = await registry(t, { layer: "x".repeat(100_000) });
  await assert.rejects(bring("pavedroads/refunds", third.image, folder(t), third.address), /more than the image names/);
});

test("a name that leads to another image is noticed", async t => {
  const { address, image } = await registry(t), other = `sha256:${"b".repeat(64)}`;
  assert.equal(await movedTo("pavedroads/refunds", "v1.0.0", image, address), null);
  assert.equal(await movedTo("pavedroads/refunds", "v1.0.0", other, address), image);
  await assert.rejects(movedTo("pavedroads/refunds", "v9.9.9", image, address), /404/);
});

test("an image that lies under another name is one thing, and a registry that does not answer is another", async t => {
  const { address, image } = await registry(t), other = `sha256:${"b".repeat(64)}`;
  assert.match((await manifestOf("pavedroads/refunds", image, address))!.toString(), /"layers"/);
  assert.equal(await manifestOf("pavedroads/refunds", other, address), undefined, "there is no such image under this name");
  let pass = 403;
  const strict = createServer((request, response) => {
    if (request.url!.startsWith("/token")) return void response.writeHead(pass).end();
    response.writeHead(401, { "www-authenticate": `Bearer realm="http://${request.headers.host}/token",service="here"` }).end();
  });
  await new Promise<void>(done => { strict.listen(0, "127.0.0.1", done); });
  t.after(() => strict.close());
  const ask = (): Promise<unknown> => manifestOf("pavedroads/product-api-refunds", image, `http://127.0.0.1:${(strict.address() as AddressInfo).port}`);
  assert.equal(await ask(), undefined, "the registry gives no pass for a name that nobody has");
  for (pass of [429, 500, 503]) await assert.rejects(ask(), new RegExp(`answers ${pass}`), "this says nothing about the image");
  await assert.rejects(manifestOf("pavedroads/refunds", image, "http://127.0.0.1:1"));
});
