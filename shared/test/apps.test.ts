import assert from "node:assert/strict";
import { test } from "node:test";
import { calledNow, named, namesOf, readHomes } from "../apps.ts";
import { signersOf } from "../signers.ts";

const list = `# Every repository, and the one team that answers for it.
.github: platform
deployments: platform      # only Pave writes here
pave: platform
porthos-results: {team: security, visibility: private}

app-api-payments: {team: checkout, was: payments}   # was: another name
app-web-loyalty: merchants
ledger: settlement
app-api-refunds:
  team: checkout
  was: "refunds"
"app-job-old": {was: old, team: checkout, retired: 2027-03-01}
team-checkout: checkout
`;

test("the list of `org` says which repository an app has, and what it was called before", () => {
  const homes = readHomes(list);
  assert.deepEqual([...homes], [
    ["payments", { repository: "app-api-payments", was: "payments" }], ["loyalty", { repository: "app-web-loyalty" }], ["ledger", { repository: "ledger" }],
    ["refunds", { repository: "app-api-refunds", was: "refunds" }], ["old", { repository: "app-job-old", was: "old" }],
  ], "and whatever is no app is left out");
  assert.deepEqual([...homes.values()].map(namesOf), [["app-api-payments", "payments"], ["app-web-loyalty"], ["ledger"], ["app-api-refunds", "refunds"], ["app-job-old", "old"]]);
  assert.deepEqual(["payments", "app-api-payments", "ledger", "app-web-loyalty", "pave", ".github", "team-checkout", "app-api-pave"].map(name => calledNow(homes, name, [name])),
    ["app-api-payments", "app-api-payments", "ledger", "app-web-loyalty", "pave", ".github", "team-checkout", "app-api-pave"]);
  assert.deepEqual(["payments", "app-api-payments", "images/node-26", "pave", "app-api-pave"].map(named), ["payments", "payments", "images/node-26", "pave", "app-api-pave"]);
});

test("one line can be written in many ways, and all of them say the same", () => {
  const line = "app-api-payments: {team: checkout, was: payments}", all = (one: string): string => `pave: platform\n${one}\nledger: settlement\n`, plain = [...readHomes(all(line))];
  assert.deepEqual(plain, [["payments", { repository: "app-api-payments", was: "payments" }], ["ledger", { repository: "ledger" }]]);
  for (const one of [
    `"app-api-payments": {team: checkout, was: payments}`, "'app-api-payments': {team: checkout, \"was\": 'payments'}", "app-api-payments : {team: checkout, was : payments}", "app-api-payments:   {was: payments, team: checkout}   # was: refunds",
    "app-api-payments:   # was: refunds\n  team: checkout\n\n# was: refunds\n  was: payments", "app-api-payments: {\n  team: checkout,\n  was: payments\n}", "app-api-payments:\t{team: checkout, was: payments}",
  ]) assert.deepEqual([...readHomes(all(one))], plain, one);
  const text = all(`# a new name since today\n${line}   # was: refunds`);
  for (const [how, one] of Object.entries({ "line ends of Windows": text.replaceAll("\n", "\r\n"), "a mark in front": `\uFEFF${text}`, "dashes and dots around it": `---\n${text}...\n`, "each line two blanks in": text.replace(/^(?=.)/gm, "  ") })) assert.deepEqual([...readHomes(one)], plain, how);
});

test("a list of repositories that nobody can read stops the look", () => {
  assert.throws(() => readHomes(`${list}- ledger\n`), /names no repository/);
  for (const nothing of ["", "pave: platform\n", "# app-api-payments: checkout\n"]) assert.throws(() => readHomes(nothing), /not one app/, "a lost list never looks like an empty one");
});

test("Two repositories for one app", () => {
  const plain = readHomes(list), why = (text: string, app: string): string | undefined => {
    const homes = readHomes(text), { unclear } = homes.get(app)!;
    for (const [other, home] of plain) if (other !== app) assert.deepEqual([homes.get(other), signersOf(other, homes).length], [home, namesOf(home).length], "and every other app goes on");
    assert.throws(() => signersOf(app, homes), new RegExp(`${app} ${unclear}`), "nobody can say who has to sign");
    for (const name of namesOf(plain.get(app)!)) assert.equal(calledNow(homes, name, [name]), name, "and the book stays as it is");
    return unclear;
  };
  assert.equal(why(`${list}app-web-payments: merchants\n`, "payments"), "has two repositories");
  assert.equal(why(`${list}payments: checkout\n`, "payments"), "has two repositories");
  assert.equal(why(`${list}app-web-payments: merchants\napp-job-payments: checkout\n`, "payments"), "has two repositories");
  // The same goes for one that takes over what belongs to another app: the images of `payments` never count for `loyalty`.
  for (const was of ["payments", "pave", '""']) assert.equal(why(list.replace("app-web-loyalty: merchants", `app-web-loyalty: {team: merchants, was: ${was}}`), "loyalty"), "was another app before");
});
