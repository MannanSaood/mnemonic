// After this, the reader can answer: why do 20 good steps give a bad result, what does a check
// between steps change, and when is an agent worth its price?
// Pure arithmetic: steps fail independently, a check finds a share of the errors, and a found
// error is tried once more. The number of calls and the waiting time are expected values.

export interface Setup { steps: number; right: number; found: number; flowSteps: number; fits: number; cents: number; seconds: number }
export type Name = "steps" | "right" | "found" | "flowSteps" | "fits" | "cents" | "seconds";
export const RANGE: Record<Name, [number, number]> = { steps: [1, 40], right: [80, 100], found: [0, 100], flowSteps: [1, 6], fits: [0, 100], cents: [0, 1000], seconds: [0, 600] };
export const START: Setup = { steps: 20, right: 95, found: 0, flowSteps: 3, fits: 90, cents: 1, seconds: 3 };

/** Chance that one step ends right, with a second try when the check finds an error. */
export const stepRight = (s: Setup) => { const p = s.right / 100; return p + (1 - p) * (s.found / 100) * p; };
/** Expected model calls for one step. */
export const stepCalls = (s: Setup) => 1 + (1 - s.right / 100) * (s.found / 100);
export interface Result { good: number; calls: number; cost: number; seconds: number }
export type Design = "agent" | "flow" | "mix";
/** Result for 100 tickets: good ones, and calls, price and waiting time for each ticket. */
export function result(s: Setup, d: Design): Result {
  const q = stepRight(s), fits = s.fits / 100;
  const flow = q ** s.flowSteps, agent = q ** s.steps, sorted = q ** (s.steps + 1); // the mix sorts first
  const good = d === "agent" ? agent : d === "flow" ? fits * flow : fits * flow + (1 - fits) * sorted;
  const n = d === "agent" ? s.steps : d === "flow" ? s.flowSteps : fits * s.flowSteps + (1 - fits) * (s.steps + 1);
  const calls = n * stepCalls(s);
  return { good: Math.round(good * 100), calls, cost: calls * s.cents, seconds: calls * s.seconds };
}
export const DESIGNS: Design[] = ["agent", "flow", "mix"];

export interface State extends Setup { ran: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "set"; name: Name; value: number } | { type: "reset" };
export const init = (): State => ({ ...START, ran: false, prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true };
    case "set": { const [lo, hi] = RANGE[a.name]; return { ...s, [a.name]: Number.isFinite(a.value) ? Math.min(hi, Math.max(lo, a.value)) : lo }; }
    case "reset": return init();
  }
}
