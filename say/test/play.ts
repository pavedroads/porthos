// What the tests here share: lists as Security would write them, answers as the first job would give them, and a signer that only counts.
import { type Answer, type CodeAnswer, type Flaw, type Key, nothing } from "../../shared/answer.ts";
import type { Homes } from "../../shared/apps.ts";
import { HANDBOOK } from "../../shared/handbook.ts";
import type { Lists } from "../../shared/lists.ts";
import { type Said, Results } from "../results.ts";
import { sayAll } from "../say.ts";
import { StandIn } from "./stand-in-github.ts";

export const digest = (letter: string): string => `sha256:${letter.repeat(64)}`;
export const BASE = digest("f");
/** The five apps as `org` lists them until their repositories get new names. */
const APPS = ["ledger", "merchant-app", "payments", "payouts", "refunds"];
/** Where the code of each app lies, by the name of today. */
export const homes: Homes = new Map(APPS.map(app => [app, { repository: `product-${app === "merchant-app" ? "web" : "api"}-${app}` }]));
/** The same from before the type of an app stood in front. Only for the tests in which a repository gets its name of today. */
export const older: Homes = new Map(APPS.map(app => [app, { repository: app }]));
export const lists = (change: Partial<Lists> = {}): Lists => ({
  versions: { app: ["v1.0.0"], tool: ["v1.0.0"] }, blocked: [], rules: { "SEC-01": 1, "SEC-04": 1, "SEC-10": 1 }, days: { serious: 14, attacked: 0 }, exceptions: [],
  cards: new Map([["node-26", { name: "node-26", use: "base", ends: "2027-09" }], ["java-25", { name: "java-25", use: "base", ends: "2027-09" }]]), homes, ...change,
});
export const flaw = (change: Partial<Flaw> = {}): Flaw => ({ id: "CVE-2026-1234", package: "openssl", version: "3.5.1", in: "base", serious: true, attacked: false, fix: "3.5.2", since: "2026-12-20", ...change });
export const answer = (name: string, image: string, change: Partial<Answer> = {}): Answer =>
  ({ ...nothing({ name, image }, "looked", null), looked: "2026-12-25T06:00:00.000Z", under: name, build: "v1.0.0", base: { name: "node-26", digest: BASE }, ...change });

/** An answer about an image that others made: no build record, no base, no keys. */
export const others = (name: string, image: string, flaws: Flaw[] = [], change: Partial<Answer> = {}): Answer => ({ ...nothing({ name, image }, "looked", null), flaws, ...change });

export const key = (kind: string, at: string, print: string | null = null): Key => ({ kind, at, print });
/** An answer about our code: one line for each repository, and with "outside" one for the pull requests from there. */
export const code = (...repositories: (Partial<CodeAnswer["repositories"][number]> & { name: string })[]): CodeAnswer =>
  ({ looked: "2026-12-25T06:00:00.000Z", repositories: repositories.map(one => ({ part: "ours", looked: true, keys: [], more: 0, ...one })) });

/** One world for one test: security-scanning-results, and the signatures at GitHub. */
export class World {
  github = new StandIn();
  signatures = new Map<number, { digest: string; predicate: any }>();
  taken: number[] = [];
  next = 1;
  /** The signing service is down, or GitHub takes no signature back. */
  down = false;
  stuck = false;
  lists = lists();
  handbook = HANDBOOK;

  async say(answers: Answer[], day = "2026-12-25", more: { files?: Record<string, string[]>; whole?: boolean; code?: CodeAnswer | "missing"; exception?: { record: string; finding: number } } = {}): Promise<Said[]> {
    return sayAll(answers.map(one => ({ ...one, looked: `${day}T06:00:00.000Z` })), {
      lists: this.lists, now: new Date(`${day}T06:05:00Z`), ...more, code: more.code === "missing" ? undefined : { ...more.code ?? code(), looked: `${day}T06:00:00.000Z` }, whole: more.whole ? { at: `${day}T05:00:00.000Z` } : undefined, results: Object.assign(new Results(this.github.call, undefined, undefined, 1), { handbook: this.handbook, homes: this.lists.homes }),
      signer: {
        sign: async statement => { if (this.down) throw new Error("the signing service answers 503"); this.signatures.set(this.next, statement); return this.next++; },
        takeBack: async number => { if (this.stuck) throw new Error("GitHub does not take it back"); this.signatures.delete(number); this.taken.push(number); },
        there: async digest => [...this.signatures].filter(([, one]) => one.digest === digest).map(([number]) => number),
      },
    });
  }
  /** The findings that a person would see, open ones only unless asked otherwise. */
  findings(state: "open" | "closed" = "open"): StandIn["issues"] {
    return this.github.issues.filter(one => one.state === state && one.labels.some(label => label.name === "finding"));
  }
}
