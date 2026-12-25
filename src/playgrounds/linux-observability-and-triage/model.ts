// Purpose. After this, the reader can answer: "One service is slow and the machine's graphs look fine.
// Where do I look?" At the same counters for the service's own group. The kernel counts lost time for
// the machine and for each group. On a big machine, one stalled service almost disappears in the first.
//
// The model: 64 CPUs that all have something to do. The invoices service keeps 4 of them occupied, each
// with one worker that handles requests back to back. A pressure number is the share of time lost to
// waiting. For the machine it is the average over the CPUs, which is how the kernel combines them.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Scope = "machine" | "service" | "worker";
export type Resource = "cpu" | "memory" | "io";
export type Cause = "memory" | "cpu" | "io" | "remote";
export type Fix = "bigger" | "cpumax" | "memhigh" | "backup" | "tax";
export type Part = "run" | "cpu" | "memory" | "io" | "remote";
export type Guess = "same" | "high" | "zero";

export const CAUSES: Cause[] = ["memory", "cpu", "io", "remote"];
export const RESOURCES: Resource[] = ["cpu", "memory", "io"];
export const PARTS: Part[] = ["run", "cpu", "memory", "io", "remote"];
export const FIXES: Fix[] = ["bigger", "cpumax", "memhigh", "backup", "tax"];
export const CPUS = 64, OURS = 4;

/** A healthy request, in milliseconds. */
const NORMAL: Record<Part, number> = { run: 20, cpu: 2, memory: 0, io: 3, remote: 15 };
/** What each fault adds. */
const ADDED: Record<Cause, number> = { memory: 160, cpu: 138, io: 120, remote: 180 };
export const CURE: Record<Cause, Fix> = { memory: "memhigh", cpu: "cpumax", io: "backup", remote: "tax" };
/** CPUs whose tasks also wait for the disk when the disk is the fault, and the share of time they wait. */
const NEIGHBOURS = 12, NEIGHBOUR_WAIT = 0.6, BACKGROUND: Record<Resource, number> = { cpu: 0.01, memory: 0, io: 0.01 };
/** CPU time the machine's other services use, in CPUs. */
const OTHER_BUSY = 28;

export interface Try { cause: Cause; fix: Fix; before: number; after: number }
export interface State { cause: Cause; scope: Scope; fix: Fix | null; guess: Guess | null; seen: Scope[]; tries: Try[] }
export const init = (): State => ({ cause: "memory", scope: "machine", fix: null, guess: null, seen: ["machine"], tries: [] });

const active = (s: Pick<State, "cause" | "fix">) => s.fix !== CURE[s.cause];
export const cpus = (s: Pick<State, "fix">) => (s.fix === "bigger" ? CPUS * 2 : CPUS);

/** Where the time of one request goes, in milliseconds. */
export function request(s: Pick<State, "cause" | "fix">): Record<Part, number> {
  const t = { ...NORMAL };
  if (active(s)) t[s.cause] += ADDED[s.cause];
  return t;
}
export const total = (t: Record<Part, number>) => PARTS.reduce((n, p) => n + t[p], 0);

/** The share of time the service's workers lose to one resource. */
export const servicePressure = (s: Pick<State, "cause" | "fix">, r: Resource) => { const t = request(s); return t[r] / total(t); };

/** The same number for the machine: the average over all CPUs. */
export function machinePressure(s: Pick<State, "cause" | "fix">, r: Resource): number {
  const n = cpus(s), hit = r === "io" && s.cause === "io" && active(s) ? NEIGHBOURS : 0;
  return (servicePressure(s, r) * OURS + NEIGHBOUR_WAIT * hit + BACKGROUND[r] * (n - OURS - hit)) / n;
}
export const pressure = (s: State, r: Resource) => (s.scope === "machine" ? machinePressure(s, r) : servicePressure(s, r));
export const cpuBusy = (s: Pick<State, "cause" | "fix">) => { const t = request(s); return (OTHER_BUSY + (OURS * t.run) / total(t)) / cpus(s); };

export type Action =
  | { type: "guess"; value: Guess }
  | { type: "scope"; value: Scope }
  | { type: "incident"; value: Cause }
  | { type: "fix"; value: Fix }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return { ...s, guess: a.value };
    case "scope": return { ...s, scope: a.value, seen: s.seen.includes(a.value) ? s.seen : [...s.seen, a.value] };
    case "incident": return { ...s, cause: a.value, scope: "machine", fix: null, tries: [] };
    case "fix": {
      const before = total(request({ cause: s.cause, fix: null })), after = total(request({ cause: s.cause, fix: a.value }));
      return { ...s, fix: a.value, tries: [...s.tries.filter((t) => t.fix !== a.value), { cause: s.cause, fix: a.value, before, after }] };
    }
  }
}
export const solved = (s: State) => s.fix === CURE[s.cause];
export const pct = (x: number) => { const p = x * 100; return p === 0 ? "0%" : p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`; };
