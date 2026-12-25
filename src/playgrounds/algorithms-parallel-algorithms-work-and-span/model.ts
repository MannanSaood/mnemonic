// The last join: a merge sort of 67 million rows runs on many cores, and one core does the last merge.
//
// After this, the reader can answer: why does a sort that splits its work perfectly gain so little from
// 64 cores, and which part has to be split to change that?
//
// Level k has 2^k merges of n / 2^k rows. Levels run one after the other. A merge that is not split
// keeps one core busy, however many are free. A split merge first finds one cut per core by binary
// search, and then all cores merge their part. Costs are steps, priced at STEP_NS.
// Plain state + a pure step function, so it can be tested without a browser.

export const LEVELS = 26, ROWS = 2 ** LEVELS; // 67,108,864
export const SHOWN = 6; // levels with their own row; the others are one bar
export const STEP_NS = 10; // assumed time per row and level
export const CORES = [1, 4, 16, 64] as const;
export type Cores = (typeof CORES)[number];
export type Prediction = "full" | "half" | "tenth";

export interface State { cores: Cores; split: boolean[]; prediction: Prediction | null; revealed: boolean }
export const init = (): State => ({ cores: 1, split: Array(SHOWN).fill(false), prediction: null, revealed: false });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "cores"; cores: Cores }
  | { type: "split"; level: number }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "cores": return { ...s, cores: a.cores, revealed: s.revealed || a.cores === 64 };
    case "split": return a.level in s.split ? { ...s, split: s.split.map((x, i) => (i === a.level ? !x : x)) } : s;
    case "reset": return init();
  }
}

/** Steps on the clock for level k: the time until its last merge is done. */
export function levelTime(k: number, cores: number, split: boolean): number {
  const merges = 2 ** k, size = ROWS / merges;
  if (split && cores > merges) return ROWS / cores + LEVELS; // every core merges an equal part, after one binary search
  return Math.ceil(merges / cores) * size;
}
export function time(s: Pick<State, "split">, cores: number): number {
  let t = 0;
  for (let k = 0; k < LEVELS; k++) t += levelTime(k, cores, s.split[k] ?? false);
  return t;
}
export const WORK = LEVELS * ROWS;
/** The time with endless cores: the longest chain of steps that wait for each other. */
export const span = (s: Pick<State, "split">) => time(s, 2 ** 40);
export const busy = (k: number, s: State) => (s.split[k] ? s.cores : Math.min(2 ** k, s.cores));
export const seconds = (steps: number) => { const x = (steps * STEP_NS) / 1e9; return `${x < 1 ? x.toFixed(2) : x.toFixed(1)} s`; };
export const times = (x: number) => `${x >= 1000 ? "over 1,000" : x.toFixed(1)}×`;

export function summary(s: State): string {
  if (s.cores === 1) return "";
  const t = time(s, s.cores), up = WORK / t, n = s.split.filter(Boolean).length, plain = WORK / time({ split: [] }, s.cores);
  if (!n) return `On ${s.cores} cores your sort takes ${seconds(t)} and is ${times(up)} faster than on one. The last merge alone takes ${seconds(levelTime(0, s.cores, false))}, and ${s.cores - 1} cores watch it. With endless cores it would be ${times(WORK / span(s))}. Split the longest bar.`;
  return `On ${s.cores} cores your sort takes ${seconds(t)}, ${times(up)} faster than on one core. ${s.split[0] ? `You split ${n === 1 ? "one level" : `${n} levels`} of merges, and before that it was ${times(plain)}.` : `The last merge still runs on one core, so splitting other levels brought only a little (${times(plain)} before).`} More cores shorten the parts that are split. The longest chain of steps that wait for each other stays, so shorten that first.`;
}
