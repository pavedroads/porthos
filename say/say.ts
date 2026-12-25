// The second job: takes the short answers, writes down what they mean in security-scanning-results, and signs "ready" when Pave asked and nothing stands against it.
// Here is the only right to write and to sign. So nothing runs here that somebody else wrote, and nothing of an image comes here but the short answer.
// node say/say.ts key   makes the lock for this run. What it opens with stays on this machine.
// node say/say.ts       waits for the answers. AT is the moment at which this run began. When everything was asked for, LIST holds the images that ran then, and NUMBERS which job looks at which.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Answer, type CodeAnswer, nothing, readAnswer, readCodeAnswer } from "../shared/answer.ts";
import { type Homes, calledNow } from "../shared/apps.ts";
import { type Asked, type Payload, numbersOf, oneImage, readEvent } from "../shared/asked.ts";
import { handbookIn } from "../shared/handbook.ts";
import { type Lists, readLists } from "../shared/lists.ts";
import { READY, REGISTRY, isOthers } from "../shared/names.ts";
import { evenOut, handedOver } from "../shared/run.ts";
import { LENGTH, makeKey, unseal } from "../shared/seal.ts";
import { signersOf } from "../shared/signers.ts";
import { type Finding, type Issue, codeOf, merge, mergeCode, mergeUnseen, placeOf } from "./findings.ts";
import { appToken, caller } from "./github.ts";
import { dayOf, judge, keyName } from "./judge.ts";
import { theirs } from "./others.ts";
import { type Book, Results, type Said } from "./results.ts";
import { publish, readyFor as readyAt, signStatement, takeBack } from "./sign.ts";

const HOURS = 48;
export type Signer = { sign(statement: { name: string; digest: string; type: string; predicate: object }): Promise<number>; takeBack(number: number): Promise<void>; /** The numbers of every "ready" that GitHub keeps for this image. */ there(digest: string): Promise<number[]> };
type Known = { finding: Finding; issue?: Issue };
/** `whole`: this is the round over everything that ran at that moment. It signs nothing. `files`: which files name an image that others made. */
type Round = { lists: Lists; results: Results; signer: Signer; now: Date; whole?: { at: string }; files?: Record<string, string[]>; code?: CodeAnswer; exception?: Payload["exception"] };

/** What a "ready" holds, word for word as in the contract. It never names a flaw. */
export const readyFor = (answer: Answer, lists: Lists, exceptions: string[], now: Date): { until: string } => ({
  image: answer.image, looked: answer.looked, until: new Date(Math.min(Date.parse(answer.looked), now.getTime()) + HOURS * 3_600_000).toISOString(), rules: lists.rules, exceptions, timestamp: now.toISOString(),
} as { until: string });

/** Takes all answers of one run into our results. Gives back what was said about each image. */
export async function sayAll(answers: Answer[], round: Round): Promise<Said[]> {
  const { lists, results, signer, now, whole } = round, today = dayOf(now), all: Said[] = [], failed: unknown[] = [];
  /** Takes back every "ready" of an image that may not count any more. When GitHub does not do it, the number stays written down for the next round, and this run ends red. */
  const back = async (said: Said, numbers: number[]): Promise<void> => {
    try {
      for (const number of new Set(numbers)) await signer.takeBack(number);
      Object.assign(said, { ready: null, until: null });
    } catch (error) { failed.push(error); }
  };
  await results.alone(async () => {
    const book = await results.read(), known = (): Map<string, Finding> => new Map([...book.findings].map(([key, { finding }]) => [key, finding]));
    tie(book, round);
    const runs = whole && { places: new Set(answers.map(answer => placeOf(answer.name, answer.image))), at: whole.at };
    for (const answer of answers) {
      const place = placeOf(answer.name, answer.image), before = book.said[place];
      if (isOthers(answer.name)) {
        // Others signed it, and nobody asks us before it starts. So there is no "ready" and no "not ready", only what Platform should renew.
        const { name, image, looked, why } = answer, could = answer.state === "looked", said: Said = { image, answer: could ? "looked" : "not-looked", why, looked, until: null, ready: null };
        if (could) for (const [key, finding] of merge(known(), { name, image, looked, seen: theirs(answer, round.files?.[place]) }, today, runs)) remember(book, key, finding);
        book.said[place] = said;
        all.push(said);
        continue;
      }
      for (const key of answer.keys) rename(book, `key ${answer.name} ${key.kind} ${key.at}`, keyName(answer.name, key));
      const verdict = judge(answer, lists, key => book.findings.get(key)?.finding, now);
      if (verdict.answer !== "not-looked") for (const [key, finding] of merge(known(), { name: answer.name, image: answer.image, looked: answer.looked, seen: verdict.seen }, today, runs)) remember(book, key, finding);
      const said: Said = { image: answer.image, answer: verdict.answer, why: answer.state === "looked" ? null : answer.why, looked: answer.looked, until: before?.until ?? null, ready: before?.ready ?? null };
      if (verdict.answer === "holds") await back(said, [...(said.ready === null ? [] : [said.ready]), ...await signer.there(answer.image).catch(error => { failed.push(error); return []; })]);
      if (verdict.answer === "ready" && !whole) await sign(answer, said, verdict.exceptions, round, book, place);
      book.said[place] = said;
      all.push(said);
    }
    if (whole) {
      const found = round.code ?? nobodyLooked(book, now), there = found.repositories.map(one => one.name), code = { ...found, repositories: found.repositories.map(one => ({ ...one, name: calledNow(lists.homes, one.name, there) })) };
      for (const { name, keys } of code.repositories) for (const key of keys) rename(book, `key ${codeOf(name)} ${key.kind} ${key.at.replace(/:\d+$/, "")}`, keyName(codeOf(name), key));
      for (const [key, finding] of [...mergeCode(known(), code, today), ...mergeUnseen(known(), answers.filter(one => isOthers(one.name)), today)]) remember(book, key, finding);
      for (const { name, part, looked, more } of code.repositories) {
        const line = part === "ours" ? undefined : book.said[codeOf(name)], good = looked && more === 0;
        if (!line || (line.answer === "looked" && !good)) book.said[codeOf(name)] = { image: "", answer: looked ? "looked" : "not-looked", why: good ? null : looked ? "more-keys" : part === "ours" ? "broken" : "pull-requests-from-outside", looked: code.looked, until: null, ready: null };
      }
      // Nobody looks any more at an image that has left everything that runs. So a "ready" for it must not count until its end either.
      for (const [place, said] of Object.entries(book.said)) if (!runs!.places.has(place) && said.ready !== null && said.looked < whole.at) await back(said, [said.ready]);
      for (const place of Object.keys(book.said)) if (!runs!.places.has(place) && now.getTime() - Date.parse(book.said[place]!.looked) > HOURS * 3_600_000) delete book.said[place];
    }
    // What says no comes first, then the answer, then the rest. So Pave never reads an answer whose reason is not there yet.
    const [no, rest] = [true, false].map(holds => [...book.findings.values()].filter(({ finding }) => (finding.holds.length > 0) === holds)) as [Known[], Known[]];
    for (const { finding, issue } of no) await results.write(finding, issue);
    await results.say(book);
    for (const { finding, issue } of rest) await results.write(finding, issue);
  });
  if (failed.length > 0) throw failed[0];
  return all;
}

/** Signs, writes the number down at once, and only then takes the older one back. So there is no moment without a "ready", and no "ready" that nobody knows of. When it can't be signed, nobody has said yes, and the older one counts until its end. */
async function sign(answer: Answer, said: Said, exceptions: string[], { lists, results, signer, now }: Round, book: Book, place: string): Promise<void> {
  const predicate = readyFor(answer, lists, exceptions, now), older = [...(said.ready === null ? [] : [said.ready]), ...await signer.there(answer.image).catch(() => [])];
  try {
    said.ready = await signer.sign({ name: `${REGISTRY}/${answer.under}`, digest: answer.image, type: READY, predicate });
    said.until = predicate.until;
  } catch {
    Object.assign(said, { answer: "not-looked", why: "not-signed" });
    return;
  }
  book.said[place] = said;
  await results.say(book);
  for (const number of new Set(older)) if (number !== said.ready) await signer.takeBack(number);
}

/** The job that looks for keys has handed over nothing. Then nobody has looked at any repository that we know of. */
const nobodyLooked = (book: Book, now: Date): CodeAnswer => {
  const names = Object.keys(book.said).filter(place => place.startsWith("code/")).map(place => place.slice("code/".length));
  return { looked: now.toISOString(), repositories: (names.length > 0 ? names : ["all"]).map(name => ({ name, part: "ours", looked: false, keys: [], more: 0 })) };
};

/** Until 25 December 2026, 05:00, a key was named after its place. The finding stays the same one under its new name, with its label. */
function rename(book: Book, old: string, name: string): void {
  const there = book.findings.get(old);
  if (!there || old === name || book.findings.has(name)) return;
  book.findings.delete(old);
  book.findings.set(name, { ...there, finding: { ...there.finding, key: name } });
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

/** Opens what one job handed over: one locked answer behind the other. One that is missing or does not fit the form counts as not looked at. */
export function answersIn(handed: Buffer | undefined, numbers: number[], images: Asked[], homes: Homes, open: string, run: string, between: { from: number; to: number }): Answer[] {
  return numbers.map((number, n) => {
    const { name, image, repository } = images[number]!, who = { name, image };
    try { return readAnswer(unseal(handed!.subarray(n * LENGTH, (n + 1) * LENGTH), open, `${run} ${number}`), { ...who, under: signersOf(name, homes, repository).map(one => one.under) }, between); } catch { return nothing(who, "not-looked", "broken"); }
  });
}

if (import.meta.main && process.argv[2] === "key") {
  const { open, lock } = makeKey();
  writeFileSync(join(process.env["RUNNER_TEMP"]!, "open"), open, { mode: 0o600 });
  mkdirSync("work/key", { recursive: true });
  writeFileSync("work/key/key", lock);
} else if (import.meta.main) {
  const began = process.env["AT"] ?? "", payload = readEvent(), one = oneImage(payload), images = one ? [one] : JSON.parse(process.env["LIST"] || "[]") as Asked[];
  const open = readFileSync(join(process.env["RUNNER_TEMP"]!, "open"), "utf8"), lists = readLists("security-guardrails", "platform-images", "org"), api = caller(process.env["GH_TOKEN"]!);
  console.log("Waiting for the answer of the job that opens the image.");
  const answers: Answer[] = [], end = Date.now() + (one ? 45 : 75) * 60_000; // one end for all: an answer that never comes must not use up the time of the others
  for (const job of one ? ["0"] : JSON.parse(process.env["NUMBERS"] || "[]") as string[]) {
    const handed = await handedOver(`answer-${job}`, end).catch(() => undefined);
    answers.push(...answersIn(handed, numbersOf(job), images, lists.homes, open, process.env["GITHUB_RUN_ID"]!, { from: Date.parse(began), to: Date.now() }));
  }
  let code: CodeAnswer | undefined;
  if (!one) try { code = readCodeAnswer(unseal(await handedOver("answer-code", end), open, `${process.env["GITHUB_RUN_ID"]} code`), { from: Date.parse(began), to: Date.now() }); } catch { /* not looked at, and that makes this run red */ }
  const started = Date.now();
  // Whether GitHub takes this run for the App is the same whatever came out. So this one reason may stand here, and nobody has to guess it.
  const token = await appToken().catch((error: Error) => { console.log(error.message); });
  let written = token !== undefined;
  if (token) try {
    const app = caller(token), files = Object.fromEntries(images.map(each => [placeOf(each.name, each.image), each.files ?? []]));
    await sayAll(answers, {
      lists, results: Object.assign(new Results(app), { handbook: handbookIn("specs"), homes: lists.homes }), now: new Date(), ...(one ? {} : { whole: { at: began } }), files, code, exception: payload.exception,
      signer: { sign: async statement => publish(api, await signStatement(statement)), takeBack: number => takeBack(app, number), there: digest => readyAt(app, digest) },
    });
  } catch { written = false; } // what went wrong is not said here: "a signature could not be taken back" would tell a stranger that there was a no
  await evenOut(started, one ? 2 : 5); // time enough for some hundred findings, so their number does not show
  console.log(written ? "Done. What came out stands behind our sign-in." : "Porthos could not write everything down. Ask for another look, or wait for the next round.");
  // Porthos itself is broken when it could look at nothing: then this run is red. It is not when one image can't be read or was refused.
  const blind = answers.length > 0 && answers.every(answer => ["list-missing", "list-too-old", "test-missed", "broken"].includes(answer.why ?? ""));
  if (!written || blind || (!one && !code?.repositories.some(each => each.looked))) process.exitCode = 1;
}
