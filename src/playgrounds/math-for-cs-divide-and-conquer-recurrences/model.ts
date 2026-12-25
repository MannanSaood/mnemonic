// After this, the reader can answer: what does a recursive split cost when the parts are not two clean halves?
// Insight: only the sum of the parts matters. If they add up to the whole, a lopsided split is fine. If they
// add up to more, the excess is paid again on every level, and 20% becomes a factor.

export const LEAF = 100_000;
export const SIZES = [1e6, 1e7, 1e8, 1e9, 1e10];
export type Prediction = "fifth" | "double" | "many";
/** left and right: the cut in percent. extra: how much each part reaches over the cut, in percent of the whole. */
export interface Config { cut: number; extra: number; n: number }
export interface Level { rows: number; calls: number }

export const parts = (c: Config): [number, number] => [(c.cut + c.extra) / 100, (100 - c.cut + c.extra) / 100];

/** Rows that each level of calls reads, until every part fits into memory. */
export function levels(c: Config): Level[] {
  const [a, b] = parts(c), out: Level[] = [];
  // row[i]: how many calls have taken the left part i times, and the right part level - i times
  let row = [1];
  for (let level = 0; row.some((x) => x > 0); level++) {
    const size = (i: number) => c.n * a ** i * b ** (level - i);
    out.push({ rows: row.reduce((sum, calls, i) => sum + calls * size(i), 0), calls: row.reduce((x, y) => x + y, 0) });
    const next = new Array<number>(level + 2).fill(0);
    row.forEach((calls, i) => { if (size(i) > LEAF) { next[i] += calls; next[i + 1] += calls; } });
    row = next;
  }
  return out;
}
export const total = (c: Config) => levels(c).reduce((sum, l) => sum + l.rows, 0);

/** The p for which the parts, each to the power p, add up to 1. */
export function exponent(c: Config): number {
  const [a, b] = parts(c);
  let low = 0, high = 20;
  for (let i = 0; i < 60; i++) {
    const p = (low + high) / 2;
    if (a ** p + b ** p > 1) low = p; else high = p;
  }
  return high;
}
export const growth = (c: Config) => { const p = exponent(c); return Math.abs(p - 1) < 1e-6 ? "n log n" : p < 1 ? "n" : `n^${p.toFixed(2)}`; };

export interface State { config: Config; prediction: Prediction | null; revealed: boolean }
export type Action = { type: "predict"; value: Prediction } | { type: "set"; value: Partial<Config> } | { type: "reset" };
export const init = (): State => ({ config: { cut: 50, extra: 0, n: 1e9 }, prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "set": { const config = { ...s.config, ...a.value }; return { ...s, config, revealed: s.revealed || config.extra >= 10 }; }
    case "reset": return init();
  }
}
