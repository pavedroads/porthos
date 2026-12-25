// What the jobs of one run hand to each other lies at GitHub as an artifact.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const need = (name: string): string => process.env[name] || (() => { throw new Error(`${name} is not set`); })();

export async function github(path: string): Promise<Response> {
  const answer = await fetch(path.startsWith("https://") ? path : `https://api.github.com${path}`, { headers: { authorization: `Bearer ${need("GH_TOKEN")}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" }, signal: AbortSignal.timeout(60_000) });
  if (!answer.ok) throw new Error(`GitHub answers ${answer.status}`);
  return answer;
}

/** Waits until another job of this run has handed over `name`, and gives back the one file in it. `end` is the moment to give up. */
export async function handedOver(name: string, end: number): Promise<Buffer> {
  const run = `/repos/${need("GITHUB_REPOSITORY")}/actions/runs/${need("GITHUB_RUN_ID")}/artifacts?name=${name}&per_page=5`;
  for (;;) {
    try {
      const { artifacts } = await (await github(run)).json() as { artifacts: { name: string; expired: boolean; archive_download_url: string }[] };
      const found = artifacts.find(one => one.name === name && !one.expired);
      if (found) {
        const file = join(mkdtempSync(join(tmpdir(), "handed-")), "it.zip");
        writeFileSync(file, Buffer.from(await (await github(found.archive_download_url)).arrayBuffer()));
        return execFileSync("unzip", ["-p", file], { maxBuffer: 4 * 1024 * 1024 });
      }
    } catch (error) {
      if (Date.now() > end) throw error;
    }
    if (Date.now() > end) throw new Error(`nobody handed over "${name}"`);
    await sleep(15_000); // GitHub answers 1,000 questions an hour for one repository
  }
}

/** Everybody can see how long a job took. So each one ends on a full minute, and never before `least`: a refusal takes as long as a look. */
export async function evenOut(started: number, least: number): Promise<void> {
  const took = Date.now() - started;
  await sleep(Math.max(least * 60_000, Math.ceil(took / 60_000) * 60_000) - took);
}
