// After this, the reader can answer: with a dozen possible causes and time for five checks,
// which check should I run next?
// Twelve causes, one of them true. A question splits the causes that are left into two groups.
// Checking one cause directly removes only that cause, unless it is the right one.

export type Place = "gateway" | "checkout" | "behind";
export interface Cause { id: string; name: string; place: Place; changed: boolean; instant: boolean; oneZone: boolean }
const cause = (id: string, name: string, place: Place, changed: boolean, instant: boolean, oneZone: boolean): Cause => ({ id, name, place, changed, instant, oneZone });
export const CAUSES: Cause[] = [
  cause("cert", "Expired certificate", "gateway", false, true, true),
  cause("lb", "Traffic sent to a dead instance", "gateway", false, true, false),
  cause("limit", "New rate limit", "gateway", true, true, false),
  cause("dns", "Slow DNS lookups", "gateway", false, false, false),
  cause("release", "Release v88", "checkout", true, true, false),
  cause("pool", "Connection pool is full", "checkout", false, false, true),
  cause("flag", "Split-payment flag", "checkout", true, false, false),
  cause("cache", "Bad entries in the price cache", "checkout", false, true, true),
  cause("config", "New timeout setting", "behind", true, false, false),
  cause("db", "Slow database query", "behind", false, false, false),
  cause("card", "Card provider refuses calls", "behind", false, true, false),
  cause("fraud", "Fraud service overloaded", "behind", false, false, true),
];
export const PLACE_NAME: Record<Place, string> = { gateway: "At the gateway", checkout: "In checkout", behind: "Behind checkout" };
/** Something that changed is four times as likely. Four changed causes then hold two thirds of the chance. */
export const weight = (c: Cause) => (c.changed ? 4 : 1);
const mass = (cs: Cause[]) => cs.reduce((a, c) => a + weight(c), 0);

export interface Question { id: string; ask: string; yes: string; no: string; test: (c: Cause) => boolean }
export const QUESTIONS: Question[] = [
  { id: "change", ask: "Did it start with a change?", yes: "Yes. The failures start in the same minute as a change on this path.", no: "No. The failures began hours after the last change on this path.", test: (c) => c.changed },
  { id: "gateway", ask: "Do failing orders get past the gateway?", yes: "Yes. The trace shows them reaching checkout.", no: "No. Checkout never sees them.", test: (c) => c.place !== "gateway" },
  { id: "checkout", ask: "Do failing orders get past checkout?", yes: "Yes. They fail in a call that checkout makes.", no: "No. They fail before any call leaves checkout.", test: (c) => c.place === "behind" },
  { id: "shape", ask: "Do they fail at once?", yes: "Yes, an error within a few milliseconds.", no: "No. They hang and then time out.", test: (c) => c.instant },
  { id: "zone", ask: "Is only one zone affected?", yes: "Yes. The other two zones are fine.", no: "No. All three zones fail alike.", test: (c) => c.oneZone },
];

export const MAX_CHECKS = 5;
export const MINUTES = 10; // per check
/** The order in which this team usually looks, most familiar first. */
export const HABIT = ["db", "card", "fraud", "pool", "release", "cache", "lb", "dns", "cert", "config", "limit", "flag"];
export const INCIDENTS = ["flag", "dns", "db"] as const;

export const byId = (id: string) => CAUSES.find((c) => c.id === id)!;
export const splitOf = (q: Question, left: Cause[]) => { const yes = left.filter(q.test); return { yes: yes.length, no: left.length - yes.length, chance: left.length ? mass(yes) / mass(left) : 0 }; };
/** The question whose two answers are closest to equally likely, or null if none splits what is left. */
export function bestQuestion(left: Cause[]): Question | null {
  let best: Question | null = null, gap = 0.5;
  for (const q of QUESTIONS) { const s = splitOf(q, left); const d = Math.abs(s.chance - 0.5); if (s.yes && s.no && d < gap) { best = q; gap = d; } }
  return best;
}
/** Checks needed when each one halves the chance that is left. */
export function halving(truth: string): { checks: number; asked: string[] } {
  let left = CAUSES; const asked: string[] = [];
  while (left.length > 1) { const q = bestQuestion(left)!; asked.push(q.id); const a = q.test(byId(truth)); left = left.filter((c) => q.test(c) === a); }
  return { checks: asked.length, asked };
}
export const oneByOne = (truth: string) => HABIT.indexOf(truth) + 1;
/** Average over all twelve causes, each counted by how likely it is. */
export const average = (f: (id: string) => number) => CAUSES.reduce((a, c) => a + weight(c) * f(c.id), 0) / mass(CAUSES);

export interface Check { kind: "question" | "cause"; id: string; answer: boolean; before: number; after: number }
export interface State { incident: number; checks: Check[]; left: string[]; status: "open" | "found" | "late"; prediction: string | null; started: boolean; splits: boolean; won: number[]; wasted: boolean; lucky: boolean; ended: boolean }
export type Action =
  | { type: "predict"; value: string }
  | { type: "start" }
  | { type: "ask"; id: string }
  | { type: "check"; id: string }
  | { type: "incident"; n: number }
  | { type: "splits"; on: boolean }
  | { type: "reset" };

const fresh = { checks: [] as Check[], left: CAUSES.map((c) => c.id), status: "open" as const };
export const init = (): State => ({ incident: 0, ...fresh, prediction: null, started: false, splits: false, won: [], wasted: false, lucky: false, ended: false });
export const truthOf = (s: State) => INCIDENTS[s.incident];
export const leftOf = (s: State) => CAUSES.filter((c) => s.left.includes(c.id));

function record(s: State, check: Omit<Check, "before" | "after">, left: string[]): State {
  const checks = [...s.checks, { ...check, before: s.left.length, after: left.length }];
  const status = left.length === 1 ? "found" : checks.length >= MAX_CHECKS ? "late" : "open";
  return {
    ...s, checks, left, status,
    splits: s.splits || status !== "open",
    ended: s.ended || status !== "open",
    won: status === "found" && !s.won.includes(s.incident) ? [...s.won, s.incident] : s.won,
    wasted: s.wasted || left.length === s.left.length,
    lucky: s.lucky || (status === "found" && check.kind === "cause" && check.answer),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ended ? s : { ...s, prediction: a.value };
    case "start": return { ...s, started: true };
    case "splits": return { ...s, splits: a.on };
    case "incident": return { ...s, ...fresh, incident: a.n };
    case "reset": return init();
    case "ask": {
      if (s.status !== "open") return s;
      const q = QUESTIONS.find((x) => x.id === a.id)!;
      const answer = q.test(byId(truthOf(s)));
      return record(s, { kind: "question", id: a.id, answer }, s.left.filter((id) => q.test(byId(id)) === answer));
    }
    case "check": {
      if (s.status !== "open") return s;
      const answer = a.id === truthOf(s);
      return record(s, { kind: "cause", id: a.id, answer }, answer ? [a.id] : s.left.filter((id) => id !== a.id));
    }
  }
}

export const CHALLENGES = [
  { id: "all", text: "Find the cause in incidents 1 and 2, each within five checks." },
  { id: "lucky", text: "Find one incident where checking a favourite straight away is the fastest way." },
  { id: "wasted", text: "Spend a check that tells you nothing, and see why it could not." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) =>
  id === "all" ? s.won.includes(0) && s.won.includes(1) : id === "lucky" ? s.lucky : s.wasted;
