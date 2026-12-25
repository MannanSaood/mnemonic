// Asymptotics playground: what a growth label promises, and what it leaves out.
//
// After this, the reader can answer: "One method is O(n) and the other O(n^2). Which one is faster
// at the batch size I have, and what exactly does each label claim?"
// Core insight: the label describes growth and leaves out the price of one step. An O(n) method
// that pays a network round trip per item loses to an O(n^2) loop in memory until n is about
// 100,000. And big O is an upper bound, so "O(n^2)" may be said of a method that is linear.
//
// Steps are counted exactly. Times are steps times an assumed price per step, shown in the view.
// Pure and deterministic; `run` executes the real loop on small batches to check the counts.

export const SIZES = [10, 50, 100, 500, 1_000, 5_000, 10_000, 50_000, 100_000, 200_000, 500_000, 1_000_000] as const;
export const COMPARE_NS = 10, HASH_NS = 100;
export const RTTS = [0.1, 0.5, 2] as const; // milliseconds
export type Method = "loop" | "redis" | "set";
export type Batch = "distinct" | "same";

/** Steps each method does on n ids: comparisons, round trips, hash-table inserts. */
export function steps(m: Method, n: number, batch: Batch): number {
  return m !== "loop" ? n : batch === "distinct" ? (n * (n - 1)) / 2 : n - 1;
}
export const price = (m: Method, rtt: number) => (m === "loop" ? COMPARE_NS : m === "redis" ? rtt * 1e6 : HASH_NS);
export const nanos = (m: Method, n: number, batch: Batch, rtt: number) => steps(m, n, batch) * price(m, rtt);
/** The batch size at which the loop and one round trip per id cost the same (all ids different). */
export const crossover = (rtt: number) => 1 + (2 * rtt * 1e6) / COMPARE_NS;

/** The real loop: compare each id with those kept so far, stop at the first match. */
export function run(ids: string[]): { kept: string[]; comparisons: number } {
  const kept: string[] = [];
  let comparisons = 0;
  for (const id of ids) {
    let dup = false;
    for (const k of kept) { comparisons++; if (k === id) { dup = true; break; } }
    if (!dup) kept.push(id);
  }
  return { kept, comparisons };
}

export const CLAIMS = [
  { id: "O1", label: "O(n)", kind: "O", power: 1 },
  { id: "O2", label: "O(n²)", kind: "O", power: 2 },
  { id: "O3", label: "O(n³)", kind: "O", power: 3 },
  { id: "T2", label: "Θ(n²)", kind: "T", power: 2 },
] as const;
export type ClaimId = (typeof CLAIMS)[number]["id"];
export type Trend = "falls" | "level" | "climbs";
export const PROBES = [10, 1_000, 100_000] as const;

/** Divide the loop's steps by the claimed function. The trend of that ratio decides the claim. */
export function judge(id: ClaimId, batch: Batch): { ratios: number[]; trend: Trend; holds: boolean } {
  const c = CLAIMS.find((x) => x.id === id)!, grows = batch === "distinct" ? 2 : 1;
  const trend: Trend = c.power > grows ? "falls" : c.power === grows ? "level" : "climbs";
  return {
    ratios: PROBES.map((n) => steps("loop", n, batch) / n ** c.power),
    trend, holds: c.kind === "O" ? trend !== "climbs" : trend === "level",
  };
}

export const CHALLENGES = [
  { id: "loses", text: "Find a batch size at which the O(n) method beats the O(n²) loop." },
  { id: "flip", text: "At 50,000 ids, change the round trip so that the winner changes." },
  { id: "loose", text: "Find a true claim whose ratio falls towards zero." },
  { id: "theta", text: "Change the batch so that Θ(n²) becomes false." },
] as const;
type Done = Record<(typeof CHALLENGES)[number]["id"], boolean>;

export type Prediction = "linear" | "quadratic" | "same";
export interface State {
  size: number; // index into SIZES
  rtt: (typeof RTTS)[number];
  batch: Batch;
  claim: ClaimId;
  prediction: Prediction | null;
  revealed: boolean;
  /** Winners seen at 50,000 ids. */
  seen: Method[];
  done: Done;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "size"; value: number }
  | { type: "rtt"; value: State["rtt"] }
  | { type: "batch"; value: Batch }
  | { type: "claim"; value: ClaimId }
  | { type: "reset" };

export const init = (): State => ({
  size: 1, rtt: 0.5, batch: "distinct", claim: "O2", prediction: null, revealed: false, seen: [],
  done: { loses: false, flip: false, loose: false, theta: false },
});

/** The cheaper of the two methods in the question. */
export function winner(s: Pick<State, "size" | "batch" | "rtt">): "loop" | "redis" {
  const n = SIZES[s.size];
  return nanos("loop", n, s.batch, s.rtt) <= nanos("redis", n, s.batch, s.rtt) ? "loop" : "redis";
}

function score(s: State, by: Action["type"]): State {
  const at50k = SIZES[s.size] === 50_000 && s.batch === "distinct", w = winner(s);
  const seen = at50k && !s.seen.includes(w) ? [...s.seen, w] : s.seen;
  const j = judge(s.claim, s.batch);
  return {
    ...s, seen, revealed: s.revealed || SIZES[s.size] >= 500,
    done: {
      loses: s.done.loses || w === "redis",
      flip: s.done.flip || seen.length === 2,
      loose: s.done.loose || ((by === "claim" || by === "batch") && j.holds && j.trend === "falls"),
      theta: s.done.theta || (s.claim === "T2" && !j.holds),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "size": return score({ ...s, size: Math.max(0, Math.min(SIZES.length - 1, Math.round(a.value))) }, a.type);
    case "rtt": return score({ ...s, rtt: a.value }, a.type);
    case "batch": return score({ ...s, batch: a.value }, a.type);
    case "claim": return score({ ...s, claim: a.value }, a.type);
    case "reset": return init();
  }
}
