// Which of two versions is newer? Enough for what one maker writes about one package: go1.27.4 and 1.27.5, v0.63.0 and 0.64.0, 1.1.1w-0+deb11u1 and 1.1.1w-0+deb11u2.
const pieces = (text: string): string[] => text.toLowerCase().replace(/^(go|v)(?=\d)/, "").match(/\d+|[a-z]+|~/g) ?? [];
const isNumber = (text: string | undefined): boolean => /^\d+$/.test(text ?? "");

export function isNewer(one: string, than: string): boolean {
  const [a, b] = [pieces(one), pieces(than)];
  for (let n = 0; n < Math.max(a.length, b.length); n++) {
    const [mine, other] = [a[n], b[n]];
    if (mine === other) continue;
    // 1.27.0 comes after 1.27.0-rc.1, and before 1.27.0.1
    if (mine === undefined) return !isNumber(other);
    if (other === undefined) return isNumber(mine);
    if (isNumber(mine) && isNumber(other)) { if (BigInt(mine) === BigInt(other)) continue; return BigInt(mine) > BigInt(other); }
    return isNumber(mine) !== isNumber(other) ? isNumber(mine) : mine > other;
  }
  return false;
}

/** The version that mends a flaw with the smallest step: the first one after what is there. A maker often mends several lines at once, such as 1.26.12 and 1.27.5. */
export const nextOf = (has: string, versions: string[]): string | undefined =>
  versions.filter(one => isNewer(one, has)).sort((a, b) => isNewer(a, b) ? 1 : -1)[0] ?? versions.at(-1);
