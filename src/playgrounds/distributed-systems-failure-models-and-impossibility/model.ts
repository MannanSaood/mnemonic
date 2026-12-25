// Purpose. After this, the reader can answer: "A machine went silent. Which timeout is right, and
// what can still be guaranteed when no timeout is?" One payout batch, one silent worker, three
// possible causes run side by side. Then the reader plays the network against numbered attempts:
// delays can stop the payout from finishing for as long as they last, and never make it pay twice.

export type Cause = "dead" | "slow" | "cut";
export type Day = "ordinary" | "nolimit" | "promised";
export const CAUSES: Cause[] = ["dead", "slow", "cut"];
export const T_MIN = 5, T_MAX = 120;
/** seconds a worker needs to pay the batch once it is awake */
export const WORK = 3;
/** the longest delay on a day where somebody promises a limit */
export const LIMIT = 30;

export interface Outcome {
  cause: Cause;
  /** when the worker's report reaches the coordinator, or null if it never does */
  report: number | null;
  /** did the coordinator give up and start the standby? */
  handedOver: boolean;
  /** when the batch was paid, once or twice */
  paidAt: number[];
}
export interface Attempt { n: number; late: boolean; timeout: number }
export interface Run { day: Day; timeout: number; outcomes: Outcome[] }
export interface State {
  timeout: number;
  run: Run | null;
  /** timeouts that were beaten on a day without a limit */
  beaten: number[];
  attempts: Attempt[];
}
export type Action =
  | { type: "timeout"; s: number }
  | { type: "run"; day: Day }
  | { type: "delay" }
  | { type: "through" }
  | { type: "again" }
  | { type: "reset" };

export const init = (): State => ({ timeout: 30, run: null, beaten: [], attempts: [] });

/** When the silence would end by itself. With no limit, a delay can always outlast the timeout. */
export function silence(cause: Cause, day: Day, timeout: number): number | null {
  if (cause === "dead") return null;
  const usual = cause === "slow" ? 20 : 45;
  if (day === "ordinary") return usual;
  if (day === "promised") return Math.min(usual, LIMIT - 2);
  return Math.max(usual, timeout + (cause === "slow" ? 10 : 20));
}

export function play(cause: Cause, day: Day, timeout: number): Outcome {
  const report = silence(cause, day, timeout);
  const handedOver = report === null || report > timeout;
  const paidAt: number[] = [];
  if (cause === "slow") paidAt.push(report!); // it was paused, and pays when it wakes up
  if (cause === "cut") paidAt.push(WORK); // it paid at once, and only the report is stuck
  if (handedOver) paidAt.push(timeout + WORK);
  return { cause, report, handedOver, paidAt: paidAt.sort((a, b) => a - b) };
}

export const doubles = (r: Run) => r.outcomes.filter((o) => o.paidAt.length > 1).length;
export const isPaid = (s: State) => s.attempts.some((a) => !a.late);
/** The coordinator doubles its patience after every attempt. */
export const patience = (n: number) => 30 * 2 ** (n - 1);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "timeout": return { ...s, timeout: Math.max(T_MIN, Math.min(T_MAX, a.s)) };
    case "run": {
      const run: Run = { day: a.day, timeout: s.timeout, outcomes: CAUSES.map((c) => play(c, a.day, s.timeout)) };
      const beaten = a.day === "nolimit" && !s.beaten.includes(s.timeout) ? [...s.beaten, s.timeout] : s.beaten;
      return { ...s, run, beaten };
    }
    case "delay":
    case "through": {
      if (isPaid(s) || s.attempts.length >= 8) return s;
      const n = s.attempts.length + 1;
      return { ...s, attempts: [...s.attempts, { n, late: a.type === "delay", timeout: patience(n) }] };
    }
    case "again": return { ...s, attempts: [] };
  }
}

/** Payments made by each rule after every message has arrived. */
export function payments(s: State): { trusting: number; numbered: number; refused: number } {
  const late = s.attempts.filter((a) => a.late).length;
  // A late attempt is superseded as soon as the next one is claimed, which the timeout does at once.
  return { trusting: s.attempts.length, numbered: isPaid(s) ? 1 : 0, refused: late };
}
