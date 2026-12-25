import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { asked, numbersOf, oneImage } from "../../shared/asked.ts";
import { signersOf } from "../../shared/signers.ts";
import { folder } from "../../shared/test/folder.ts";
import { everything, jobs, others } from "../plan.ts";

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

test("every program of ours in the clusters is on the list, and so is what others made", t => {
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
  assert.equal(signersOf("tomorrow", new Map(), list.at(-1)!.repository)[0]!.repository, "clusters", "a program that nobody has added to our list is known by the tool.yaml that builds it");
  assert.deepEqual(others(here.clusters, list), [
    { name: "quay.io/keycloak/keycloak:26", image: digest("b"), files: ["sign-in/20-keycloak.yaml"] },
    { name: "registry.k8s.io/kubectl:v1", image: digest("1"), files: ["stores/images.list"] },
  ]);
});

test("A new place in the clusters", t => {
  const here = folders(t, {
    "clusters/lib.sh": `STORE_IMAGE=ghcr.io/project-zot/zot@${digest("a")}      # v2.1.24\nK3S=rancher/k3s:v1@${digest("4")}\n`,
    "clusters/machine/Dockerfile": `FROM debian:trixie-slim@${digest("b")} AS base\nADD --checksum=${digest("c")} https://example.com/file /file\n`,
    "clusters/tomorrow/deep/place.yaml": `image: docker.io/library/haproxy:3@${digest("d")}\n---\nimage: ghcr.io/pavedroads/a-new-name@${digest("e")}\n`,
    "clusters/rules/values.yaml": `image: {tag: "v1.20@${digest("f")}"}\n`,
    "clusters/rules/start-images/platform.txt": `haproxy:3\nreg.kyverno.io/kyverno/kyverno:v1.20@${digest("f")}\n`,
    "clusters/charts/values.yaml": `image: {tag: "v7@${digest("1")}"}\n`,
    "clusters/rules/test/cases.yaml": `image: docker.io/library/played@${digest("2")}\n`, "clusters/README.md": `docker.io/library/told@${digest("3")}\n`,
    "clusters/programs/not-built-yet.yaml": `image: ghcr.io/pavedroads/later@${digest("0")}\nimage: docker.io/library/later@${digest("0")}\n`,
  }), ours = everything(here), rest = others(here.clusters, ours);
  assert.deepEqual(ours.map(one => one.name), ["a-new-name"], "a name of ours that nobody builds is looked at too, and then nobody can prove where it comes from");
  assert.deepEqual(rest.map(one => `${one.name} ${one.image[7]}`), [
    "docker.io/library/debian:trixie-slim b", "docker.io/library/haproxy:3 d", "docker.io/rancher/k3s:v1 4", "ghcr.io/project-zot/zot a", "reg.kyverno.io/kyverno/kyverno:v1.20 f", "unknown.invalid/charts/values.yaml 1",
  ], "wherever somebody starts it, and also when the file names it only by its number");
  assert.deepEqual(rest.map(one => one.files), [["machine/Dockerfile"], ["rules/start-images/platform.txt", "tomorrow/deep/place.yaml"], ["lib.sh"], ["lib.sh"], ["rules/start-images/platform.txt", "rules/values.yaml"], ["charts/values.yaml"]], "with every file that names it");
});

test("each image has its place in one job, and those of others share a few", t => {
  assert.deepEqual(jobs(3, 0), ["0", "1", "2"]);
  assert.deepEqual(jobs(2, 4), ["0", "1", "2-5"]);
  for (const [ours, theirs] of [[40, 56], [1, 15], [1, 16], [0, 31]] as [number, number][]) {
    const all = jobs(ours, theirs);
    assert.deepEqual(all.flatMap(numbersOf), Array.from({ length: ours + theirs }, (_, n) => n), "none twice, and none left out");
    assert.ok(all.slice(ours).every(job => numbersOf(job).length <= 15));
  }
  assert.throws(() => jobs(150, 51), /201 images/, "too many are a red run, and not a list that is cut in silence");
  for (const wrong of ["", "x", "5-2", "1-2-3", "1;ls"]) assert.throws(() => numbersOf(wrong), /names no image/, wrong);
  const event = join(folder(t), "event.json"), before = { ...process.env };
  writeFileSync(event, "{}");
  t.after(() => { process.env = before; });
  Object.assign(process.env, { GITHUB_EVENT_PATH: event, LIST: JSON.stringify([{ name: "quay.io/cilium/cilium:v1.19.12", image: digest("a"), files: ["stores/images.list"] }, { name: "quay.io/x y", image: digest("a") }]) });
  assert.equal(asked(0).name, "quay.io/cilium/cilium:v1.19.12");
  for (const number of [1, 2]) assert.throws(() => asked(number), /no image with this number/);
});

test("an app has its own name on the list, also when a file or somebody who asks says the name of its repository", t => {
  const list = everything(folders(t, {
    "deployments/apps/payments/production.yaml": cell("payments", "a"),
    "clusters/programs/one.yaml": `image: ghcr.io/pavedroads/app-api-payments:v1.0.0@${digest("a")}\nimage: store.pavedroads.internal/pavedroads/payments@${digest("a")}\nimage: ghcr.io/pavedroads/app-api-payments@${digest("b")}\nimage: ghcr.io/pavedroads/app-api-pave@${digest("c")}\n`,
  }));
  assert.deepEqual(list.map(one => `${one.name} ${one.image[7]}`), ["app-api-pave c", "payments a", "payments b"], "each image once, and a name that no app can have stays as it is");
  for (const app of ["payments", "app-api-payments"]) assert.deepEqual(oneImage({ app, image: digest("a") }), { name: "payments", image: digest("a") });
});
