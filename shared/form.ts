// Holds a value against a JSON Schema. Knows only the words that our own schemas use, and stops at any other, so that nothing is passed over in silence.
export type Schema = { [word: string]: unknown };

const TELLS = ["$schema", "$id", "title", "description"];
const KNOWN = ["type", "enum", "pattern", "minimum", "maximum", "maxItems", "items", "required", "properties", "additionalProperties"];

const kind = (value: unknown): string => value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;

/** What is wrong, with the place. Empty when it fits. It names places and never repeats a value. */
export function misfits(value: unknown, schema: Schema, at = "answer"): string[] {
  for (const word of Object.keys(schema)) if (!TELLS.includes(word) && !KNOWN.includes(word)) throw new Error(`our own form uses a word that the check does not know: ${word}`);
  const types = schema["type"] === undefined ? undefined : [schema["type"]].flat() as string[], is = kind(value);
  if (types && !types.includes(is) && !(is === "integer" && types.includes("number"))) return [`${at} is ${is}`];
  if (Array.isArray(schema["enum"]) && !schema["enum"].includes(value)) return [`${at} is not one of the words we know`];
  if (typeof value === "string" && typeof schema["pattern"] === "string" && !new RegExp(schema["pattern"], "u").test(value)) return [`${at} has a wrong form`];
  if (typeof value === "number" && (value < (schema["minimum"] as number ?? -Infinity) || value > (schema["maximum"] as number ?? Infinity))) return [`${at} is too small or too large`];
  if (Array.isArray(value)) {
    if (value.length > (schema["maxItems"] as number ?? Infinity)) return [`${at} has too many lines`];
    return value.flatMap((item, n) => misfits(item, (schema["items"] ?? {}) as Schema, `${at}[${n}]`)).slice(0, 5);
  }
  if (is !== "object") return [];
  const has = value as Record<string, unknown>, may = (schema["properties"] ?? {}) as Record<string, Schema>;
  return [
    ...((schema["required"] ?? []) as string[]).filter(key => !Object.hasOwn(has, key)).map(key => `${at}.${key} is missing`),
    ...(schema["additionalProperties"] === false ? Object.keys(has).filter(key => !Object.hasOwn(may, key)).map(() => `${at} has a field too many`) : []),
    ...Object.entries(may).filter(([key]) => Object.hasOwn(has, key)).flatMap(([key, sub]) => misfits(has[key], sub, `${at}.${key}`)),
  ].slice(0, 5);
}
