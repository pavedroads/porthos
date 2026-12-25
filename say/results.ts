// security-scanning-results, the one private repository: a finding is an issue there, and one more issue says what Porthos said last about each image.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { type Homes, calledNow } from "../shared/apps.ts";
import { HANDBOOK } from "../shared/handbook.ts";
import { RESULTS, US } from "../shared/names.ts";
import { type Finding, type Issue, bodyOf, isOver, labelsOf, readFinding, titleOf } from "./findings.ts";
import type { Call } from "./github.ts";

/** What Porthos said last about one image. `ready` is the number of the signature at GitHub, so that it can be taken back. A repository has a line too, code/<name>: "looked" or "not-looked", without an image. An image that others made has the same two words. */
export type Said = { image: string; answer: "ready" | "holds" | "not-looked" | "looked"; why: string | null; looked: string; until: string | null; ready: number | null };
export type Book = { findings: Map<string, { issue?: Issue; finding: Finding }>; said: Record<string, Said>; saidIn: Issue | undefined };

const START = "<!-- for programs -->\n```json\n", END = "\n```\n", BUSY = "busy", LONGEST = 10 * 60_000;
const WORDS = { ready: "ready", holds: "**not ready**: see the findings", "not-looked": "**not looked**", looked: "looked" };
const CODE = /^(key )?code\/([\w.-]+)/; // a repository in our book: its line, and a key in it
const ROOM = 65_000; // GitHub takes 65,536 letters in one issue

export class Results {
  readonly call: Call;
  readonly at: string;
  readonly by: string;
  readonly wait: number;
  /** Whose pen it is: the number of this run. */
  readonly run: string;
  /** Where the pages of the handbook open today. */
  handbook = HANDBOOK;
  /** What the repositories of the apps are called now. */
  homes: Homes = new Map();
  /** Since when we have the pen, or when we said last that we still need it. */
  held = 0;
  constructor(call: Call, at = RESULTS, by = US, wait = 3_000, run = process.env["GITHUB_RUN_ID"] ?? randomUUID()) { this.call = call; this.at = `/repos/${at}`; this.by = by; this.wait = wait; this.run = run; }

  async ask(method: string, path: string, body?: object, fine: number[] = [200, 201, 204]): Promise<{ status: number; json: any }> {
    const answer = await this.call(method, `${this.at}${path}`, body);
    if (!fine.includes(answer.status)) throw new Error(`GitHub answers ${answer.status} to ${method} in our results`);
    return answer;
  }

  /** The words on the pen: since when, and whose it is. */
  words = (): string => `${new Date().toISOString()} ${this.run}`;
  /** Who has the pen, and since when. */
  async pen(): Promise<{ run: string; since: number } | undefined> {
    const there = await this.ask("GET", `/labels/${BUSY}`, undefined, [200, 404]), [since = "", run = ""] = String(there.json?.description ?? "").split(" ");
    return there.status === 200 ? { run, since: Date.parse(since) || 0 } : undefined;
  }

  /** Only one run writes at a time. GitHub makes a label with one name only once, so whoever made it has the pen. */
  async alone<T>(work: () => Promise<T>): Promise<T> {
    for (let end = Date.now() + 2 * LONGEST, taken = false; ;) {
      const mine = await this.ask("POST", "/labels", { name: BUSY, color: "ededed", description: this.words() }, [201, 422]);
      if (mine.status === 201) {
        if (!taken) break;
        // The one before us died, and a third run may have seen that too and taken away the pen that we have just made. So we look once more.
        await sleep(this.wait);
        if ((await this.pen())?.run === this.run) break;
      }
      const there = await this.pen();
      if (there && there.run !== this.run && Date.now() - there.since > LONGEST) { // a run that died can't give the pen back
        await this.ask("DELETE", `/labels/${BUSY}`, undefined, [204, 404]);
        taken = true;
      }
      if (Date.now() > end) throw new Error("another run holds our results for too long");
      await sleep(this.wait);
    }
    this.held = Date.now();
    try { return await work(); } finally { if ((await this.pen())?.run === this.run) await this.ask("DELETE", `/labels/${BUSY}`, undefined, [204, 404]); }
  }

  /** A line about a repository and a key in it, code/payments and "key code/payments …", under the name that it has now. So a new name starts nothing anew. `there`: the repositories that have a line. */
  now = (text: string, there: string[]): string => text.replace(CODE, (_, key: string = "", repository: string) => `${key}code/${calledNow(this.homes, repository, there)}`);

  /** All that Porthos wrote, and nothing that anybody else wrote: also not a person who signed in through our App. */
  async read(): Promise<Book> {
    const rows = new Map<number, any>();
    for (let page = 1; ; page++) {
      const { json } = await this.ask("GET", `/issues?state=all&sort=created&direction=asc&per_page=100&page=${page}`);
      for (const row of json) rows.set(row.number, row);
      if (json.length < 100) break;
    }
    // GitHub's list knows a new issue about 5 seconds late (measured on 25 December 2026), and one issue alone at once. Another run may have written just now, so we ask for each number that the list leaves out.
    // A pull request takes its number out of the same row. The App may not read those, so the list never shows them to us, and GitHub answers 403 for one alone. Porthos wrote none of them.
    for (let highest = Math.max(0, ...rows.keys()), number = Math.max(1, highest - 50); ; number++) {
      if (rows.has(number)) continue;
      const one = await this.ask("GET", `/issues/${number}`, undefined, [200, 301, 403, 404, 410]);
      if (one.status === 200) rows.set(number, one.json);
      else if (one.status === 404 && number > highest) break;
    }
    const issues: Issue[] = [...rows.values()].sort((a, b) => a.number - b.number).filter(one => one.user?.login === this.by && !one.pull_request)
      .map(one => ({ number: one.number, open: one.state === "open", title: one.title, body: one.body ?? "", labels: one.labels.map((label: any) => label.name).sort() }));
    const book: Book = { findings: new Map(), said: {}, saidIn: undefined }, isSaid = (issue: Issue): boolean => issue.labels.includes("answers") || issue.title === SAID;
    const there = issues.filter(issue => issue.open && isSaid(issue)).flatMap(issue => Object.keys(readSaid(issue.body))).flatMap(place => place.match(CODE)?.[2] ?? []);
    for (const issue of issues) {
      const twice = (): Promise<unknown> | false => issue.open && this.ask("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "not_planned", labels: [] }); // the first one stays
      if (isSaid(issue)) {
        for (const [place, one] of Object.entries(readSaid(issue.body)).map(([place, one]) => [this.now(place, there), one] as const)) if (issue.open && !(book.said[place] && book.said[place].looked >= one.looked)) book.said[place] = one;
        if (book.saidIn) await twice(); else book.saidIn = issue;
        continue;
      }
      const finding = readFinding(issue.body);
      if (!finding) continue;
      finding.key = this.now(finding.key, there);
      if (book.findings.has(finding.key)) await twice(); else book.findings.set(finding.key, { issue, finding });
    }
    return book;
  }

  /** Many findings take minutes. So we say now and then that we still write, and nobody takes the pen from us. When somebody has taken it all the same, because GitHub let us wait for too long, we stop: two must never write at once. */
  async keep(every = 60_000): Promise<void> {
    if (Date.now() - this.held < every) return;
    if ((await this.pen())?.run !== this.run) throw new Error("another run writes now");
    await this.ask("PATCH", `/labels/${BUSY}`, { description: this.words() });
    this.held = Date.now();
  }

  /** Writes a finding: a new issue, or the one that is there. Whatever somebody changed by hand is right again afterwards. */
  async write(finding: Finding, issue?: Issue): Promise<void> {
    await this.keep();
    const labels = labelsOf(finding, issue?.labels), body = bodyOf(finding, this.handbook), title = titleOf(finding), open = !isOver(finding, issue?.labels ?? []);
    if (!issue) {
      if (open) await this.ask("POST", "/issues", { title, body, labels });
      return;
    }
    if (issue.title === title && issue.body === body && issue.open === open && issue.labels.join() === labels.join()) return;
    await this.ask("PATCH", `/issues/${issue.number}`, { title, body, labels, ...(issue.open === open ? {} : open ? { state: "open", state_reason: "reopened" } : { state: "closed", state_reason: "completed" }) });
  }

  async say(book: Book): Promise<void> {
    await this.keep();
    const { said, saidIn: issue } = book, end = `\n\n${START}${JSON.stringify(said)}${END}`;
    const rows = Object.entries(said).sort(([a], [b]) => a < b ? -1 : 1).map(([place, one]) => `| \`${place}\` | ${WORDS[one.answer]}${one.why ? ` (${one.why})` : ""} | ${one.looked.slice(0, 16).replace("T", " ")} | ${one.until?.slice(0, 16).replace("T", " ") ?? " "} |`);
    const table = `What Porthos said last about each image and each repository. Times are UTC.\n\n| Image or repository | Answer | Looked at | Signed until |\n|---|---|---|---|\n${rows.join("\n")}`;
    const body = `${table.length + end.length > ROOM ? `What Porthos said last. There are ${rows.length} lines, too many for a table here.` : table}${end}`;
    if (!issue) {
      const { json } = await this.ask("POST", "/issues", { title: SAID, body, labels: ["answers"] });
      book.saidIn = { number: json.number, open: true, title: SAID, body, labels: ["answers"] };
    } else if (issue.body !== body || !issue.open) {
      await this.ask("PATCH", `/issues/${issue.number}`, { title: SAID, body, labels: ["answers"], state: "open" });
      Object.assign(issue, { body, open: true });
    }
  }
}

export const SAID = "What Porthos said last";

export function readSaid(body: string): Record<string, Said> {
  const at = body.lastIndexOf(START);
  try { return at < 0 ? {} : JSON.parse(body.slice(at + START.length, body.indexOf(END, at))) as Record<string, Said>; } catch { return {}; }
}
