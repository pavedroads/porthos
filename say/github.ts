// GitHub, as the App porthos. It has no key: GitHub gives it a token for an hour because this run is look.yml on main, and for no other reason.
import { setTimeout as sleep } from "node:timers/promises";

export const CLIENT = "Iv23liVeXX9GdJ72gkg1"; // the App pavedroads-porthos. Everybody may know this number

export type Call = (method: string, path: string, body?: object) => Promise<{ status: number; json: any }>;

/** Every call goes through here. An answer that we did not expect is an error, without what stands in it, because strangers read our lines. */
export function caller(token: string, api = "https://api.github.com", minute = 60_000): Call {
  return async (method, path, body) => {
    for (let tries = 1, waited = 0; ; tries++) {
      const answer = await fetch(`${api}${path}`, {
        method, signal: AbortSignal.timeout(30_000), ...(body ? { body: JSON.stringify(body) } : {}),
        headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(body ? { "content-type": "application/json" } : {}) },
      }).catch(() => undefined);
      const text = await answer?.text().catch(() => undefined);
      // GitHub takes about 80 new issues a minute, then it says how long to wait. It has made nothing, so asking again is safe for a new issue too.
      const wait = answer && [403, 429].includes(answer.status) && (answer.headers.has("retry-after") || /rate limit/i.test(text ?? ""));
      if (wait) {
        const minutes = Math.min(5, Math.max(1, Number(answer.headers.get("retry-after")) / 60 || 1));
        // After ten minutes another run may take the pen (results.ts), so no call waits as long as that.
        if (waited + minutes <= 8) {
          tries--;
          waited += minutes;
          await sleep(minutes * minute);
          continue;
        }
      }
      if (answer && text !== undefined && answer.status < 500 && answer.status !== 429 && !wait) return { status: answer.status, json: text ? JSON.parse(text) : undefined };
      // Asking again is harmless for reading, changing and deleting. A thing that was made may be there already, so nobody makes it twice: the caller looks first.
      if (tries === 4 || method === "POST") throw new Error(`GitHub does not answer to ${method}`);
      await sleep(tries * minute / 30);
    }
  };
}

/** A pass that says who this run is: repository, file, branch and event. GitHub makes it, and it is good for one address. */
export async function runPass(audience: string): Promise<string> {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token } = process.env;
  if (!url || !token) throw new Error("this job may not say who it is (id-token: write)");
  const answer = await fetch(`${url}&audience=${encodeURIComponent(audience)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`GitHub gives no pass: ${answer.status}`);
  return (await answer.json() as { value: string }).value;
}

/** A token for our two repositories, with the two rights that are needed here. */
export async function appToken(): Promise<string> {
  const ask = caller(await runPass("https://github.com/login/oauth"));
  const there = await ask("GET", `/repos/pavedroads/security-scanning-results/installation?client_id=${CLIENT}`);
  if (there.status !== 200) throw new Error(`GitHub does not take this run for the App porthos: ${there.status}`);
  const made = await ask("POST", `/app/installations/${there.json.id}/access_tokens?client_id=${CLIENT}`, { repositories: ["security-scanning", "security-scanning-results"], permissions: { issues: "write", attestations: "write" } });
  if (made.status !== 201) throw new Error(`GitHub gives no token for the App porthos: ${made.status}`);
  return made.json.token as string;
}
