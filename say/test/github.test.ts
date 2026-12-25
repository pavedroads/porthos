import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { caller } from "../github.ts";

type Answer = { status: number; headers?: Record<string, string>; body?: string };
/** A server that gives these answers, one after the other, and counts. */
async function server(t: TestContext, answers: Answer[]): Promise<{ call: ReturnType<typeof caller>; asked: string[] }> {
  const asked: string[] = [];
  const it = createServer((request, response) => {
    const answer = answers[Math.min(asked.length, answers.length - 1)]!;
    asked.push(`${request.method} ${request.url}`);
    response.writeHead(answer.status, answer.headers).end(answer.body ?? "{}");
  });
  await new Promise<void>(done => { it.listen(0, "127.0.0.1", done); });
  t.after(() => it.close());
  return { asked, call: caller("no-token", `http://127.0.0.1:${(it.address() as AddressInfo).port}`, 5) };
}

test("when GitHub says wait, we wait and ask again, also for a new issue", async t => {
  const { call, asked } = await server(t, [{ status: 403, headers: { "retry-after": "60" } }, { status: 403, body: '{"message":"You have exceeded a secondary rate limit"}' }, { status: 201, body: '{"number":7}' }]);
  assert.deepEqual(await call("POST", "/issues", { title: "x" }), { status: 201, json: { number: 7 } });
  assert.equal(asked.length, 3);
});

test("a plain no is no reason to ask again", async t => {
  const { call, asked } = await server(t, [{ status: 403, body: '{"message":"Resource not accessible by integration"}' }]);
  assert.equal((await call("POST", "/issues", {})).status, 403);
  assert.equal(asked.length, 1);
});

test("a thing is not made twice when GitHub breaks off", async t => {
  const { call, asked } = await server(t, [{ status: 502 }]);
  await assert.rejects(call("POST", "/issues", {}), /does not answer to POST/);
  assert.equal(asked.length, 1);
});

test("no call waits as long as another run waits for the pen", async t => {
  const { call, asked } = await server(t, [{ status: 429, headers: { "retry-after": "300" } }]);
  await assert.rejects(call("GET", "/issues"), /does not answer/);
  assert.ok(asked.length <= 6, "once five minutes, and then it gives up after some short tries");
});
