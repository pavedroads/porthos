import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

/** A new empty folder for one test. It is gone when the test ends. */
export function folder(t: TestContext): string {
  const at = mkdtempSync(join(tmpdir(), "porthos-test-"));
  t.after(() => rmSync(at, { recursive: true }));
  return at;
}
