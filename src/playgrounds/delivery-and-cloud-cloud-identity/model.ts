// The policy of a report job, its real calls, and a thief who takes the job over.
//
// After this, the reader can answer: an allow for everything and a deny match, who wins? (The deny.)
// And: how do I get rid of a star? (Look at the calls over a full cycle, allow these, and watch the
// right to hand on a role, which goes around every deny.)
//
// A small model of the usual rules: default no, allow opens, explicit deny wins. No real cloud.
// Pure state + step, tested in tests/delivery-and-cloud-cloud-identity.test.ts.

export type StmtId = "star" | "read" | "write" | "list" | "deny" | "pass";
export interface Stmt { id: StmtId; name: string; effect: "allow" | "deny"; rules: [action: string, resource: string][] }
export const STATEMENTS: Stmt[] = [
  { id: "star", name: "Allow everything, for now", effect: "allow", rules: [["*", "*"]] },
  { id: "read", name: "Allow reading invoices", effect: "allow", rules: [["read", "invoices/*"]] },
  { id: "write", name: "Allow writing reports", effect: "allow", rules: [["write", "reports/*"]] },
  { id: "list", name: "Allow listing the archive", effect: "allow", rules: [["list", "archive/*"]] },
  { id: "pass", name: "Allow starting machines with any role", effect: "allow", rules: [["start", "machine"], ["pass", "role/*"]] },
  { id: "deny", name: "Never delete invoices", effect: "deny", rules: [["delete", "invoices/*"]] },
];
export interface Call { id: string; action: string; resource: string; who: "job" | "thief"; lastSeen?: number; count90?: number }
export const CALLS: Call[] = [
  { id: "r", action: "read", resource: "invoices/2026-12.pdf", who: "job", lastSeen: 0, count90: 108360 },
  { id: "w", action: "write", resource: "reports/today.csv", who: "job", lastSeen: 0, count90: 90 },
  { id: "l", action: "list", resource: "archive/2026", who: "job", lastSeen: 23, count90: 3 },
  { id: "d", action: "delete", resource: "invoices/2026-12.pdf", who: "thief" },
  { id: "c", action: "read", resource: "customers/cards.csv", who: "thief" },
  { id: "o", action: "write", resource: "website/index.html", who: "thief" },
  { id: "k", action: "create", resource: "key/for-later", who: "thief" },
];
const match = (p: string, v: string) => (p.endsWith("*") ? v.startsWith(p.slice(0, -1)) : v === p);
export interface Decision { ok: boolean; by: StmtId | null; via: "own" | "machine" }
/** One call with the job's own role. */
export function decide(on: Set<StmtId>, action: string, resource: string): Decision {
  const hits = STATEMENTS.filter((s) => on.has(s.id) && s.rules.some(([a, r]) => match(a, action) && match(r, resource)));
  const deny = hits.find((s) => s.effect === "deny");
  if (deny) return { ok: false, by: deny.id, via: "own" };
  return { ok: hits.length > 0, by: hits[0]?.id ?? null, via: "own" };
}
/** A thief also tries the detour: start a machine that acts with a stronger role. */
export function attempt(on: Set<StmtId>, c: Call): Decision {
  const own = decide(on, c.action, c.resource);
  if (own.ok || c.who === "job") return own;
  const start = decide(on, "start", "machine"), pass = decide(on, "pass", "role/admin");
  return start.ok && pass.ok ? { ok: true, by: pass.by, via: "machine" } : own;
}
export const jobWorks = (on: Set<StmtId>) => CALLS.filter((c) => c.who === "job" && attempt(on, c).ok).length;
export const thiefGets = (on: Set<StmtId>) => CALLS.filter((c) => c.who === "thief" && attempt(on, c).ok).length;
export const seenIn = (days: number) => CALLS.filter((c) => c.who === "job" && c.lastSeen! < days);

export interface State { on: StmtId[]; days: number; call: string; sawBoth: boolean }
export type Action = { type: "toggle"; id: StmtId } | { type: "days"; value: number } | { type: "call"; id: string } | { type: "reset" };
export const init = (): State => ({ on: ["star"], days: 7, call: "d", sawBoth: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "toggle": {
      const on = s.on.includes(a.id) ? s.on.filter((x) => x !== a.id) : [...s.on, a.id];
      return { ...s, on, sawBoth: s.sawBoth || (on.includes("star") && on.includes("deny")) };
    }
    case "days": return { ...s, days: a.value };
    case "call": return { ...s, call: a.id };
  }
}
