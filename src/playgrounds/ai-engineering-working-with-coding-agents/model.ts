// After this, the reader can answer: where does my time go when an agent writes the code, which
// check fits which part, and when is one large run slower than writing it by hand?
// Plain arithmetic with invented parts of one feature. Mistakes follow the number of lines; each
// check catches a share of them. By hand no mistakes are counted, which flatters that side.

export type Check = "test" | "look" | "none";
export const CHECKS: Record<Check, string> = { test: "Test first", look: "Look at it", none: "Trust it" };
export interface Part { id: string; name: string; lines: number; testMin: number; testCatch: number; lookCatch: number; /** minutes to look, when it is a thing to see and not code to read */ see?: number }
export const PARTS: Part[] = [
  { id: "total", name: "Calculate the new total", lines: 120, testMin: 15, testCatch: 0.9, lookCatch: 0.5 },
  { id: "expired", name: "Reject expired codes", lines: 60, testMin: 10, testCatch: 0.9, lookCatch: 0.5 },
  { id: "once", name: "One use, also in two tabs", lines: 90, testMin: 25, testCatch: 0.85, lookCatch: 0.25 },
  { id: "api", name: "API for the page", lines: 150, testMin: 15, testCatch: 0.9, lookCatch: 0.5 },
  { id: "page", name: "The page", lines: 240, testMin: 90, testCatch: 0.4, lookCatch: 0.85, see: 10 },
  { id: "mail", name: "The email", lines: 80, testMin: 40, testCatch: 0.4, lookCatch: 0.9, see: 10 },
];
export const LINES = PARTS.reduce((n, p) => n + p.lines, 0);
export const WHOLE_CATCH = 0.35, WHOLE_RUN = 40, PART_RUN = 5, FIX = 10; // shares and minutes
export interface You { rate: number; speed: number; escape: number; hand: number }
/** Mistakes in 100 lines, lines read in an hour, minutes for an escaped mistake, hours by hand. */
export const YOU: You = { rate: 1, speed: 200, escape: 90, hand: 10 };
export interface Bill { agent: number; prepare: number; read: number; fix: number; later: number; escaped: number; total: number }
const add = (b: Omit<Bill, "total">): Bill => ({ ...b, total: b.agent + b.prepare + b.read + b.fix + b.later });
export function whole(y: You): Bill {
  const m = LINES / 100 * y.rate, caught = m * WHOLE_CATCH;
  return add({ agent: WHOLE_RUN, prepare: 0, read: LINES / y.speed * 60, fix: caught * FIX, later: (m - caught) * y.escape, escaped: m - caught });
}
export function part(p: Part, c: Check, y: You): Bill {
  const m = p.lines / 100 * y.rate, caught = m * (c === "test" ? p.testCatch : c === "look" ? p.lookCatch : 0), reading = p.lines / y.speed * 60;
  return add({ agent: PART_RUN, prepare: c === "test" ? p.testMin : 0, read: c === "none" ? 0 : c === "test" ? reading / 2 : p.see ?? reading, fix: caught * FIX, later: (m - caught) * y.escape, escaped: m - caught });
}
export type Picks = Record<string, Check>;
export function split(picks: Picks, y: You): Bill {
  const parts = PARTS.map((p) => part(p, picks[p.id], y)), sum = (k: keyof Bill) => parts.reduce((n, b) => n + b[k], 0);
  return add({ agent: sum("agent"), prepare: sum("prepare"), read: sum("read"), fix: sum("fix"), later: sum("later"), escaped: sum("escaped") });
}
export const best = (p: Part, y: You): Check => (Object.keys(CHECKS) as Check[]).reduce((a, b) => part(p, b, y).total < part(p, a, y).total ? b : a);

export interface State extends You { ran: boolean; cut: boolean; picks: Picks; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "cut" } | { type: "pick"; id: string; check: Check } | { type: "set"; name: keyof You; value: number } | { type: "reset" };
const LIMIT: Record<keyof You, [number, number]> = { rate: [0, 20], speed: [20, 2000], escape: [0, 6000], hand: [0, 200] };
export const init = (): State => ({ ...YOU, ran: false, cut: false, picks: Object.fromEntries(PARTS.map((p) => [p.id, "look" as Check])), prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true };
    case "cut": return { ...s, ran: true, cut: true };
    case "pick": return { ...s, picks: { ...s.picks, [a.id]: a.check } };
    case "set": { const [lo, hi] = LIMIT[a.name]; return { ...s, [a.name]: Number.isFinite(a.value) ? Math.min(hi, Math.max(lo, a.value)) : lo }; }
    case "reset": return init();
  }
}
