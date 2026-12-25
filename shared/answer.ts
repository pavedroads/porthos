import { readFileSync } from "node:fs";
import { type Schema, misfits } from "./form.ts";

export type Flaw = { id: string; package: string; version: string; in: "base" | "app"; serious: boolean; attacked: boolean; fix: string | null; since: string | null };
/** `print`: the first letters of a checksum of the key. With it two keys can be told apart, and one key is the same wherever it stands. Nobody gets back to the key from it. */
export type Key = { kind: string; at: string; print: string | null };
export type State = "looked" | "no-proof" | "not-looked";
export type Why = null | "name" | "build-record" | "parts-list" | "copy" | "list-missing" | "list-too-old" | "test-missed" | "cannot-fetch" | "cannot-read" | "too-much" | "broken";
/** All that the job which opens an image can say. `under`: the name under which our registry keeps the image. For an app that is what its repository was called when it was built. `moved`: the other image to which the name of this version leads now. `more` counts the flaws that are not serious and that nobody uses. */
export type Answer = {
  name: string; image: string; state: State; why: Why; looked: string;
  under: string | null; build: string | null; base: { name: string; digest: string } | null; moved: string | null; flaws: Flaw[]; keys: Key[]; more: number;
};

const schema = JSON.parse(readFileSync(new URL("answer.schema.json", import.meta.url), "utf8")) as Schema;

/** The run began at `from`, and now it is `to`, both in milliseconds. The clocks of two machines at GitHub may differ a little. */
export type Between = { from: number; to: number };
const APART = 2 * 60_000;
const isMoment = (text: string): boolean => !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().slice(0, 19) === text.slice(0, 19);
const isDay = (text: string): boolean => isMoment(`${text}T00:00:00Z`);

/** Nobody has looked before this run began, or later than now. Whoever takes over the first job must not get an answer that lasts longer than others. */
function checkTime(looked: string, { from, to }: Between): void {
  if (!isMoment(looked) || !(Date.parse(looked) >= from - APART && Date.parse(looked) <= to + APART)) throw new Error("the answer names a time that is not in this run");
}

/** Reads the text of an answer. It has to fit the form, and to be about the image that was asked for. `under`: the names under which our registry may keep it. */
export function readAnswer(text: string, asked: { name: string; image: string; under: string[] }, between: Between): Answer {
  const answer = JSON.parse(text) as Answer, wrong = misfits(answer, schema);
  if (wrong.length > 0) throw new Error(`the answer does not fit the form: ${wrong.join(", ")}`);
  if (answer.name !== asked.name || answer.image !== asked.image) throw new Error("the answer is about another image");
  // Nobody signs for a place that the answer made up. For an image that others made there is no such place.
  if (answer.under === null ? answer.state === "looked" && asked.under.length > 0 : !asked.under.includes(answer.under)) throw new Error("the answer names no place where this image can lie");
  checkTime(answer.looked, between);
  if (!answer.flaws.every(({ since }) => since === null || (isDay(since) && Date.parse(since) <= between.to + 86_400_000))) throw new Error("the answer names a day that does not exist or has not come yet");
  if ((answer.state === "looked") !== (answer.why === null)) throw new Error("the answer contradicts itself");
  if (answer.state !== "looked" && answer.flaws.length + answer.keys.length + answer.more > 0) throw new Error("the answer contradicts itself");
  return answer;
}

/** A key in one of our repositories: in which file, and which commit brought it in. */
export type CodeKey = { kind: string; at: string; commit: string | null; print: string | null };
/** What was looked at: what we wrote ourselves, or pull requests from outside. Each has a look of its own, so that the second can't spoil the first. */
export type Part = "ours" | "outside";
/** `more`: how many keys found no room in the list. */
export type CodeAnswer = { looked: string; repositories: { name: string; part: Part; looked: boolean; keys: CodeKey[]; more: number }[] };
const codeSchema = JSON.parse(readFileSync(new URL("code.schema.json", import.meta.url), "utf8")) as Schema;

export function readCodeAnswer(text: string, between: Between): CodeAnswer {
  const answer = JSON.parse(text) as CodeAnswer, wrong = misfits(answer, codeSchema);
  if (wrong.length > 0) throw new Error(`the answer does not fit the form: ${wrong.join(", ")}`);
  checkTime(answer.looked, between);
  return answer;
}

export const nothing = (asked: { name: string; image: string }, state: State, why: Why, now = new Date()): Answer =>
  ({ name: asked.name, image: asked.image, state, why, looked: now.toISOString(), under: null, build: null, base: null, moved: null, flaws: [], keys: [], more: 0 });
