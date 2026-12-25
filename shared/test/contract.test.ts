// What we share with others is written once, in `specs`. Our own readers have no package, because one of our two jobs may sign. So here they are held against the contract.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { wrongWith } from "@pavedroads/specs/evidence";
import { handbook, plain, site, statements, tools } from "@pavedroads/specs/words";
import { World, answer, digest, flaw } from "../../say/test/play.ts";
import { HANDBOOK, handbookIn } from "../handbook.ts";
import { readLists } from "../lists.ts";
import { folder } from "./folder.ts";
import { BUILD_RECORD, COPY, PARTS_LIST, READY, signerOf } from "../names.ts";

const image = digest("a");

test("what Porthos signs fits the contract", async () => {
  const world = new World(), old = flaw({ since: "2026-11-01" });
  await world.say([answer("payouts", image, { flaws: [old] })]);
  world.lists = { ...world.lists, exceptions: [{ rule: "SEC-04", app: "payouts", ends: "2027-01-20", record: "E-12" }] };
  await world.say([answer("payouts", image, { flaws: [old] })], undefined, { exception: { record: "E-12", finding: 1 } });
  const [signed] = [...world.signatures.values()] as { name: string; digest: string; type: string; predicate: { exceptions: string[] } }[];
  assert.deepEqual(signed!.predicate.exceptions, ["E-12"]);
  const said = { _type: "https://in-toto.io/Statement/v1", subject: [{ name: signed!.name, digest: { sha256: signed!.digest.slice(7) } }], predicateType: signed!.type, predicate: signed!.predicate };
  assert.deepEqual(wrongWith(said, { statement: "ready", digest: image, deciding: true, now: new Date("2026-12-27T05:59:00Z") }), []);
  assert.notDeepEqual(wrongWith(said, { statement: "ready", digest: image, deciding: true, now: new Date("2026-12-27T06:01:00Z") }), [], "49 hours on it counts no more");
});

test("the names of the statements are those of the contract", () => {
  assert.equal(READY, statements.ready);
  assert.equal(COPY, statements.copy);
  assert.deepEqual([BUILD_RECORD, PARTS_LIST].filter(type => !(Object.values(statements) as string[]).includes(type)), []);
  for (const name of [...tools, ...plain]) assert.notEqual(signerOf(name)?.kind, "app", `${name} is no app`);
});

test("a finding leads to the page of the handbook that opens today, and nobody has to think of Porthos when it moves", async t => {
  const contract = fileURLToPath(new URL(".", import.meta.resolve("@pavedroads/specs/words"))), moved = folder(t), text = readFileSync(join(contract, "words.js"), "utf8");
  assert.equal(handbookIn(contract), handbook, "the word of the contract, as Pave and the alarms read it");
  // What the comment beside the word asks for on the day on which our own name opens.
  writeFileSync(join(moved, "words.js"), text.replace(`export const handbook = '${handbook}'`, "export const handbook = site"));
  assert.equal(handbookIn(moved), site);
  for (const wrong of ["", "export const handbook = 'http://example.com'", "export const handbook = 'https://example.com/](x)'", "export const handbook = handbook", "export const handbook = run()"]) {
    writeFileSync(join(moved, "words.js"), wrong);
    assert.equal(handbookIn(moved), HANDBOOK, wrong);
  }
  assert.equal(handbookIn(join(moved, "nothing-here")), HANDBOOK, "without the contract the last address that we knew");
  const world = new World(), one = answer("payouts", image, { flaws: [flaw({ since: "2026-11-01" })] });
  await world.say([one]);
  assert.match(world.findings()[0]!.body, /What to do: https:\/\/pavedroads\.github\.io\/handbook\/rules\/sec-04\//);
  world.handbook = handbookIn(contract).replace(handbook, site);
  await world.say([one]);
  assert.match(world.findings()[0]!.body, /What to do: https:\/\/pavedroads\.dev\/rules\/sec-04\//, "the next look writes the new address into the findings that are there");
});

test("our readers read the lists of the example company", t => {
  const company = fileURLToPath(new URL("company", import.meta.resolve("@pavedroads/specs/package.json"))), guardrails = join(folder(t), "guardrails");
  cpSync(join(company, "guardrails"), guardrails, { recursive: true });
  const card = readFileSync(join(guardrails, "rules/sec-04.yaml"), "utf8");
  for (let n = 1; n <= 10; n++) if (![3, 4].includes(n)) writeFileSync(join(guardrails, `rules/sec-${String(n).padStart(2, "0")}.yaml`), card.replace("name: sec-04", `name: sec-${String(n).padStart(2, "0")}`).replace(/^limits:.*\n/m, ""));
  const lists = readLists(guardrails, join(company, "images"));
  assert.deepEqual(lists.versions, { app: ["v1.0.0"], tool: ["v1.0.0"] });
  assert.deepEqual(lists.blocked, ["sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"]);
  assert.deepEqual(lists.days, { serious: 14, attacked: 0 });
  assert.equal(lists.rules["SEC-04"], 3);
  assert.deepEqual(lists.exceptions, [{ rule: "SEC-04", app: "payouts", ends: "2027-04-03", record: "E-12" }]);
  assert.equal(lists.cards.get("node-26")!.ends, "2027-09");
});
