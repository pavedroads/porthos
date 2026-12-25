import assert from "node:assert/strict";
import { test } from "node:test";
import { type FlawReport, MOST_FLAWS, flawsIn, keysIn, listIs, packagesIn, printOf } from "../short.ts";

type Found = FlawReport["matches"][number];
const found = (vulnerability: Partial<Found["vulnerability"]> = {}, artifact: Partial<Found["artifact"]> = {}, relatedVulnerabilities: Found["relatedVulnerabilities"] = []): Found =>
  ({ vulnerability: { id: "CVE-2026-1234", severity: "High", fix: { state: "fixed", versions: ["3.5.2"], available: [{ version: "3.5.2", date: "2026-12-20" }] }, ...vulnerability }, relatedVulnerabilities, artifact: { name: "openssl", version: "3.5.1", locations: [{ layerID: "sha256:base" }], ...artifact } });
const flaws = (matches: Found[], attacked: string[] = []) => flawsIn({ matches }, new Set(["sha256:base"]), new Set(attacked));

test("The list of flaws does not come", () => {
  const built = (text?: string) => listIs({ matches: [], descriptor: { db: { status: text ? { built: text } : {} } } }, new Date("2026-12-25T06:00:00Z"));
  assert.equal(built("2026-12-23T06:00:01Z"), null);
  assert.equal(built("2026-12-22T06:00:00Z"), "list-too-old", "three days old");
  assert.equal(built(), "list-missing");
  assert.equal(built("yesterday"), "list-missing");
});

test("serious is what the maker says, and the public scale only when they say nothing", () => {
  const score = (baseScore: number) => ({ cvss: [{ metrics: { baseScore } }] });
  assert.deepEqual(["Critical", "High", "Medium", "Low", "Negligible"].map(severity => flaws([found({ severity, ...score(9.8) })]).flaws.length), [1, 1, 0, 0, 0]);
  assert.deepEqual([7, 6.9].map(points => flaws([found({ severity: "Unknown", ...score(points) })]).flaws.length), [1, 0]);
  assert.equal(flaws([found({ severity: "Low" })]).more, 1);
});

test("Attackers use it", () => {
  assert.equal(flaws([found({ severity: "Low" })], ["CVE-2026-1234"]).flaws[0]!.attacked, true, "from CISA, straight");
  assert.equal(flaws([found({ severity: "Low", knownExploited: [{}] })]).flaws[0]!.attacked, true, "from the scanner's own copy");
  assert.equal(flaws([found({ id: "GHSA-aaaa-bbbb-cccc", severity: "Low" }, {}, [{ id: "CVE-2026-1234" }])], ["CVE-2026-1234"]).flaws[0]!.id, "CVE-2026-1234", "under its public number, whoever found it");
});

test("one flaw in one source package is one line, with the day its first fix came", () => {
  const upstreams = [{ name: "openssl" }], twice = flaws([
    found({ fix: { state: "fixed", versions: ["3.5.2"], available: [{ date: "2026-12-20" }] } }, { name: "libssl3", upstreams }),
    found({ fix: { state: "fixed", versions: ["3.5.2"], available: [{ date: "2026-12-18" }] } }, { name: "openssl-provider", upstreams }),
  ]);
  assert.deepEqual(twice.flaws, [{ id: "CVE-2026-1234", package: "openssl", version: "3.5.1", in: "base", serious: true, attacked: false, fix: "3.5.2", since: "2026-12-18" }]);
  assert.equal(flaws([found({}, { locations: [{ layerID: "sha256:other" }] })]).flaws[0]!.in, "app");
  assert.deepEqual([flaws([found({ fix: { state: "wont-fix", versions: [] } })]).flaws[0]!.fix, flaws([found({ fix: { state: "wont-fix", versions: [] } })]).flaws[0]!.since], [null, null]);
});

test("a long list never hides what stops a release, and a strange name becomes a plain one", () => {
  const many = Array.from({ length: MOST_FLAWS + 50 }, (_, n) => found({ id: `CVE-2025-${10_000 + n}`, fix: { state: "not-fixed", versions: [] } }));
  const cut = flaws([...many, found({ id: "CVE-2026-7777" })], ["CVE-2026-7777"]);
  assert.deepEqual([cut.flaws.length, cut.flaws[0]!.id, cut.more], [MOST_FLAWS, "CVE-2026-7777", 51]);
  assert.equal(flaws([found({}, { name: "](https://example.com) `x`\n" })]).flaws[0]!.package, "__https_//example.com___x__".replace("https_", "https:"));
});

test("The key of the card processor", () => {
  const report = { Results: [{ Target: "/app/settings.env", Packages: [{}, {}], Secrets: [{ RuleID: "GitHub-PAT", StartLine: 2, Match: "GITHUB_TOKEN=****" }, { RuleID: "GitHub-PAT", StartLine: 2 }] }] };
  assert.deepEqual(keysIn(report).map(({ kind, at }) => ({ kind, at })), [{ kind: "github-pat", at: "/app/settings.env:2" }], "its kind and its place");
  assert.ok(!JSON.stringify(keysIn(report)).includes("****"), "and nothing of the key");
  assert.deepEqual([packagesIn(report), packagesIn({})], [2, 0]);
});

test("a key has the same checksum wherever it stands, and another key has another one", () => {
  const print = (kind: string, text: string) => printOf(kind, Buffer.from(text)), one = "x7".repeat(18), pem = (tail: string, end = "\n") => `b3BlbnNzaC1rZXktdjEAAAAABG5vbmU${end}${tail}${end}-----END OPENSSH PRIVATE KEY-----`;
  assert.match(print("github-pat", one)!, /^[0-9a-f]{8}$/);
  for (const behind of ["\nA=1", '", "a": 1}', "'", " # note", ";return"]) assert.equal(print("github-pat", one + behind), print("github-pat", one), "whatever comes after it");
  assert.notEqual(print("github-pat", `${one}y`), print("github-pat", one));
  assert.notEqual(print("private-key", pem("AAAA")), print("private-key", pem("BBBB")), "the first line of such keys is the same, so the whole key counts");
  assert.equal(print("private-key", pem("AAAA", "\\n")), print("private-key", pem("AAAA")), "also when it stands on one line");
  assert.deepEqual([printOf("github-pat", undefined), print("github-pat", ""), print("github-pat", "short")], [null, null, null]);
});
