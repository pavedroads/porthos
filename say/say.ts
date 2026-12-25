// The second job: takes the short answers, writes down what they mean in porthos-results, and signs "ready" when Pave asked and nothing stands against it.
// Here is the only right to write and to sign. So nothing runs here that somebody else wrote, and nothing of an image comes here but the short answer.
// node say/say.ts key   makes the lock for this run. What it opens with stays on this machine.
// node say/say.ts       waits for the answers. When everything was asked for, LIST holds the images, and AT the moment at which they ran.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Answer, type CodeAnswer, nothing, readAnswer, readCodeAnswer } from "../shared/answer.ts";
import { type Asked, type Payload, oneImage, readEvent } from "../shared/asked.ts";
import { type Lists, readLists } from "../shared/lists.ts";
import { READY, REGISTRY } from "../shared/names.ts";
import { evenOut, handedOver } from "../shared/run.ts";
import { makeKey, unseal } from "../shared/seal.ts";
import { type Finding, type Issue, merge, mergeCode, placeOf } from "./findings.ts";
import { appToken, caller } from "./github.ts";
import { dayOf, judge } from "./judge.ts";
import { type Book, Results, type Said } from "./results.ts";
import { publish, signStatement, takeBack } from "./sign.ts";

const HOURS = 48;
export type Signer = { sign(statement: { name: string; digest: string; type: string; predicate: object }): Promise<number>; takeBack(number: number): Promise<void> };
type Known = { finding: Finding; issue?: Issue };
/** `whole`: this is the round over everything that ran at that moment. It signs nothing. */
type Round = { lists: Lists; results: Results; signer: Signer; now: Date; whole?: { at: string }; code?: CodeAnswer; exception?: Payload["exception"] };

/** What a "ready" holds, word for word as in the contract. It never names a flaw. */
export const readyFor = (answer: Answer, lists: Lists, exceptions: string[], now: Date): { until: string } => ({
  image: answer.image, looked: answer.looked, until: new Date(Date.parse(answer.looked) + HOURS * 3_600_000).toISOString(), rules: lists.rules, exceptions, timestamp: now.toISOString(),
} as { until: string });

/** Takes all answers of one run into our results. Gives back what was said about each image. */
export async function sayAll(answers: Answer[], round: Round): Promise<Said[]> {
  const { lists, results, signer, now, whole, code } = round, today = dayOf(now), all: Said[] = [];
  await results.alone(async () => {
    const book = await results.read();
    tie(book, round);
    const runs = whole && { places: new Set(answers.map(answer => placeOf(answer.name, answer.image))), at: whole.at };
    for (const answer of answers) {
      const place = placeOf(answer.name, answer.image), before = book.said[place];
      const verdict = judge(answer, lists, key => book.findings.get(key)?.finding, now);
      if (verdict.answer !== "not-looked") {
        const known = new Map([...book.findings].map(([key, { finding }]) => [key, finding]));
        for (const [key, finding] of merge(known, { name: answer.name, image: answer.image, looked: answer.looked, seen: verdict.seen }, today, runs)) remember(book, key, finding);
      }
      const said: Said = { image: answer.image, answer: verdict.answer, why: answer.state === "looked" ? null : answer.why, looked: answer.looked, until: before?.until ?? null, ready: before?.ready ?? null };
      // The older "ready" goes first, so there is never one that a newer look has overtaken.
      if (said.ready !== null && (verdict.answer === "holds" || (verdict.answer === "ready" && !whole))) {
        await signer.takeBack(said.ready);
        Object.assign(said, { ready: null, until: null });
      }
      if (verdict.answer === "ready" && !whole) {
        const predicate = readyFor(answer, lists, verdict.exceptions, now);
        said.ready = await signer.sign({ name: `${REGISTRY}/${answer.name}`, digest: answer.image, type: READY, predicate });
        said.until = predicate.until;
      }
      book.said[place] = said;
      all.push(said);
    }
    for (const { name, keys } of code?.repositories ?? []) for (const [key, finding] of mergeCode(new Map([...book.findings].map(([key, { finding }]) => [key, finding])), name, keys, today)) remember(book, key, finding);
    if (whole) for (const place of Object.keys(book.said)) if (!runs!.places.has(place) && now.getTime() - Date.parse(book.said[place]!.looked) > HOURS * 3_600_000) delete book.said[place];
    // What says no comes first, then the answer, then the rest. So Pave never reads an answer whose reason is not there yet.
    const [no, rest] = [true, false].map(holds => [...book.findings.values()].filter(({ finding }) => (finding.holds.length > 0) === holds)) as [Known[], Known[]];
    for (const { finding, issue } of no) await results.write(finding, issue);
    await results.say(book.said, book.saidIn);
    for (const { finding, issue } of rest) await results.write(finding, issue);
  });
  return all;
}

function remember(book: Book, key: string, finding: Finding): void {
  const there = book.findings.get(key);
  if (there) there.finding = finding; else book.findings.set(key, { finding });
}

/** Pave says for which finding an exception was given. It is written there once, only when Security's file is there, and it never moves to another finding. */
function tie(book: Book, { exception, lists, now }: Round): void {
  if (!exception) return;
  const file = lists.exceptions.find(one => one.record === exception.record && one.rule === "SEC-04" && one.ends >= dayOf(now));
  const target = [...book.findings.values()].find(({ issue }) => issue?.number === exception.finding)?.finding;
  if (!file || !target || target.kind !== "flaw") return;
  const taken = [...book.findings.values()].some(({ finding }) => Object.values(finding.exceptions).includes(file.record));
  if (!taken) target.exceptions[file.app] = file.record;
}

if (import.meta.main && process.argv[2] === "key") {
  const { open, lock } = makeKey();
  writeFileSync(join(process.env["RUNNER_TEMP"]!, "open"), open, { mode: 0o600 });
  mkdirSync("work/key", { recursive: true });
  writeFileSync("work/key/key", lock);
} else if (import.meta.main) {
  const payload = readEvent(), one = oneImage(payload), images = one ? [one] : JSON.parse(process.env["LIST"] || "[]") as Asked[];
  const open = readFileSync(join(process.env["RUNNER_TEMP"]!, "open"), "utf8"), lists = readLists("guardrails", "images"), api = caller(process.env["GH_TOKEN"]!);
  console.log("Waiting for the answer of the job that opens the image.");
  const answers: Answer[] = [], end = Date.now() + (one ? 45 : 75) * 60_000; // one end for all: an answer that never comes must not use up the time of the others
  for (const [number, asked] of images.entries()) {
    try {
      answers.push(readAnswer(unseal(await handedOver(`answer-${number}`, end), open, `${process.env["GITHUB_RUN_ID"]} ${number}`), asked));
    } catch {
      answers.push(nothing(asked, "not-looked", "broken")); // no answer, or one that does not fit the form
    }
  }
  let code: CodeAnswer | undefined;
  if (!one) try { code = readCodeAnswer(unseal(await handedOver("answer-code", end), open, `${process.env["GITHUB_RUN_ID"]} code`)); } catch { /* not looked at, and that makes this run red */ }
  const started = Date.now(), app = caller(await appToken());
  const said = await sayAll(answers, {
    lists, results: new Results(app), now: new Date(), ...(one ? {} : { whole: { at: process.env["AT"] ?? "" } }), code, exception: payload.exception,
    signer: { sign: async statement => publish(api, await signStatement(statement)), takeBack: number => takeBack(app, number) },
  });
  await evenOut(started, 2); // time enough for some hundred findings, so their number does not show
  console.log("Done. What came out stands behind our sign-in.");
  // Porthos itself is broken when it could look at nothing: then this run is red. It is not when one image can't be read or was refused.
  const blind = said.length > 0 && answers.every(answer => ["list-missing", "list-too-old", "test-missed", "broken"].includes(answer.why ?? ""));
  if (blind || (!one && !code?.repositories.some(each => each.looked))) process.exitCode = 1;
}
