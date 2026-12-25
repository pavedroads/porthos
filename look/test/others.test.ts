import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type Answer, type Why, nothing } from "../../shared/answer.ts";
import { folder } from "../../shared/test/folder.ts";
import { isInAlready, lookAtOne, lookAtOthers } from "../others.ts";

const image = `sha256:${"a".repeat(64)}`, all = ["quay.io/x/one:1", "quay.io/x/two:2", "quay.io/x/three:3"].map(name => ({ name, image, files: ["lib.sh"] })), later = () => Date.now() + 60_000;
/** Answers for each image what stands in `says`, one word for each time that somebody asks. */
const play = (says: Record<string, Why[]>, order: string[] = []) => async ({ name }: { name: string }, at: string): Promise<Answer> => {
  assert.ok(existsSync(at) && !existsSync(join(at, "left")), "every image has an empty folder");
  writeFileSync(join(at, "left"), "of the one before");
  order.push(name);
  const why = says[name]?.shift() ?? null;
  return nothing({ name, image }, why ? "not-looked" : "looked", why);
};
const why = (answers: Answer[]): Why[] => answers.map(one => one.why);

test("a registry that does not answer is asked once more, after all the others", async t => {
  const order: string[] = [];
  assert.deepEqual(why(await lookAtOthers(all, folder(t), "lists", new Set(), later(), play({ "quay.io/x/one:1": ["cannot-fetch"] }, order))), [null, null, null]);
  assert.deepEqual(order, ["quay.io/x/one:1", "quay.io/x/two:2", "quay.io/x/three:3", "quay.io/x/one:1"]);
});

test("An image that nobody can read", async t => {
  const says: Record<string, Why[]> = { "quay.io/x/one:1": ["cannot-fetch", "cannot-fetch"], "quay.io/x/two:2": ["cannot-read"] };
  assert.deepEqual(why(await lookAtOthers(all, folder(t), "lists", new Set(), later(), play(says))), ["cannot-fetch", "cannot-read", null], "and the others are looked at all the same");
  assert.deepEqual(why(await lookAtOthers(all, folder(t), "lists", new Set(), Date.now() - 1, play({}))), ["broken", "broken", "broken"], "when the time is over, nothing counts as looked at");
});

test("An image that nobody can read: the scanner is silent, and that is not the same as clean", async () => {
  const asked: string[] = [], built = (hours: number) => ({ descriptor: { db: { status: { built: new Date(Date.now() - hours * 3_600_000).toISOString() } } } });
  const see = (report: object | string, parts: object = {}, fetched = true) => lookAtOne(all[0]!, "folder", "lists", new Set(["CVE-2026-1234"]), {
    bring: async (repository, digest, _, registry) => { asked.push(`${registry} ${repository} ${digest === image}`); if (!fetched) throw new Error("503"); return { layers: [], files: [], config: {} }; },
    flawsOf: async () => typeof report === "string" ? report : JSON.stringify(report), partsOf: async () => JSON.stringify(parts),
  });
  const clean = { matches: [], ...built(5) }, match = { vulnerability: { id: "CVE-2026-1234", severity: "Low", fix: { state: "fixed", versions: ["1.26.12", "1.27.5"] } }, artifact: { name: "stdlib", version: "go1.27.4" } };
  assert.equal((await see(clean)).why, "cannot-read", "no flaw, and no package either");
  assert.equal((await see(clean, { components: [{ type: "file" }] })).why, "cannot-read", "one file without a name is nothing that the scanner knows");
  assert.equal((await see(clean, { components: [{ type: "library" }] })).state, "looked");
  assert.equal((await see("broken off")).why, "cannot-read");
  assert.equal((await see({ matches: [match], ...built(72) })).why, "list-too-old");
  assert.equal((await see(clean, {}, false)).why, "cannot-fetch");
  const old = { vulnerability: { ...match.vulnerability, id: "CVE-2022-1", severity: "High", fix: { state: "fixed", versions: ["1.11.7"], available: [{ date: "2022-04-21" }] } }, artifact: { name: "istio.io/istio", version: "v0.0.0-20260605182440-f18fd540c0e8" } };
  const { flaws, state, build, base, keys } = await see({ matches: [match, old], ...built(5) });
  assert.deepEqual([state, build, base, keys], ["looked", null, null, []], "no proof of ours, and no look for keys");
  assert.deepEqual(flaws.map(({ id, fix, attacked }) => [id, fix, attacked]), [["CVE-2026-1234", "1.27.5", true]], "and none that is mended in the commit that is there");
  assert.deepEqual([...new Set(asked)], ["https://quay.io x/one true"], "at the registry of its maker, and by its digest");
});

test("a fix from before the day of a commit is in that commit already", () => {
  const version = "v0.0.0-20260605182440-f18fd540c0e8";
  assert.deepEqual(["2022-04-21", "2026-06-04", "2026-06-05", "2026-12-01", null].map(since => isInAlready({ version, since })), [true, true, false, false, false]);
  assert.equal(isInAlready({ version: "v1.2.4-0.20260605182440-f18fd540c0e8", since: "2022-04-21" }), true);
  for (const plain of ["go1.27.4", "v0.63.0", "1.1.1w-0+deb11u1", "2026.12.25"]) assert.equal(isInAlready({ version: plain, since: "2001-01-01" }), false, plain);
});
