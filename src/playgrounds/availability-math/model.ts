// Availability math: build a checkout request path and see what it costs in downtime.
//
// After this, the reader can answer: "How available is a request that needs all of these
// services, and which change (a fallback, a replica, fewer dependencies) actually buys nines?"
// Core insight: hard dependencies multiply, so a path is less available than its weakest part;
// taking a part off the critical path (a fallback behind a timeout) or adding an independent
// copy of it wins the nines back, and a copy that shares a failure domain wins almost nothing.
//
// The model is pure and deterministic. Every part has a steady-state availability a (the share
// of requests it answers correctly). Parts fail independently of each other, except where the
// reader marks the copies of one part as sharing a failure domain.
//   hard part, one copy:       contributes a
//   n independent copies:      1 - (1 - a)^n
//   n copies, shared domain:   a share BETA of each copy's failures hits every copy at once
//   fallback behind a timeout: its failures become degraded answers instead of errors
//   fallback, no timeout:      the share HANG of its failures are hangs, which still fail

export const MONTH_MIN = 30 * 24 * 60; // 43,200 minutes in a 30-day window
/** Share of a copy's failures that come from causes every copy shares (zone, config push, version). */
export const BETA = 0.5;
/** Share of a dependency's failures that are hangs rather than fast errors. */
export const HANG = 0.5;
/** Checkout's own code and deploys: a bad build reaches every instance, so copies do not help. */
export const OWN = 0.9995;

export const LEVELS = [0.99, 0.995, 0.999, 0.9995, 0.9999] as const;
export const TARGETS = [0.995, 0.999, 0.9995, 0.9999] as const;

export type DepId = "auth" | "inventory" | "recs" | "payments" | "db" | "fraud" | "flags" | "tax";
export type Mode = "hard" | "fallback";

export interface Spec {
  id: DepId;
  name: string;
  call: string;        // what checkout asks it for
  avail: number;       // default availability
  fallback?: string;   // what checkout does without it, if anything sensible exists
  copies?: string;     // what a second copy is, if one makes sense
  shared?: string;     // what "shared failure domain" means for this part
}

export const SPECS: Record<DepId, Spec> = {
  auth: { id: "auth", name: "Auth", call: "verify the session", avail: 0.9999, fallback: "verify the token locally with cached keys" },
  inventory: { id: "inventory", name: "Inventory", call: "reserve stock", avail: 0.999, fallback: "take the order, reserve stock later" },
  recs: { id: "recs", name: "Recommendations", call: "suggest add-ons", avail: 0.995, fallback: "show the cart without suggestions" },
  payments: { id: "payments", name: "Payments", call: "charge the card", avail: 0.999, copies: "providers", shared: "both providers behind one egress proxy" },
  db: { id: "db", name: "Orders database", call: "write the order", avail: 0.999, copies: "copies", shared: "replica in the same zone as the primary" },
  fraud: { id: "fraud", name: "Fraud scoring", call: "score the order", avail: 0.999, fallback: "charge it, hold it for review" },
  flags: { id: "flags", name: "Feature flags", call: "read flags", avail: 0.9995, fallback: "use the flags shipped with the build" },
  tax: { id: "tax", name: "Tax rates", call: "price the tax", avail: 0.999, fallback: "use yesterday's cached rates" },
};
export const START: DepId[] = ["auth", "inventory", "recs", "payments", "db"];
export const EXTRA: DepId[] = ["fraud", "flags", "tax"];

export interface Dep { id: DepId; avail: number; mode: Mode; copies: number; shared: boolean }

export interface State {
  deps: Dep[];
  timeouts: boolean;
  target: number;
  prediction: string | null;
  /** Guided-challenge progress, set as the reader does things. */
  seen: { replica: boolean; shared: boolean; noTimeout: boolean; added: boolean };
}

export type Action =
  | { type: "predict"; value: string }
  | { type: "avail"; id: DepId; avail: number }
  | { type: "mode"; id: DepId; mode: Mode }
  | { type: "copies"; id: DepId; copies: number }
  | { type: "shared"; id: DepId }
  | { type: "add"; id: DepId }
  | { type: "remove"; id: DepId }
  | { type: "timeouts" }
  | { type: "target"; target: number }
  | { type: "reset" };

const fresh = (id: DepId): Dep => ({ id, avail: SPECS[id].avail, mode: "hard", copies: 1, shared: false });

export function init(): State {
  return {
    deps: START.map(fresh),
    timeouts: true,
    target: 0.999,
    prediction: null,
    seen: { replica: false, shared: false, noTimeout: false, added: false },
  };
}

function mark(s: State): State {
  const seen = { ...s.seen };
  if (s.deps.some((d) => d.copies > 1 && !d.shared)) seen.replica = true;
  if (s.deps.some((d) => d.copies > 1 && d.shared)) seen.shared = true;
  if (!s.timeouts && s.deps.some((d) => d.mode === "fallback")) seen.noTimeout = true;
  if (s.deps.some((d) => EXTRA.includes(d.id))) seen.added = true;
  return { ...s, seen };
}

export function step(s: State, a: Action): State {
  const edit = (id: DepId, f: (d: Dep) => Dep): State => mark({ ...s, deps: s.deps.map((d) => (d.id === id ? f(d) : d)) });
  switch (a.type) {
    case "predict":
      return { ...s, prediction: a.value };
    case "avail":
      return edit(a.id, (d) => ({ ...d, avail: a.avail }));
    case "mode":
      if (a.mode === "fallback" && !SPECS[a.id].fallback) return s;
      return edit(a.id, (d) => ({ ...d, mode: a.mode }));
    case "copies":
      if (!SPECS[a.id].copies) return s;
      return edit(a.id, (d) => ({ ...d, copies: Math.max(1, Math.min(3, a.copies)) }));
    case "shared":
      return edit(a.id, (d) => ({ ...d, shared: !d.shared }));
    case "add":
      if (s.deps.some((d) => d.id === a.id)) return s;
      return mark({ ...s, deps: [...s.deps, fresh(a.id)] });
    case "remove":
      if (!EXTRA.includes(a.id)) return s; // checkout cannot drop auth, payments or its database
      return mark({ ...s, deps: s.deps.filter((d) => d.id !== a.id) });
    case "timeouts":
      return mark({ ...s, timeouts: !s.timeouts });
    case "target":
      return { ...s, target: a.target };
    case "reset":
      return init();
  }
}

/** Unavailability of a part with n copies, any one of which can answer. */
export function copiesDown(a: number, n: number, shared: boolean): number {
  const u = 1 - a;
  if (n <= 1) return u;
  const common = shared ? BETA * u : 0;             // takes every copy down at once
  const own = 1 - (1 - u) / (1 - common);            // each copy's independent part, so one copy still has availability a
  return common + (1 - common) * own ** n;
}

export interface PartResult {
  id: DepId | "checkout";
  name: string;
  down: number;      // share of requests where this part is unavailable (after copies)
  fail: number;      // share of requests it fails (after any fallback)
  degraded: number;  // share of requests it turns into degraded answers
  formula: string;
}

export interface Result {
  parts: PartResult[];
  availability: number;   // share of requests answered (fully or degraded)
  full: number;           // share answered with everything working
  downMin: number;        // minutes of failed requests per 30 days, as if all at once
  degradedMin: number;
  budgetMin: number;      // what the target allows
  meets: boolean;
  hard: number;           // parts on the critical path
  worst: PartResult;      // the part that fails the most requests
}

const f = (a: number) => {
  const s = (a * 100).toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return s + "%";
};

export function part(d: Dep, timeouts: boolean): PartResult {
  const spec = SPECS[d.id];
  const down = copiesDown(d.avail, d.copies, d.shared);
  const rescued = d.mode === "fallback" ? (timeouts ? down : down * (1 - HANG)) : 0;
  let formula = f(d.avail);
  if (d.copies > 1) formula = d.shared
    ? `${d.copies} copies, shared domain ≈ ${pctText(1 - down)}`
    : `1 − (1 − ${d.avail})^${d.copies} = ${pctText(1 - down)}`;
  if (d.mode === "fallback") formula += timeouts ? " · fallback catches every failure" : " · hangs still fail";
  return { id: d.id, name: spec.name, down, fail: down - rescued, degraded: rescued, formula };
}

export function evaluate(s: State): Result {
  const own: PartResult = { id: "checkout", name: "Checkout's own code", down: 1 - OWN, fail: 1 - OWN, degraded: 0, formula: f(OWN) };
  const parts = [own, ...s.deps.map((d) => part(d, s.timeouts))];
  const availability = parts.reduce((p, x) => p * (1 - x.fail), 1);
  const full = parts.reduce((p, x) => p * (1 - x.down), 1);
  const budgetMin = (1 - s.target) * MONTH_MIN;
  const downMin = (1 - availability) * MONTH_MIN;
  const worst = parts.reduce((w, x) => (x.fail > w.fail ? x : w), parts[0]);
  return {
    parts, availability, full,
    downMin, degradedMin: (availability - full) * MONTH_MIN, budgetMin,
    meets: availability >= s.target - 1e-12,
    hard: parts.filter((x) => x.fail > 1e-9).length,
    worst,
  };
}

/** Number of nines, e.g. 0.999 -> 3, 0.9995 -> 3.3. */
export const nines = (a: number) => (a >= 1 ? Infinity : -Math.log10(1 - a));

export function pctText(a: number): string {
  if (a >= 0.99999) return `${(a * 100).toFixed(4)}%`;
  if (a >= 0.9999) return `${(a * 100).toFixed(3)}%`;
  return `${(a * 100).toFixed(2)}%`;
}

export function minutesText(m: number): string {
  if (m < 1) return `${Math.round(m * 60)} s`;
  if (m < 10) return `${m.toFixed(1)} min`;
  if (m < 60) return `${Math.round(m)} min`;
  const h = Math.floor(m / 60), r = Math.round(m - h * 60);
  return r === 60 ? `${h + 1} h` : r ? `${h} h ${r} min` : `${h} h`;
}

/** Downtime a target allows per 30 days, in minutes. */
export const allowedMinutes = (a: number) => (1 - a) * MONTH_MIN;

/** Guided challenges, judged from the state. */
export const CHALLENGES = [
  { id: "meet", text: "Get checkout to 99.9% (43 minutes a month) without changing any service's availability." },
  { id: "shared", text: "Give the orders database a second copy, then put it in the primary's zone. How much of the gain is left?" },
  { id: "timeouts", text: "With some fallbacks on, switch fallback timeouts off. Which fallbacks stop helping?" },
  { id: "ceiling", text: "Set the target to 99.99% and try to reach it. What stops you?" },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

export function challengeDone(s: State, id: ChallengeId): boolean {
  const r = evaluate(s);
  switch (id) {
    case "meet":
      return r.availability >= 0.999 && s.deps.every((d) => d.avail === SPECS[d.id].avail) && START.every((x) => s.deps.some((d) => d.id === x));
    case "shared":
      return s.seen.replica && s.seen.shared;
    case "timeouts":
      return s.seen.noTimeout;
    case "ceiling":
      return s.target === 0.9999 && r.availability >= 0.9994;
  }
}
