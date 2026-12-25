import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { appToken, caller } from "../github.ts";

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

for (const status of [403, 429]) test(`no call waits as long as another run waits for the pen, and "wait" is never an answer: ${status}`, async t => {
  const { call, asked } = await server(t, [{ status, headers: { "retry-after": "300" } }]);
  await assert.rejects(call("GET", "/issues"), /does not answer/);
  assert.ok(asked.length <= 6, "once five minutes, and then it gives up after some short tries");
});

test("why GitHub does not take this run for the App: strangers may read it, so it is a number and nothing that GitHub wrote", async t => {
  const names = ["ACTIONS_ID_TOKEN_REQUEST_URL", "ACTIONS_ID_TOKEN_REQUEST_TOKEN"], before = names.map(name => process.env[name]);
  t.after(() => names.forEach((name, n) => { if (before[n] === undefined) delete process.env[name]; else process.env[name] = before[n]; }));
  for (const name of names) process.env[name] = "https://pass.test/?run=1";
  const why = async (...answers: [number, object][]): Promise<string> => {
    const fetched = t.mock.method(globalThis, "fetch", async () => { const [status, body] = answers.shift()!; return new Response(JSON.stringify(body), { status }); });
    try { return await appToken(); } catch (error) { return (error as Error).message; } finally { fetched.mock.restore(); }
  };
  const pass: [number, object] = [200, { value: "a pass" }], secret = { message: "a secret word" };
  assert.equal(await why([403, secret]), "GitHub gives no pass: 403");
  assert.equal(await why(pass, [401, secret]), "GitHub does not take this run for the App porthos: 401");
  assert.equal(await why(pass, [200, { id: 7 }], [422, secret]), "GitHub gives no token for the App porthos: 422");
  assert.equal(await why(pass, [200, { id: 7 }], [201, { token: "the token" }]), "the token");
});
