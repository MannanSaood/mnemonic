// Counting playground: how many CI jobs does this test plan need?
//
// After this, the reader can answer: "If I add these options to the test matrix, how many jobs
// is that, and is running them all possible?"
// Core insight: choices made in turn multiply, separate groups add, and a selection without order
// is an ordered count divided by the orderings. Ten on/off flags multiply a 24-job matrix by
// 1,024. Covering every pair of flags in a separate group adds 6.
//
// Pure and deterministic. Small plans are also enumerated, so the formulas can be checked.

export const RUNNERS = 20, JOB_MINUTES = 5, BUDGET = 60, MIN_FLAGS = 5, MAX_FLAGS = 20;
export const AXES = [
  { id: "runtime", label: "Runtime versions" },
  { id: "database", label: "Databases" },
  { id: "arch", label: "CPU types" },
] as const;

/** How the flags are tested: left at their defaults, in every combination, or so that every pair is seen. */
export type FlagPlan = "off" | "every" | "pairs";
/** Flags inside every environment (choices in turn) or as their own group of jobs (separate cases). */
export type Join = "times" | "plus";

/** Unordered picks of k things out of n: ordered picks divided by the k! orders of each. */
export function choose(n: number, k: number): number {
  let ordered = 1, orders = 1;
  for (let i = 0; i < k; i++) { ordered *= n - i; orders *= i + 1; }
  return ordered / orders;
}

/**
 * Runs in which any two of n flags take all four on/off combinations. Each flag gets its own
 * pair of rows and is on in those two and in the last row.
 */
export function pairRuns(n: number): boolean[][] {
  let rows = 5;
  while (choose(rows, 2) < n) rows++;
  const owners: [number, number][] = [];
  for (let a = 0; a < rows; a++) for (let b = a + 1; b < rows; b++) owners.push([a, b]);
  return Array.from({ length: rows + 1 }, (_, i) => owners.slice(0, n).map(([a, b]) => i === rows || i === a || i === b));
}

/** Every on/off setting of the picked flags, and the first run that contains it (-1 if none does). */
export function settings(runs: boolean[][], picks: number[]): { on: boolean[]; run: number }[] {
  return Array.from({ length: 2 ** picks.length }, (_, m) => {
    const on = picks.map((_, i) => ((m >> (picks.length - 1 - i)) & 1) === 1);
    return { on, run: runs.findIndex((r) => picks.every((p, i) => r[p] === on[i])) };
  });
}

export type Plan = Pick<State, "axes" | "flags" | "plan" | "join">;
export const envJobs = (s: Pick<State, "axes">) => s.axes.reduce((a, b) => a * b, 1);
export const flagRuns = (s: Pick<State, "flags" | "plan">) => (s.plan === "off" ? 0 : s.plan === "every" ? 2 ** s.flags : pairRuns(s.flags).length);
export const jobs = (s: Plan) => (s.plan === "off" ? envJobs(s) : s.join === "times" ? envJobs(s) * flagRuns(s) : envJobs(s) + flagRuns(s));
export const minutes = (n: number) => Math.ceil(n / RUNNERS) * JOB_MINUTES;

/** Build the whole list of jobs. Only sensible for small plans. */
export function enumerate(s: Plan): string[] {
  let env = [""];
  for (const n of s.axes) env = env.flatMap((e) => Array.from({ length: n }, (_, i) => e + i));
  const flags = s.plan === "off" ? [] : s.plan === "pairs"
    ? pairRuns(s.flags).map((r) => r.map(Number).join(""))
    : Array.from({ length: 2 ** s.flags }, (_, i) => i.toString(2).padStart(s.flags, "0"));
  if (!flags.length) return env;
  return s.join === "times" ? env.flatMap((e) => flags.map((f) => `${e}/${f}`)) : [...env.map((e) => `${e}/defaults`), ...flags.map((f) => `default/${f}`)];
}

export const CHALLENGES = [
  { id: "every", text: "Multiply the matrix by every combination of the 10 flags." },
  { id: "budget", text: `Test 10 or more flags and finish within ${BUDGET} minutes.` },
  { id: "add", text: "Turn a × into a +, so that flags and environments are separate groups." },
  { id: "three", text: "Under Every pair, pick three flags and find a setting that no run contains." },
] as const;

export type Prediction = "44" | "240" | "24576";
export interface State {
  axes: number[];
  flags: number;
  plan: FlagPlan;
  join: Join;
  picks: number[];
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "axis"; index: number; by: 1 | -1 }
  | { type: "flags"; value: number }
  | { type: "plan"; value: FlagPlan }
  | { type: "join"; value: Join }
  | { type: "pick"; flag: number }
  | { type: "reset" };

export const init = (): State => ({
  axes: [3, 4, 2], flags: 10, plan: "off", join: "times", picks: [0, 1], prediction: null, revealed: false,
  done: { every: false, budget: false, add: false, three: false },
});

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

function score(s: State): State {
  const every = s.plan === "every" && s.join === "times" && s.flags === 10;
  return {
    ...s,
    revealed: s.revealed || every,
    done: {
      every: s.done.every || every,
      budget: s.done.budget || (s.plan !== "off" && s.flags >= 10 && minutes(jobs(s)) <= BUDGET),
      add: s.done.add || (s.plan !== "off" && s.join === "plus"),
      three: s.done.three || (s.plan === "pairs" && s.picks.length === 3),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "axis": return score({ ...s, axes: s.axes.map((n, i) => (i === a.index ? clamp(n + a.by, 1, 6) : n)) });
    case "flags": {
      const flags = clamp(a.value, MIN_FLAGS, MAX_FLAGS);
      return score({ ...s, flags, picks: s.picks.filter((p) => p < flags) });
    }
    case "plan": return score({ ...s, plan: a.value });
    case "join": return score({ ...s, join: a.value });
    case "pick": {
      if (s.picks.includes(a.flag)) return { ...s, picks: s.picks.filter((p) => p !== a.flag) };
      // a fourth pick starts over, so the table never grows past eight settings
      return score({ ...s, picks: s.picks.length === 3 ? [a.flag] : [...s.picks, a.flag].sort((x, y) => x - y) });
    }
    case "reset": return init();
  }
}
