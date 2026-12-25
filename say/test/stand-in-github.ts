// Plays security-scanning-results at GitHub: issues, labels, and nothing else. Whoever calls is the App porthos.
import type { Call } from "../github.ts";
import { US } from "../../shared/names.ts";

export type Row = { number: number; title: string; body: string; state: "open" | "closed"; labels: { name: string }[]; user: { login: string; type: string } };

export class StandIn {
  issues: Row[] = [];
  /** Like GitHub, the list shows a new issue late: only after so many calls. One issue alone is there at once. */
  late = 0;
  born = new Map<number, number>();
  labels = new Map<string, string>();
  calls: string[] = [];

  /** Somebody opens an issue. Without a name it is Porthos itself. */
  open(title: string, body: string, labels: string[] = [], login = US, type = "Bot"): Row {
    const row: Row = { number: Math.max(0, ...this.issues.map(one => one.number), ...this.gone) + 1, title, body, state: "open", labels: labels.map(name => ({ name })), user: { login, type } };
    this.issues.push(row);
    this.born.set(row.number, this.calls.length);
    return row;
  }

  /** The owner deletes an issue for good. Its number never comes back. */
  gone = new Set<number>();
  delete(number: number): void {
    this.issues = this.issues.filter(one => one.number !== number);
    this.gone.add(number);
  }

  call: Call = async (method, path, body: any) => {
    this.calls.push(`${method} ${path}`);
    const [, rest = ""] = path.split("/repos/pavedroads/security-scanning-results"), [, label] = rest.match(/^\/labels\/(.+)$/) ?? [], [, number] = rest.match(/^\/issues\/(\d+)$/) ?? [];
    if (method === "POST" && rest === "/labels") return this.labels.has(body.name) ? { status: 422, json: {} } : (this.labels.set(body.name, body.description), { status: 201, json: {} });
    if (label && method === "GET") return this.labels.has(label) ? { status: 200, json: { description: this.labels.get(label) } } : { status: 404, json: {} };
    if (label && method === "PATCH") return { status: this.labels.has(label) ? (this.labels.set(label, body.description), 200) : 404, json: {} };
    if (label && method === "DELETE") return { status: this.labels.delete(label) ? 204 : 404, json: undefined };
    if (method === "GET" && rest.startsWith("/issues?")) {
      const page = Number(new URLSearchParams(rest.split("?")[1]).get("page"));
      const known = this.issues.filter(one => this.calls.length - this.born.get(one.number)! >= this.late);
      return { status: 200, json: structuredClone(known.slice((page - 1) * 100, page * 100)) };
    }
    if (method === "POST" && rest === "/issues") return { status: 201, json: this.open(body.title, body.body, body.labels) };
    const row = this.issues.find(one => one.number === Number(number));
    if (method === "GET" && number) return row ? { status: 200, json: structuredClone(row) } : { status: this.gone.has(Number(number)) ? 410 : 404, json: {} };
    if (method === "PATCH" && row) {
      for (const key of ["title", "body", "state"] as const) if (body[key] !== undefined) row[key] = body[key];
      if (body.labels) row.labels = body.labels.map((name: string) => ({ name }));
      return { status: 200, json: row };
    }
    throw new Error(`the stand-in does not know ${method} ${path}`);
  };
}
