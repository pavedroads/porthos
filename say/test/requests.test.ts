// Two pull requests lie in our results. The App may read issues and no pull requests, so GitHub leaves them out of the list, and answers 403 for one of them alone.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Call } from "../github.ts";
import { World, answer, digest } from "./play.ts";

for (const [where, numbers] of [["behind the newest issue", [2, 3]], ["between two issues", [2]]] as const) test(`pull requests in our results stop nothing: ${where}`, async () => {
  const world = new World(), real = world.github.call;
  await world.say([answer("ledger", digest("1"))]); // makes the first entry
  for (const number of numbers) world.github.gone.add(number); // their numbers are taken
  if (where === "between two issues") world.github.open("A finding of before", "nothing for programs");
  const refused = new Set<number>(numbers), asked: number[] = [];
  world.github.call = (async (method, path, body) => {
    const number = Number(path.match(/\/issues\/(\d+)$/)?.[1]);
    asked.push(...Number.isNaN(number) ? [] : [number]);
    return refused.has(number) ? { status: 403, json: { message: "Resource not accessible by integration" } } : real(method, path, body);
  }) as Call;
  const [said] = await world.say([answer("payments", digest("2"))]);
  assert.equal(said!.answer, "ready");
  assert.equal(world.signatures.size, 2);
  assert.ok(asked.includes(Math.max(...world.github.issues.map(one => one.number), ...numbers) + 1), "it asks on behind them, because a new issue may be there that the list does not know yet");
});
