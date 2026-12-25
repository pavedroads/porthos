import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { signerOf } from "../../shared/names.ts";
import { folder } from "../../shared/test/folder.ts";
import { everything, leftOut } from "../plan.ts";

const digest = (letter: string): string => `sha256:${letter.repeat(64)}`;
function folders(t: TestContext, files: Record<string, string>): Parameters<typeof everything>[0] {
  const at = folder(t);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(at, name)), { recursive: true });
    writeFileSync(join(at, name), text);
  }
  return { deployments: join(at, "deployments"), clusters: join(at, "clusters"), images: join(at, "images") };
}
const cell = (app: string, letter: string): string => `apiVersion: pavedroads.dev/v1\nkind: Cell\napp: ${app}\nversion: v1.0.0\nimage: "${digest(letter)}"\n`;

test("New flaw, old image", t => {
  const list = everything(folders(t, {
    "deployments/apps/ledger/production.yaml": cell("ledger", "a"), "deployments/apps/ledger/staging.yaml": cell("ledger", "b"), "deployments/apps/ledger/development.yaml": cell("ledger", "b"),
    "deployments/apps/refunds/production.yaml": cell("refunds", "c"),
    "clusters/programs/pave.yaml": `# clusters: platform\nspec: {image: "ghcr.io/pavedroads/pave:v1.0.0@${digest("d")}"}\n---\nimage: docker.io/library/other@${digest("e")}\n`,
    "clusters/rules/named/production.txt": `# what may run\n${digest("f")} # images/nats\n`,
    "images/nats.yaml": `kind: Image\nname: nats\nuse: as-is\nimage: docker.io/library/nats:2@${digest("f")}\nends: 2027-01\n`,
    "images/node-26.yaml": `kind: Image\nname: node-26\nuse: base\nimage: gcr.io/distroless/nodejs26:nonroot@${digest("1")}\nends: 2027-09\n`,
  }));
  assert.equal(list.find(one => one.name === "refunds")!.version, "v1.0.0");
  assert.deepEqual(list.map(one => `${one.name} ${one.image[7]}`), ["images/nats f", "images/node-26 1", "ledger a", "ledger b", "pave d", "refunds c"], "each image once, whoever changed it last");
});

test("a cell that names no image stops the round, so nothing is passed over in silence", t => {
  assert.throws(() => everything(folders(t, { "deployments/apps/ledger/production.yaml": "app: ledger\nimage: latest\n" })), /ledger\/production.yaml names no app or no image/);
});

test("every program of ours in the clusters is on the list, and the log names what others made", t => {
  const here = folders(t, {
    "clusters/sign-in/30-people.yaml": `image: store.pavedroads.internal/pavedroads/people@${digest("a")}\n`,
    "clusters/sign-in/20-keycloak.yaml": `image: quay.io/keycloak/keycloak:26@${digest("b")}\n`,
    "clusters/rules/production.json": `{"look": "store.pavedroads.internal/pavedroads/look@${digest("c")}"}`,
    "clusters/rules/platform.json": `{"look": "store.pavedroads.internal/pavedroads/look@${digest("0")}"}`,
    "clusters/programs/portal.yaml": `backstage:\n  image:\n    repository: ghcr.io/pavedroads/portal\n    tag: 0.0.2@${digest("d")}\n`,
    "clusters/programs/agents.yaml": `image: store.pavedroads.internal/pavedroads/agents@${digest("8")}\n`,
    "clusters/programs/tomorrow.yaml": `image: ghcr.io/pavedroads/tomorrow:1.0.0@${digest("e")}\n`,
    "clusters/stores/images.list": `# what others made\ndocker.io/library/nats:2      ${digest("f")}\nregistry.k8s.io/kubectl:v1    ${digest("1")}\n`,
    "clusters/tool.yaml": "# what is built here\nimages:\n  people: sign-in/people\n  tomorrow: tomorrow\n",
    "images/nats.yaml": `kind: Image\nname: nats\nimage: docker.io/library/nats:2@${digest("f")}\n`,
  }), list = everything(here);
  assert.deepEqual(list.map(one => `${one.name} ${one.image[7]}`), ["agents 8", "images/nats f", "look c", "people a", "portal d", "tomorrow e"]);
  assert.equal(signerOf("tomorrow", list.at(-1)!.repository)!.repository, "clusters", "a program that nobody has added to our list is known by the tool.yaml that builds it");
  assert.deepEqual(leftOut(here.clusters, list), [`quay.io/keycloak/keycloak:26@${digest("b")}`, `registry.k8s.io/kubectl:v1@${digest("1")}`]);
});
