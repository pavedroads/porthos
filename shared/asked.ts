// What a run was asked for. Pave starts it with {app, image} for one image, and with nothing for everything that runs.
import { readFileSync } from "node:fs";
import { isDigest, isName } from "./names.ts";

/** `version`: the name that this image has in the registry, when a file in `deployments` says so. `repository`: who builds this program, when a tool.yaml says so. */
export type Asked = { name: string; image: string; version?: string; repository?: string };
/** `exception`: E-12 was given for the finding with this number in porthos-results. Only Pave can say it, and only here. */
export type Payload = { app?: unknown; image?: unknown; exception?: { record?: unknown; finding?: unknown } };

export function readEvent(file = process.env["GITHUB_EVENT_PATH"] ?? ""): Payload {
  const event = JSON.parse(readFileSync(file, "utf8")) as { client_payload?: Payload | null };
  return event.client_payload ?? {};
}

/** Nothing when everything was asked for. */
export function oneImage(payload: Payload): Asked | undefined {
  if (payload.app === undefined && payload.image === undefined) return undefined;
  if (!isName(payload.app) || !isDigest(payload.image)) throw new Error("the ask names no app and no digest");
  return { name: payload.app, image: payload.image };
}

/** The image with this number: the one that was asked for, or a line of the list that the first job made (LIST). */
export function asked(number: number): Asked {
  const one = oneImage(readEvent()) ?? (JSON.parse(process.env["LIST"] || "[]") as Asked[])[number];
  if (!one || !isName(one.name) || !isDigest(one.image) || ![one.version, one.repository].every(word => /^[\w.-]{1,40}$/.test(word ?? "none"))) throw new Error("there is no image with this number");
  return one;
}
