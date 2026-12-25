// node look/test/make-images.ts <folder>: the files of our three test images, each in a folder of its own. test-images.yml makes images of them.
// `clean` has one package without a flaw. `old-flaw` has two old packages. `false-key` has a key that opens nothing, new each time, so that none stands in Git.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { testFiles } from "../test-image.ts";

const folder = process.argv[2] ?? "work/images", all = testFiles();
const pick = (...names: string[]): Record<string, string> => Object.fromEntries(Object.entries(all).filter(([name]) => names.some(one => name.startsWith(one))));
const own = { "app/package.json": JSON.stringify({ name: "porthos-test", version: "1.0.0", license: "MIT" }) };
const images: Record<string, Record<string, string>> = {
  clean: { ...own, "app/made.txt": `${new Date().toISOString()}\n` },
  "old-flaw": { ...own, ...pick("etc/", "var/", "app/node_modules") },
  "false-key": { ...own, ...pick("app/settings.env") },
};
for (const [image, files] of Object.entries(images)) for (const [name, text] of Object.entries(files)) {
  mkdirSync(dirname(join(folder, image, name)), { recursive: true });
  writeFileSync(join(folder, image, name), text);
}
