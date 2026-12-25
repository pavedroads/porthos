// Where people open our handbook. The one place that says so is `handbook` in words.js of the repository `specs`, and Pave and the alarms take it from there too.
// On the day pavedroads.dev is ours, somebody changes it there, and the next look writes the new address into every finding.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** What it was when this file was written. It counts when `specs` can't be read. */
export const HANDBOOK = "https://pavedroads.github.io/handbook";

/** Reads the word, and never runs the file: whoever reads it here may sign. The word may also be the name of another word, such as `site`. */
export function handbookIn(folder: string): string {
  try {
    const text = readFileSync(join(folder, "words.js"), "utf8");
    let word = "handbook";
    for (let steps = 0; steps < 3; steps++) {
      const [, address, other] = text.match(new RegExp(`^export const ${word} = (?:'(https://[a-z0-9.-]+(?:/[a-z0-9-]+)*)'|([a-z]+));?$`, "m")) ?? [];
      if (address) return address;
      if (!other) break;
      word = other;
    }
  } catch { /* no such file */ }
  return HANDBOOK;
}
