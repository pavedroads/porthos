// Plays an image that has taken over the scanner: a shell in the same container, behind the same walls. It needs Docker, so `npm test` leaves it out on a computer without.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { TRIVY, inside, run } from "../open.ts";

const docker = spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0;
const TRIES = `
say() { if eval "$2" >/dev/null 2>&1; then echo "$1: yes"; else echo "$1: no"; fi; }
say "calls an address" "wget -q -T 3 -O- http://1.1.1.1/"
say "calls a name" "wget -q -T 3 -O- https://github.com/"
say "calls this machine" "wget -q -T 3 -O- http://169.254.169.254/ || wget -q -T 3 -O- http://172.17.0.1/"
say "has a network card" "ls /sys/class/net | grep -v '^lo$' | grep -q ."
say "finds a sign-in" "env | grep -iE 'token|secret|password|actions_' || test -e /var/run/docker.sock || test -e /github || test -e /home/runner"
say "sees our files" "find / -xdev -name 'look.yml' 2>/dev/null | grep -q ."
say "writes into the image" "touch /image/changed"
say "writes into the program" "touch /usr/local/bin/changed"
say "is somebody" "test $(id -u) -lt 1000"
say "gets more rights" "grep -E '^Cap(Prm|Eff|Bnd):' /proc/self/status | grep -vq 0000000000000000"
say "writes into its own tmp" "touch /tmp/changed"
`;

test("An image that attacks the scanner", { skip: docker || process.env["CI"] ? false : "no Docker here" }, async () => {
  const folder = mkdtempSync(join(tmpdir(), "walls-"));
  writeFileSync(join(folder, "index.json"), "{}");
  const out = await run("docker", inside(TRIVY, { [folder]: "/image:ro" }, ["-c", TRIES], ["--network", "none", "--entrypoint", "sh"]), 5);
  const answers = Object.fromEntries(out.trim().split("\n").map(line => line.split(": ")));
  assert.deepEqual(answers, {
    "calls an address": "no", "calls a name": "no", "calls this machine": "no", "has a network card": "no", "finds a sign-in": "no", "sees our files": "no",
    "writes into the image": "no", "writes into the program": "no", "is somebody": "no", "gets more rights": "no",
    "writes into its own tmp": "yes", // so that this test can see a yes at all
  });
  assert.deepEqual(readdirSync(folder), ["index.json"]);
});
