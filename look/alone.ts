// The first job alone, for whoever brings in a new image, such as `platform-images`: does it have a serious flaw that the one before did not have, or a key?
// node look/alone.ts <image> [<the one before>]     both as registry/name@sha256:…
// It needs Docker and nothing else: no right, no sign-in, no package. It signs nothing. What it says about an image that we don't run yet may be public.
// Ends with 0 when nothing speaks against it, with 1 when something does, and with 2 when it could not look.
import { chmodSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Flaw } from "../shared/answer.ts";
import { emptyLists, fetchLists } from "./open.ts";
import { type Seen, flawsInUse, scannersWork, see } from "./see.ts";

/** docker.io/library/nats:2.15.4@sha256:… is library/nats at registry-1.docker.io. The name behind the colon says nothing: the digest does. */
export function placeOf(image: string): { registry: string; repository: string; digest: string } {
  const [, host, repository, digest] = image.match(/^([a-z0-9.-]+\.[a-z]+)\/([a-z0-9._/-]+?)(?::[\w.-]+)?@(sha256:[0-9a-f]{64})$/) ?? [];
  if (!host || !repository || !digest) throw new Error("an image is written registry/name@sha256:… here");
  return { registry: `https://${host === "docker.io" ? "registry-1.docker.io" : host}`, repository, digest };
}

/** The flaws of the new one that count: attackers use it, or it is serious, and the one before did not have it. */
export const added = (now: Flaw[], before: Flaw[]): Flaw[] => now.filter(flaw => !before.some(one => one.id === flaw.id && one.package === flaw.package));

/** Looks at one image, and at the one before. Says 0, 1 or 2, as above. */
async function alone(work: string, lists: string, image: string, before?: string): Promise<number> {
  const inUse = await flawsInUse();
  await fetchLists(lists).catch(() => { throw new Error("the list of flaws does not come"); });
  if (!await scannersWork(join(work, "test"), lists).catch(() => false)) throw new Error("the scanners miss what stands in our test image");
  const look = async (which: string, folder: string): Promise<Seen> => {
    const seen = await see(placeOf(which), join(work, folder), lists, inUse, async () => []);
    if (typeof seen === "string") throw new Error(`${which} (${seen})`);
    return seen;
  };
  const now = await look(image, "now"), old = before ? await look(before, "before") : { flaws: [], more: 0, keys: [] }, more = added(now.flaws, old.flaws);
  console.log(`Looked at ${image}: ${now.flaws.length} serious flaws, ${more.length} of them new${before ? ` against ${before}` : ""}, and ${now.keys.length} keys.`);
  for (const flaw of more) console.log(`  ${flaw.id} in ${flaw.package} ${flaw.version}${flaw.attacked ? ", and attackers use it" : ""}${flaw.fix ? `. Fix: ${flaw.fix}` : ". No fix yet"}`);
  for (const key of now.keys) console.log(`  a key (${key.kind}) in ${key.at}`);
  // Without one before there is nothing to compare with: then only what would stop a release today counts, so a flaw that nobody can mend yet does not.
  return (before ? more.length > 0 : more.some(flaw => flaw.attacked || flaw.fix)) || now.keys.length > 0 ? 1 : 0;
}

if (import.meta.main) {
  const [image, before] = process.argv.slice(2), work = mkdtempSync(join(tmpdir(), "porthos-alone-")), lists = join(work, "lists");
  mkdirSync(lists);
  chmodSync(lists, 0o777); // the scanner writes here, and in its container it is nobody
  try {
    if (!image) throw new Error("no image was named");
    process.exitCode = await alone(work, lists, image, before);
  } catch (error) {
    console.log(`Not looked: ${(error as Error).message}. That does not mean that nothing is there.`);
    process.exitCode = 2;
  } finally {
    await emptyLists(lists).then(() => rmSync(work, { recursive: true }), () => console.log(`Please delete ${work} yourself: it holds the list of flaws.`));
  }
}
