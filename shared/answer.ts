import { readFileSync } from "node:fs";
import { type Schema, misfits } from "./form.ts";

export type Flaw = { id: string; package: string; version: string; in: "base" | "app"; serious: boolean; attacked: boolean; fix: string | null; since: string | null };
export type Key = { kind: string; at: string };
export type State = "looked" | "no-proof" | "not-looked";
export type Why = null | "name" | "build-record" | "parts-list" | "copy" | "list-missing" | "list-too-old" | "test-missed" | "cannot-fetch" | "cannot-read" | "too-much" | "broken";
/** All that the job which opens an image can say. `moved`: the other image to which the name of this version leads now. `more` counts the flaws that are not serious and that nobody uses. */
export type Answer = {
  name: string; image: string; state: State; why: Why; looked: string;
  build: string | null; base: { name: string; digest: string } | null; moved: string | null; flaws: Flaw[]; keys: Key[]; more: number;
};

const schema = JSON.parse(readFileSync(new URL("answer.schema.json", import.meta.url), "utf8")) as Schema;

/** Reads the text of an answer. It has to fit the form, and to be about the image that was asked for. */
export function readAnswer(text: string, asked: { name: string; image: string }): Answer {
  const answer = JSON.parse(text) as Answer, wrong = misfits(answer, schema);
  if (wrong.length > 0) throw new Error(`the answer does not fit the form: ${wrong.join(", ")}`);
  if (answer.name !== asked.name || answer.image !== asked.image) throw new Error("the answer is about another image");
  if ((answer.state === "looked") !== (answer.why === null)) throw new Error("the answer contradicts itself");
  if (answer.state !== "looked" && answer.flaws.length + answer.keys.length + answer.more > 0) throw new Error("the answer contradicts itself");
  return answer;
}

/** A key in one of our repositories: in which file, and which commit brought it in. */
export type CodeKey = { kind: string; at: string; commit: string | null };
export type CodeAnswer = { looked: string; repositories: { name: string; looked: boolean; keys: CodeKey[] }[] };
const codeSchema = JSON.parse(readFileSync(new URL("code.schema.json", import.meta.url), "utf8")) as Schema;

export function readCodeAnswer(text: string): CodeAnswer {
  const answer = JSON.parse(text) as CodeAnswer, wrong = misfits(answer, codeSchema);
  if (wrong.length > 0) throw new Error(`the answer does not fit the form: ${wrong.join(", ")}`);
  return answer;
}

export const nothing = (asked: { name: string; image: string }, state: State, why: Why, now = new Date()): Answer =>
  ({ ...asked, state, why, looked: now.toISOString(), build: null, base: null, moved: null, flaws: [], keys: [], more: 0 });
