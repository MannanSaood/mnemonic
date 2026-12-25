// Rounding playground: errors per 5-minute window around a deploy.
//
// After this, the reader can answer: "Why does the chart show a jump at zero when nothing
// happened, and which rounding keeps the windows equal?"
// Core insight: cutting the fraction off rounds toward zero from both sides, so the window at
// zero is twice as wide as the others. Rounding down treats every window alike.
//
// Pure. Error times are listed one by one and put into windows with the chosen division.

export const WIDTH = 300, SPAN = 1800;
export type Rounding = "cut" | "down";
export type Truth = "same" | "worse" | "better";
/** Seconds between two errors after the deploy. Before it, there is one every 3 seconds. */
export const GAP: Record<Truth, number> = { same: 3, worse: 2, better: 6 };

export const quotient = (a: number, r: Rounding): number => (r === "cut" ? Math.trunc(a / WIDTH) : Math.floor(a / WIDTH)) + 0;
export const remainder = (a: number, r: Rounding): number => a - quotient(a, r) * WIDTH;

/** Seconds from the deploy to each error, from 30 minutes before it to 30 minutes after. */
export function errors(truth: Truth, before: boolean): number[] {
  const out: number[] = [];
  if (before) for (let s = -SPAN; s < 0; s += 3) out.push(s);
  for (let s = 0; s < SPAN; s += GAP[truth]) out.push(s);
  return out;
}

export interface Window { k: number; shown: number; real: number; from: number; to: number }
/** `shown` is what the chart counts, `real` the errors in a 5-minute window of that period. */
export function windows({ truth, before, rounding }: Pick<State, "truth" | "before" | "rounding">): Window[] {
  const counts = new Map<number, number>();
  for (const s of errors(truth, before)) counts.set(quotient(s, rounding), (counts.get(quotient(s, rounding)) ?? 0) + 1);
  const out: Window[] = [];
  for (let k = before ? -SPAN / WIDTH : 0; k < SPAN / WIDTH; k++) {
    const down = rounding === "down" || k > 0;
    const from = down ? k * WIDTH : k === 0 ? 1 - WIDTH : (k - 1) * WIDTH + 1, to = down || k === 0 ? k * WIDTH + WIDTH - 1 : k * WIDTH;
    out.push({ k, shown: counts.get(k) ?? 0, real: k < 0 ? WIDTH / 3 : WIDTH / GAP[truth], from: before ? Math.max(from, -SPAN) : Math.max(from, 0), to });
  }
  return out;
}

export const CHALLENGES = [
  { id: "spike", text: "Show a jump at the deploy although nothing changed." },
  { id: "flat", text: "Make all 12 windows equal for a steady error rate." },
  { id: "backwards", text: "Find a deploy that fixed errors and looks as if it caused them." },
] as const;
export type Prediction = "flat" | "double" | "dip";
export interface State {
  before: boolean; rounding: Rounding; truth: Truth;
  /** The event under the lens, in seconds from the deploy. */
  at: number;
  prediction: Prediction | null; revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "before" }
  | { type: "rounding"; value: Rounding }
  | { type: "truth"; value: Truth }
  | { type: "at"; value: number }
  | { type: "reset" };

export const init = (): State => ({
  before: false, rounding: "cut", truth: "same", at: -120, prediction: null, revealed: false,
  done: { spike: false, flat: false, backwards: false },
});
function score(s: State): State {
  const cut = s.before && s.rounding === "cut";
  return {
    ...s, revealed: s.revealed || cut,
    done: {
      spike: s.done.spike || (cut && s.truth === "same"),
      flat: s.done.flat || (s.before && s.rounding === "down" && s.truth === "same"),
      backwards: s.done.backwards || (cut && s.truth === "better"),
    },
  };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "before": return score({ ...s, before: !s.before });
    case "rounding": return score({ ...s, rounding: a.value });
    case "truth": return score({ ...s, truth: a.value });
    case "at": return { ...s, at: Math.max(-900, Math.min(899, Math.round(a.value))) };
    case "reset": return init();
  }
}
