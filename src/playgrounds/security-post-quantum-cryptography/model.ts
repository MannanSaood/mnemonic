// After this, the reader can answer: why must the key exchange change years before a quantum
// computer exists, while signatures can wait until just before it?
// One bar per year of traffic. A year's traffic is exposed if it was sent with the old exchange
// and has to be secret for longer than the time until the machine. All dates are assumptions.

export const FIRST = 2027;
export const LAST = 2046;
export const YEARS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);
export const SECRECY = [1, 5, 10, 30] as const;

export interface Plan { secrecy: number; exchange: number; signature: number; machine: number }
export type Fate = "safe" | "expired" | "exposed";

export function fate(year: number, p: Plan): Fate {
  if (year >= p.exchange) return "safe"; // sent with the hybrid
  return Math.max(year, p.machine) < year + p.secrecy ? "exposed" : "expired";
}
export const exposed = (p: Plan) => YEARS.filter((y) => fate(y, p) === "exposed");
/** Years in which somebody could pose as the archive. */
export const forgeable = (p: Plan) => YEARS.filter((y) => y >= p.machine && y < p.signature);
/** The latest year for the change that exposes nothing, or null if even the first year is late. */
export function latestExchange(p: Plan): number | null {
  for (let y = LAST; y >= FIRST; y--) if (exposed({ ...p, exchange: y }).length === 0) return y;
  return null;
}

export interface State { plan: Plan; started: boolean; prediction: string | null; seen: Plan[] }
export type Action = { type: "predict"; value: string } | { type: "start" } | { type: "set"; patch: Partial<Plan> } | { type: "reset" };
export const init = (): State => ({ plan: { secrecy: 30, exchange: 2035, signature: 2036, machine: 2037 }, started: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return { ...s, started: true, seen: [s.plan] };
    case "set": {
      const plan = { ...s.plan, ...a.patch };
      for (const k of ["exchange", "signature", "machine"] as const) plan[k] = Math.max(FIRST, Math.min(LAST, Math.round(plan[k])));
      return { ...s, plan, seen: s.started ? [...s.seen, plan] : s.seen };
    }
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "latest", text: "Data must stay secret for 5 years and the machine comes in 2037. Find the latest year for the new exchange that exposes nothing." },
  { id: "sign", text: "Change the signatures 5 years or more after the exchange, with nothing exposed and nothing forged." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some((p) => id === "latest"
    ? p.secrecy === 5 && p.machine === 2037 && p.exchange === latestExchange(p)
    : p.signature - p.exchange >= 5 && !exposed(p).length && !forgeable(p).length);
}
