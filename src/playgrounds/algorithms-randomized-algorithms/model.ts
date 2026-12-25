// One fair example: an alert shows one error out of all that arrived, and only one is kept in memory.
//
// After this, the reader can answer: how can I keep a fair sample of a stream when I do not know how
// long it will get, and why is a fixed chance for each item unfair?
//
// The reader sets the chance with which each new error replaces the kept one. The bars show the exact
// chance of every error to be the one in the alert. They are equal for one setting only, 1 in i for the
// i-th error, and a longer stream does not change the settings before it.
// Plain state + a pure step function, so it can be tested without a browser.

export const MIN = 4, MAX = 8, RUNS = 1000;
export type Prediction = "first" | "equal" | "last";
export interface State {
  oneIn: number[]; // the i-th error replaces the kept one with chance 1 / oneIn[i]
  shown: boolean;
  runs: number[] | null; // how often each error was kept in RUNS simulated minutes
  prediction: Prediction | null;
}
export const init = (): State => ({ oneIn: [1, 2, 2, 2], shown: false, runs: null, prediction: null });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "show" }
  | { type: "chance"; i: number; by: 1 | -1 }
  | { type: "more" }
  | { type: "run"; seed: number }
  | { type: "reset" };

/** Exact chance of each error to be the one that is kept at the end. */
export function kept(oneIn: readonly number[]): number[] {
  return oneIn.map((k, i) => oneIn.slice(i + 1).reduce((p, later) => p * (1 - 1 / later), 1 / k));
}
export const isFair = (oneIn: readonly number[]) => kept(oneIn).every((p) => Math.abs(p - 1 / oneIn.length) < 1e-9);

/** Small seeded generator (mulberry32), so that a run can be repeated in a test. */
export function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function simulate(oneIn: readonly number[], runs: number, random: () => number): number[] {
  const count = oneIn.map(() => 0);
  for (let r = 0; r < runs; r++) {
    let keep = 0;
    oneIn.forEach((k, i) => { if (random() < 1 / k) keep = i; });
    count[keep]++;
  }
  return count;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.shown ? s : { ...s, prediction: a.value };
    case "show": return { ...s, shown: true };
    case "chance": {
      if (a.i < 1 || a.i >= s.oneIn.length) return s;
      const v = s.oneIn[a.i] + a.by;
      if (v < 1 || v > 9) return s;
      return { ...s, shown: true, runs: null, oneIn: s.oneIn.map((k, i) => (i === a.i ? v : k)) };
    }
    case "more": return s.oneIn.length >= MAX ? s : { ...s, shown: true, runs: null, oneIn: [...s.oneIn, 2] };
    case "run": return { ...s, shown: true, runs: simulate(s.oneIn, RUNS, generator(a.seed)) };
    case "reset": return init();
  }
}

export const pct = (p: number) => `${(100 * p).toFixed(p > 0 && p < 0.095 ? 1 : 0)}%`;
export function verdict(s: State): string {
  const p = kept(s.oneIn), n = p.length;
  if (isFair(s.oneIn)) return `Fair. Each of the ${n} errors has a chance of 1 in ${n}.`;
  const hi = p.indexOf(Math.max(...p)), lo = p.indexOf(Math.min(...p));
  if (p[lo] === 0) return `Error ${hi + 1} is shown ${pct(p[hi])} of the time, and error ${lo + 1} never.`;
  return `Error ${hi + 1} is shown ${(p[hi] / p[lo]).toFixed(1)} times as often as error ${lo + 1}.`;
}
export function summary(s: State): string {
  if (!s.shown) return "";
  const n = s.oneIn.length;
  if (!isFair(s.oneIn)) {
    const early = s.oneIn.slice(0, -1);
    return isFair(early) && n > MIN ? `The first ${n - 1} are still fair among themselves. Only the newest needs a new chance. What must it be with ${n} errors?` : "";
  }
  return `Your chances are 1 in ${s.oneIn.join(", 1 in ")}. The i-th error replaces the kept one with chance 1 in i, and all ${n} end up equal. ${n < MAX ? "Add another error and see how little you have to change." : "None of the early chances depends on how many errors came later. So you can stop at any moment, keep one error in memory, and the choice is fair."}`;
}
