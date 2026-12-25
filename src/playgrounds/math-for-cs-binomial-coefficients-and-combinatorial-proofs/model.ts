// After this, the reader can answer: how likely is it that too many parts fail at once, and what does one more spare buy?
// Insight: do not list the cases, group them by how many parts are missing. n choose k counts each group. It
// grows fast with k, and the chance of each case shrinks faster, so a spare is worth more than it costs.

export const MAX_PIECES = 40;
export const TRIANGLE = 12;
export type Prediction = "higher" | "same" | "lower";
export interface Config { pieces: number; spare: number; p: number }

/** n choose k. The value is a whole number after each round: it is then n choose i + 1. */
export function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let ways = 1;
  for (let i = 0; i < Math.min(k, n - k); i++) ways = (ways * (n - i)) / (i + 1);
  return ways;
}
export const chance = ({ pieces, p }: Config, k: number) => choose(pieces, k) * p ** k * (1 - p) ** (pieces - k);
export function lost(c: Config): number {
  let sum = 0;
  for (let k = c.spare + 1; k <= c.pieces; k++) sum += chance(c, k);
  return sum;
}
/** Bytes stored for each byte of the file. */
export const storage = (c: Config) => c.pieces / (c.pieces - c.spare);
export const row = (n: number) => Array.from({ length: n + 1 }, (_, k) => choose(n, k));

export interface State { config: Config; cell: [n: number, k: number]; prediction: Prediction | null; revealed: boolean }
export type Action = { type: "predict"; value: Prediction } | { type: "set"; value: Partial<Config> } | { type: "cell"; n: number; k: number } | { type: "reset" };
export const init = (): State => ({ config: { pieces: 6, spare: 2, p: 0.01 }, cell: [6, 3], prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "set": {
      const config = { ...s.config, ...a.value };
      config.spare = Math.min(config.spare, config.pieces - 1);
      const cell: [number, number] = config.pieces <= TRIANGLE ? [config.pieces, config.spare + 1] : s.cell;
      return { ...s, config, cell, revealed: s.revealed || (config.pieces === 12 && config.spare === 4) };
    }
    case "cell": return { ...s, cell: [a.n, a.k] };
    case "reset": return init();
  }
}
