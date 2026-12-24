// After this, the reader can answer: which faults can this canary detect, and what does it cost
// the users who are on it?
// A canary is a small experiment. Errors are counted on the canary and compared with what the old
// version would have produced for the same number of requests. Counts follow a Poisson
// distribution, so the chance of catching a fault is computed exactly, without random runs.

export const SIZES = [1, 5, 10, 25, 50] as const; // percent of traffic
export const DURATIONS = [5, 30, 60, 240, 1440] as const; // minutes
export const DURATION_NAME: Record<number, string> = { 5: "5 min", 30: "30 min", 60: "1 h", 240: "4 h", 1440: "24 h" };
export const TRAFFIC = [300, 3000, 12000] as const; // payments per minute
export const BASELINE = 0.001; // share of payments that fail with the old version
export const ALPHA = 0.001; // stop when chance alone would explain the errors less often than this
export const FIXED_LIMIT = 0.01;
/** Minutes until a missed fault is noticed by other means, with the release on all traffic. */
export const FOUND_AFTER = 120;

export type FaultId = "obvious" | "rare" | "tiny" | "leak";
export interface Fault { id: FaultId; name: string; what: string; rate: number; from: number }
export const FAULTS: Fault[] = [
  { id: "obvious", name: "1 in 10 fails", what: "a wrong currency code breaks 10% of payments", rate: 0.1, from: 0 },
  { id: "rare", name: "1 in 500 fails", what: "one small bank rejects the new message format", rate: 0.002, from: 0 },
  { id: "tiny", name: "1 in 2,000 fails", what: "a rounding error on refunds in one currency", rate: 0.0005, from: 0 },
  { id: "leak", name: "Slow leak", what: "connections leak, and after 45 minutes 5% of payments fail", rate: 0.05, from: 45 },
];
export type Gate = "compare" | "fixed";
export interface Plan { size: number; minutes: number; traffic: number; gate: Gate }

/** P(X = k) for k = 0.. as an array, long enough to hold everything that matters. */
function pmf(lambda: number): { from: number; p: number[] } {
  const from = Math.max(0, Math.floor(lambda - 9 * Math.sqrt(lambda) - 9)), to = Math.ceil(lambda + 9 * Math.sqrt(lambda) + 12);
  let log = -lambda;
  for (let k = 1; k <= from; k++) log += Math.log(lambda / k);
  const p = [lambda === 0 ? 1 : Math.exp(log)];
  for (let k = from + 1; k <= to; k++) p.push(p[p.length - 1] * (lambda / k));
  return { from, p };
}

/** Fewest errors that stop the canary after n requests. */
export function stopAt(n: number, gate: Gate): number {
  if (gate === "fixed") return Math.floor(n * FIXED_LIMIT) + 1;
  const { from, p } = pmf(n * BASELINE);
  let tail = 0, k = from + p.length - 1;
  for (; k > from; k--) { tail += p[k - from]; if (tail >= ALPHA) return k + 1; }
  return k + 1;
}

/** Payments that fail because of the fault, on `share` of the traffic between two minutes. */
const broken = (f: Fault | null, perMinute: number, a: number, b: number) => (f ? f.rate * perMinute * Math.max(0, b - Math.max(a, f.from)) : 0);

export interface Outcome {
  requests: number;
  /** Chance that the canary stops the release. */
  caught: number;
  /** Payments that fail on the canary, on average. */
  onCanary: number;
  /** Payments that fail in total, on average, counting the full rollout when the fault is missed. */
  total: number;
  /** Payments that fail if everyone gets the release at once. */
  noCanary: number;
}

/** The gate looks at the counts at each of the listed durations, up to the planned end. */
export function judge(plan: Plan, fault: Fault | null): Outcome {
  const perMinute = (plan.traffic * plan.size) / 100;
  // chance of each error count, for canaries that are still running
  let alive = new Float64Array([1]);
  let running = 1, onCanary = 0, last = 0;
  for (const t of DURATIONS) {
    if (t > plan.minutes) break;
    const bad = broken(fault, perMinute, last, t);
    onCanary += running * bad;
    const add = pmf((t - last) * perMinute * BASELINE + bad);
    const next = new Float64Array(stopAt(t * perMinute, plan.gate));
    for (let k = 0; k < alive.length; k++) {
      if (alive[k] < 1e-12) continue;
      const room = Math.min(add.p.length, next.length - k - add.from);
      for (let i = 0; i < room; i++) next[k + add.from + i] += alive[k] * add.p[i];
    }
    alive = next;
    running = 0;
    for (const v of next) running += v;
    running = Math.min(1, running);
    last = t;
  }
  const noCanary = broken(fault, plan.traffic, 0, FOUND_AFTER);
  return { requests: plan.minutes * perMinute, caught: 1 - running, onCanary, total: onCanary + running * noCanary, noCanary };
}

const known = new Map<string, Outcome>();
export function outcome(plan: Plan, fault: Fault | null): Outcome {
  const key = `${plan.size}/${plan.minutes}/${plan.traffic}/${plan.gate}/${fault?.id}`;
  const o = known.get(key) ?? judge(plan, fault);
  known.set(key, o);
  return o;
}
export const faultOf = (id: FaultId) => FAULTS.find((f) => f.id === id)!;

export interface State { plan: Plan; fault: FaultId; started: boolean; prediction: string | null; seen: Plan[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "start" }
  | { type: "plan"; patch: Partial<Plan> }
  | { type: "fault"; id: FaultId }
  | { type: "reset" };

export const init = (): State => ({ plan: { size: 1, minutes: 5, traffic: 3000, gate: "compare" }, fault: "rare", started: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return { ...s, started: true, seen: [s.plan] };
    case "plan": { const plan = { ...s.plan, ...a.patch }; return { ...s, plan, seen: s.started ? [...s.seen, plan] : s.seen }; }
    case "fault": return { ...s, fault: a.id };
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "hour", text: "Catch the 1 in 500 fault at least 95% of the time, within an hour." },
  { id: "leak", text: "Catch the slow leak at least 95% of the time with fewer than 100 failed payments." },
  { id: "blind", text: "Build the largest, longest canary and still miss the 1 in 500 fault, by choosing the wrong test." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some((p) => {
    if (id === "hour") return p.minutes <= 60 && outcome(p, faultOf("rare")).caught >= 0.95;
    if (id === "leak") { const o = outcome(p, faultOf("leak")); return o.caught >= 0.95 && o.total < 100; }
    return p.size === 50 && p.minutes === 1440 && outcome(p, faultOf("rare")).caught < 0.05;
  });
}
