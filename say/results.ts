// porthos-results, the one private repository: a finding is an issue there, and one more issue says what Porthos said last about each image.
import { setTimeout as sleep } from "node:timers/promises";
import { RESULTS, US } from "../shared/names.ts";
import { type Finding, type Issue, bodyOf, isOver, labelsOf, readFinding, titleOf } from "./findings.ts";
import type { Call } from "./github.ts";

/** What Porthos said last about one image. `ready` is the number of the signature at GitHub, so that it can be taken back. */
export type Said = { image: string; answer: "ready" | "holds" | "not-looked"; why: string | null; looked: string; until: string | null; ready: number | null };
export type Book = { findings: Map<string, { issue?: Issue; finding: Finding }>; said: Record<string, Said>; saidIn: Issue | undefined };

const START = "<!-- for programs -->\n```json\n", END = "\n```\n", BUSY = "busy", LONGEST = 10 * 60_000;
const WORDS = { ready: "ready", holds: "**not ready**: see the findings", "not-looked": "not looked" };

export class Results {
  readonly call: Call;
  readonly at: string;
  readonly by: string;
  readonly wait: number;
  /** Since when we have the pen, or when we said last that we still need it. */
  held = 0;
  constructor(call: Call, at = RESULTS, by = US, wait = 3_000) { this.call = call; this.at = `/repos/${at}`; this.by = by; this.wait = wait; }

  async ask(method: string, path: string, body?: object, fine: number[] = [200, 201, 204]): Promise<{ status: number; json: any }> {
    const answer = await this.call(method, `${this.at}${path}`, body);
    if (!fine.includes(answer.status)) throw new Error(`GitHub answers ${answer.status} to ${method} in our results`);
    return answer;
  }

  /** Only one run writes at a time. GitHub makes a label with one name only once, so whoever made it has the pen. */
  async alone<T>(work: () => Promise<T>): Promise<T> {
    for (let end = Date.now() + 2 * LONGEST; ;) {
      const mine = await this.ask("POST", "/labels", { name: BUSY, color: "ededed", description: new Date().toISOString() }, [201, 422]);
      if (mine.status === 201) break;
      const there = await this.ask("GET", `/labels/${BUSY}`, undefined, [200, 404]);
      // A run that died can't give the pen back.
      if (there.status === 200 && Date.now() - Date.parse(there.json.description ?? "") > LONGEST) await this.ask("DELETE", `/labels/${BUSY}`, undefined, [204, 404]);
      if (Date.now() > end) throw new Error("another run holds our results for too long");
      await sleep(this.wait);
    }
    this.held = Date.now();
    try { return await work(); } finally { await this.ask("DELETE", `/labels/${BUSY}`, undefined, [204, 404]); }
  }

  /** All that Porthos wrote, and nothing that anybody else wrote: also not a person who signed in through our App. */
  async read(): Promise<Book> {
    const rows = new Map<number, any>();
    for (let page = 1; ; page++) {
      const { json } = await this.ask("GET", `/issues?state=all&sort=created&direction=asc&per_page=100&page=${page}`);
      for (const row of json) rows.set(row.number, row);
      if (json.length < 100) break;
    }
    // GitHub's list knows a new issue about 5 seconds late (measured on 25 December 2026), and one issue alone at once. Another run may have written just now, so we ask for each number that the list leaves out.
    for (let highest = Math.max(0, ...rows.keys()), number = Math.max(1, highest - 50); ; number++) {
      if (rows.has(number)) continue;
      const one = await this.ask("GET", `/issues/${number}`, undefined, [200, 301, 404, 410]);
      if (one.status === 200) rows.set(number, one.json);
      else if (one.status === 404 && number > highest) break;
    }
    const issues: Issue[] = [...rows.values()].sort((a, b) => a.number - b.number).filter(one => one.user?.login === this.by && !one.pull_request)
      .map(one => ({ number: one.number, open: one.state === "open", title: one.title, body: one.body ?? "", labels: one.labels.map((label: any) => label.name).sort() }));
    const book: Book = { findings: new Map(), said: {}, saidIn: undefined };
    for (const issue of issues) {
      const twice = (): Promise<unknown> | false => issue.open && this.ask("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "not_planned", labels: [] }); // the first one stays
      if (issue.labels.includes("answers") || issue.title === SAID) {
        for (const [place, one] of Object.entries(readSaid(issue.body))) if (issue.open && !(book.said[place] && book.said[place].looked >= one.looked)) book.said[place] = one;
        if (book.saidIn) await twice(); else book.saidIn = issue;
        continue;
      }
      const finding = readFinding(issue.body);
      if (!finding) continue;
      if (book.findings.has(finding.key)) await twice(); else book.findings.set(finding.key, { issue, finding });
    }
    return book;
  }

  /** Many findings take minutes. So we say now and then that we still write, and nobody takes the pen from us. */
  async keep(): Promise<void> {
    if (Date.now() - this.held < 60_000) return;
    this.held = Date.now();
    await this.ask("PATCH", `/labels/${BUSY}`, { description: new Date().toISOString() });
  }

  /** Writes a finding: a new issue, or the one that is there. Whatever somebody changed by hand is right again afterwards. */
  async write(finding: Finding, issue?: Issue): Promise<void> {
    await this.keep();
    const labels = labelsOf(finding, issue?.labels), body = bodyOf(finding), title = titleOf(finding), open = !isOver(finding, issue?.labels ?? []);
    if (!issue) {
      if (open) await this.ask("POST", "/issues", { title, body, labels });
      return;
    }
    if (issue.title === title && issue.body === body && issue.open === open && issue.labels.join() === labels.join()) return;
    await this.ask("PATCH", `/issues/${issue.number}`, { title, body, labels, ...(issue.open === open ? {} : open ? { state: "open", state_reason: "reopened" } : { state: "closed", state_reason: "completed" }) });
  }

  async say(said: Record<string, Said>, issue?: Issue): Promise<void> {
    const rows = Object.entries(said).sort(([a], [b]) => a < b ? -1 : 1).map(([place, one]) => `| \`${place}\` | ${WORDS[one.answer]}${one.why ? ` (${one.why})` : ""} | ${one.looked.slice(0, 16).replace("T", " ")} | ${one.until?.slice(0, 16).replace("T", " ") ?? " "} |`);
    const body = `What Porthos said last about each image. Times are UTC.\n\n| Image | Answer | Looked at | Signed until |\n|---|---|---|---|\n${rows.join("\n")}\n\n${START}${JSON.stringify(said)}${END}`;
    if (!issue) await this.ask("POST", "/issues", { title: SAID, body, labels: ["answers"] });
    else if (issue.body !== body || !issue.open) await this.ask("PATCH", `/issues/${issue.number}`, { title: SAID, body, labels: ["answers"], state: "open" });
  }
}

export const SAID = "What Porthos said last";

export function readSaid(body: string): Record<string, Said> {
  const at = body.lastIndexOf(START);
  try { return at < 0 ? {} : JSON.parse(body.slice(at + START.length, body.indexOf(END, at))) as Record<string, Said>; } catch { return {}; }
}
