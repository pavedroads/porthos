// The only place where a stranger's file is opened: a container without a network, without a right, without anything of ours in it.
// Whoever takes over what runs in here can write a wrong answer about this one image, and nothing else.
import { spawn } from "node:child_process";
import { resolve } from "node:path";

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

export const keysInFiles = (folder: string): Promise<string> =>
  run("docker", inside(TRIVY, { [folder]: "/code:ro" }, ["filesystem", "--scanners", "secret", "--offline-scan", "--skip-version-check", "--no-progress", "--quiet", "--format", "json", "/code"]), 15);

export const keysOf = (image: string): Promise<string> =>
  run("docker", inside(TRIVY, { [image]: "/image:ro" }, ["image", "--input", "/image", "--scanners", "secret", "--image-config-scanners", "secret", "--offline-scan", "--skip-version-check", "--no-progress", "--quiet", "--format", "json"]), 15);
