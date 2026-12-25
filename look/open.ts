// The only place where a stranger's file is opened: a container without a network, without a right, without anything of ours in it.
// Whoever takes over what runs in here can write a wrong answer about this one image, and nothing else.
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Both scanners by digest. Grype knows flaws, when a fix came, and what attackers use. Trivy knows what keys look like.
 *  Before you move one, check who signed it. Trivy signs its image. Grype signs only the list of checksums of its release, so compare the program in the image with the one there. */
export const GRYPE = "ghcr.io/anchore/grype@sha256:4a04a5aa499cf7b31034a7a64adc098d642ab35b76535db878503dfacf8e9a77"; // 0.124.0
export const TRIVY = "ghcr.io/aquasecurity/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36"; // 0.77.0

const SETTINGS = { GRYPE_CHECK_FOR_APP_UPDATE: "false", GRYPE_DB_AUTO_UPDATE: "false", GRYPE_DB_VALIDATE_AGE: "false", GRYPE_DB_CACHE_DIR: "/lists", TRIVY_CACHE_DIR: "/tmp/trivy", TRIVY_DISABLE_TELEMETRY: "true", HOME: "/tmp" };
const GB = Number(process.env["LOOK_GB"] ?? 10); // GitHub's machine has 16. Set less on a computer that you share
/** What every container gets, whatever runs in it. */
export const WALLS = ["--rm", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", "65532:65532", "--pids-limit", "1024", "--memory", `${GB}g`, "--tmpfs", `/tmp:rw,size=${GB - 1}g,mode=1777`];

/** Runs a program and gives back what it printed. Says nothing about its mistakes, because strangers read our lines. */
export function run(command: string, args: string[], minutes: number, most = 256 * 1024 * 1024): Promise<string> {
  return new Promise((done, failed) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "ignore"], timeout: minutes * 60_000, killSignal: "SIGKILL" }), pieces: Buffer[] = [];
    let size = 0;
    child.stdout.on("data", (piece: Buffer) => {
      size += piece.length;
      if (size > most) child.kill("SIGKILL"); else pieces.push(piece);
    });
    child.on("error", () => failed(new Error(`${command} did not start`)));
    child.on("close", code => code === 0 && size <= most ? done(Buffer.concat(pieces).toString("utf8")) : failed(new Error(`${command} ended with ${code}`)));
  });
}

/** The command for one container: `walls` says which network it has. */
export const inside = (image: string, folders: Record<string, string>, args: string[], walls = ["--network", "none"]): string[] =>
  ["run", ...WALLS, ...walls, ...Object.entries(SETTINGS).flatMap(([name, value]) => ["--env", `${name}=${value}`]), ...Object.entries(folders).flatMap(([from, to]) => ["--volume", `${resolve(from)}:${to}`]), image, ...args];

/** The newest list of flaws. This container has a network, and it never sees an image. It sorts some gigabytes: in memory at GitHub, and on the disk on a computer that you share, which takes longer. */
export const fetchLists = (lists: string): Promise<string> => run("docker", inside(GRYPE, { [lists]: "/lists:rw" }, ["db", "update", "--quiet"], ["--network", "bridge", ...(process.env["LOOK_GB"] ? ["--env", "SQLITE_TMPDIR=/lists"] : [])]), 15);

/** The scanner writes its list as nobody, so whoever started it can't delete it. This empties the folder the same way. For a computer that stays: GitHub throws its machine away. */
export const emptyLists = (lists: string): Promise<string> => run("docker", inside(TRIVY, { [lists]: "/lists:rw" }, ["/lists", "-mindepth", "1", "-delete"], ["--network", "none", "--entrypoint", "find"]), 5);

export const flawsOf = (image: string, lists: string): Promise<string> => run("docker", inside(GRYPE, { [image]: "/image:ro", [lists]: "/lists:ro" }, ["oci-dir:/image", "--output", "json", "--quiet"]), 15);

/** Everything that the scanner for flaws can read in an image. */
export const partsOf = (image: string, lists: string): Promise<string> => run("docker", inside(GRYPE, { [image]: "/image:ro", [lists]: "/lists:ro" }, ["oci-dir:/image", "--output", "cyclonedx-json", "--quiet"]), 15);

const EVERYWHERE = { [fileURLToPath(new URL("keys.yaml", import.meta.url))]: "/keys.yaml:ro" };
const FOR_KEYS = ["--scanners", "secret", "--secret-config", "/keys.yaml", "--offline-scan", "--skip-version-check", "--no-progress", "--quiet", "--format", "json"];

export const keysInFiles = (folder: string): Promise<string> => run("docker", inside(TRIVY, { [folder]: "/code:ro", ...EVERYWHERE }, ["filesystem", ...FOR_KEYS, "/code"]), 15);

export const keysOf = (image: string): Promise<string> =>
  run("docker", inside(TRIVY, { [image]: "/image:ro", ...EVERYWHERE }, ["image", "--input", "/image", "--image-config-scanners", "secret", ...FOR_KEYS]), 15);

// Trivy never opens these, whatever its settings say. So they are unpacked inside the container, get another name, and are read as plain files.
const CLOSED = "(^|/)(node_modules|[.]git)/|(^|/)(go[.](mod|sum)|package-lock[.]json|yarn[.]lock|pnpm-lock[.]yaml|Pipfile[.]lock|Gemfile[.]lock)$";
const UNPACK = `
mkdir /tmp/all && cd /tmp/all || exit 1
for layer in "$@"; do
  tar -tf "/image/blobs/sha256/$layer" > /tmp/names || exit 1
  grep -E '${CLOSED}' /tmp/names | grep -v '/$' > /tmp/some || continue
  tar -xf "/image/blobs/sha256/$layer" -T /tmp/some || exit 1
done
find . -depth -type d -name node_modules -exec sh -c 'mv "$1" "\${1%node_modules}node-modules"' _ {} ';'
find . -depth -type d -name .git -exec sh -c 'mv "$1" "\${1%.git}dot-git"' _ {} ';'
find . -type f '(' -name '*.lock' -o -name '*-lock.*' -o -name 'go.*' ')' -exec mv {} {}.txt ';'
exec trivy filesystem ${FOR_KEYS.join(" ")} /tmp/all
`;
/** `layers`: the files of the image that hold its layers. */
export const keysBehind = (image: string, layers: string[]): Promise<string> =>
  run("docker", inside(TRIVY, { [image]: "/image:ro", ...EVERYWHERE }, ["-c", UNPACK, "sh", ...layers], ["--network", "none", "--entrypoint", "sh"]), 15);

const LETTERS = 8 * 1024;
const PICK = `while [ $# -gt 0 ]; do tar -xOf "/image/blobs/sha256/$1" -- "$2" "./$2" 2>/dev/null | tail -c "+$3" | head -c ${LETTERS} | base64 | tr -d '\n'; echo; shift 3; done`;
/** What stands at some places in the files of an image. It only goes into a checksum, and nowhere else. */
export async function lettersAt(image: string, places: { layer: string; path: string; offset: number }[]): Promise<Buffer[]> {
  if (places.length === 0) return [];
  const args = places.flatMap(({ layer, path, offset }) => [layer, path, String(offset + 1)]);
  return (await run("docker", inside(TRIVY, { [image]: "/image:ro" }, ["-c", PICK, "sh", ...args], ["--network", "none", "--entrypoint", "sh"]), 5)).split("\n").map(line => Buffer.from(line, "base64"));
}
