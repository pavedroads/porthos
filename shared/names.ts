// Our own names, and the forms of what others hand to us. Who has to have signed what stands in signers.ts.
export const ORGANISATION = "pavedroads";
/** The number of our organisation at GitHub. A name can change hands, a number can't. */
export const NUMBER = "372887418";
export const REGISTRY = "ghcr.io/pavedroads";
export const HERE = "pavedroads/security-scanning";
export const RESULTS = "pavedroads/security-scanning-results";
/** What Porthos signs in as, and the only one whose findings count. */
export const US = "pavedroads-porthos[bot]";
/** The only one who may start a look. */
export const PAVE = "pavedroads-pave[bot]";

export const BUILD_RECORD = "https://slsa.dev/provenance/v1";
export const PARTS_LIST = "https://spdx.dev/Document/v2.3";
export const COPY = "https://pavedroads.dev/evidence/copy/v1";
export const READY = "https://pavedroads.dev/evidence/ready/v1";

export const isDigest = (text: unknown): text is string => typeof text === "string" && /^sha256:[0-9a-f]{64}$/.test(text);
/** An app, a program of ours, or images/<card>. */
export const isName = (text: unknown): text is string => typeof text === "string" && /^(images\/)?[a-z0-9][a-z0-9-]{0,39}$/.test(text);
/** Stands in front when a file names an image only by its number. No registry has this name, and none ever will. */
export const NOWHERE = "unknown.invalid";
/** An image that others made, with the registry in front: quay.io/keycloak/keycloak:26.8.4. */
export const isOthers = (text: unknown): text is string => typeof text === "string" && text.length <= 200 && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[a-z0-9._-]+)+(:[\w.-]{1,128})?$/.test(text);
