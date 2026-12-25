// What stops a release? The job that opened the image says what it saw. Here, with the clock and the lists of today, we say what it means.
import type { Answer, Flaw } from "../shared/answer.ts";
import type { Lists } from "../shared/lists.ts";

export type Kind = "flaw" | "key" | "base" | "blocked" | "proof" | "moved";
/** One thing that is wrong with one image. `key` is its name for good: the same thing found again has the same key. */
export type Seen = { key: string; kind: Kind; holds: boolean; flaw?: Flaw; at?: string; what?: string; since: string | null; lastDay: string | null; exception: string | null };
export type Verdict = { answer: "ready" | "holds" | "not-looked"; seen: Seen[]; exceptions: string[] };
/** What porthos-results knows already about a finding: since when we know the fix, and which exception was given for it, app by app. */
export type Known = (key: string) => { since: string | null; exceptions: Record<string, string> } | undefined;

const DAY = 86_400_000;
export const dayOf = (now: Date): string => now.toISOString().slice(0, 10);
export const plusDays = (day: string, days: number): string => dayOf(new Date(Date.parse(day) + days * DAY));

export function judge(answer: Answer, lists: Lists, known: Known, now: Date): Verdict {
  const today = dayOf(now), used = new Set<string>(), seen: Seen[] = [];
  if (answer.state === "not-looked") return { answer: "not-looked", seen, exceptions: [] };
  /** An exception counts when Security's file is there, for this app and this rule, until its last day: SEC-04 for the finding that it was given for, SEC-10 for the image that it names. */
  const open = (rule: string, isMeant: (one: Lists["exceptions"][number]) => boolean): string | null =>
    lists.exceptions.find(one => one.rule === rule && one.app === answer.name && one.ends >= today && isMeant(one))?.record ?? null;
  const add = (one: Partial<Seen> & Pick<Seen, "key" | "kind">): void => {
    const whole: Seen = { holds: true, since: null, lastDay: null, exception: null, ...one };
    if (whole.exception && whole.holds === false) used.add(whole.exception);
    seen.push(whole);
  };

  if (answer.state === "no-proof") add({ key: `proof ${answer.name}`, kind: "proof", what: answer.why ?? "name" });
  if (lists.blocked.includes(answer.image)) add({ key: `blocked ${answer.name}`, kind: "blocked", what: "image" });
  if (answer.base) {
    const { name, digest } = answer.base, card = lists.cards.get(name), exception = open("SEC-10", one => one.image === answer.image || one.image === digest);
    if (lists.blocked.includes(digest) && digest !== answer.image) add({ key: `blocked base ${name}`, kind: "blocked", what: "base" });
    if (!card || (card.use !== "base" && !answer.name.startsWith("images/"))) add({ key: `base ${name}`, kind: "base", what: "left", exception, holds: !exception });
    else if (card.ends < today.slice(0, 7)) add({ key: `base ${name}`, kind: "base", what: "ended", since: card.ends, exception, holds: !exception });
  }
  if (answer.moved) add({ key: `moved ${answer.name} ${answer.image.slice(7, 19)}`, kind: "moved", what: answer.moved, holds: false });
  for (const { kind, at } of answer.keys) add({ key: `key ${answer.name} ${kind} ${at}`, kind: "key", at, what: kind });
  for (const flaw of answer.flaws) {
    const key = `${flaw.id} ${flaw.package}`, before = known(key);
    if (flaw.attacked) { add({ key, kind: "flaw", flaw, since: flaw.since }); continue; } // no days, and no exception
    if (!flaw.fix) { add({ key, kind: "flaw", flaw, holds: false }); continue; }           // nobody can mend it yet, so there is no limit
    // The day a fix was known only ever moves back: a later look can't give more time.
    const since = [flaw.since ?? today, before?.since ?? today].sort()[0]!, lastDay = plusDays(since, lists.days.serious);
    const record = before?.exceptions[answer.name], exception = today > lastDay && record ? open("SEC-04", one => one.record === record) : null;
    add({ key, kind: "flaw", flaw, since, lastDay, exception, holds: today > lastDay && !exception });
  }
  return { answer: seen.some(one => one.holds) ? "holds" : "ready", seen, exceptions: [...used].sort() };
}
