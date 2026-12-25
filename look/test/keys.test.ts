// A key in an image is found wherever it lies, by the real scanner in its container.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { folder } from "../../shared/test/folder.ts";
import { keysOf } from "../open.ts";
import { keysAt } from "../see.ts";
import { falseKeys, testFiles, writeImage } from "../test-image.ts";

const docker = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0;

test("a key inside an image is found also where a scanner passes over it", { skip: docker || process.env["CI"] ? false : "no Docker here" }, async t => {
  const image = join(folder(t), "image"), places = ["app/tests/a.env", "app/a.test.env", "app/.env.example", "app/example/a.env", "app/README.md", "app/vendor/a.env", "usr/share/app/a.env", "usr/lib/app/a.env", "app/locale/a.env", "app/node_modules/x/a.env", "app/package-lock.json", "app/.git/config"];
  const same = falseKeys().hub, files = { ...testFiles(), ...Object.fromEntries(places.map(place => [place, `GITHUB_TOKEN=${falseKeys().hub}\n`])), "app/one.env": `A=${same}\n`, "app/two.json": `{"b": 1,\n "token": "${same}"}`, "app/aws.md": `${"AKIA"}IOSFODNN7EXAMPLE\n` };
  const layer = writeImage(image, files), keys = await keysAt(image, { layers: [`sha256:${layer}`], files: [layer] }, JSON.parse(await keysOf(image)));
  const at = (place: string) => keys.find(key => key.at.replace(/:\d+$/, "") === `/${place}`);
  assert.deepEqual(places.filter(place => !at(place)), [], "all are found");
  assert.ok(at("app/one.env")!.print && at("app/one.env")!.print === at("app/two.json")!.print, "one key in two files is one key");
  assert.equal(at("app/aws.md"), undefined, "the example from the documentation of AWS is no key");
  assert.ok(!JSON.stringify(keys).includes("ghp_"), "and no answer holds the key itself");
});
