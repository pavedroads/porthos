// What a run was asked for. Pave starts it with {app, image} for one image, and with nothing for everything that runs.
import { readFileSync } from "node:fs";
import { named } from "./apps.ts";
import { isDigest, isName, isOthers } from "./names.ts";

/** `version`: the name that this image has in the registry, when a file in `platform-deployments` says so. `repository`: who builds this program, when a tool.yaml says so. An image that others made has its whole name here, such as quay.io/keycloak/keycloak:26.8.4, and `files` are those in the package of the clusters that name it. */
export type Asked = { name: string; image: string; version?: string; repository?: string; files?: string[] };
/** `exception`: E-12 was given for the finding with this number in security-scanning-results. Only Pave can say it, and only here. */
export type Payload = { app?: unknown; image?: unknown; exception?: { record?: unknown; finding?: unknown } };

export function readEvent(file = process.env["GITHUB_EVENT_PATH"] ?? ""): Payload {
  const event = JSON.parse(readFileSync(file, "utf8")) as { client_payload?: Payload | null };
  return event.client_payload ?? {};
}

/** Nothing when everything was asked for. Whoever says the name of a repository means the app that lives in it. */
export function oneImage(payload: Payload): Asked | undefined {
  if (payload.app === undefined && payload.image === undefined) return undefined;
  if (!isName(payload.app) || !isDigest(payload.image)) throw new Error("the ask names no app and no digest");
  return { name: named(payload.app), image: payload.image };
}

/** The image with this number: the one that was asked for, or a line of the list that the first job made (LIST). */
export function asked(number: number): Asked {
  const one = oneImage(readEvent()) ?? (JSON.parse(process.env["LIST"] || "[]") as Asked[])[number];
  if (!one || !(isName(one.name) || isOthers(one.name)) || !isDigest(one.image) || ![one.version, one.repository].every(word => /^[\w.-]{1,40}$/.test(word ?? "none"))) throw new Error("there is no image with this number");
  return one;
}

/** A job looks at one image of ours, "7", or at some that others made, "41-54". */
export function numbersOf(job: string): number[] {
  const [, first, last = first] = job.match(/^(\d{1,3})(?:-(\d{1,3}))?$/) ?? [];
  if (first === undefined || Number(last) < Number(first)) throw new Error("this names no image");
  return Array.from({ length: Number(last) - Number(first) + 1 }, (_, n) => Number(first) + n);
}
