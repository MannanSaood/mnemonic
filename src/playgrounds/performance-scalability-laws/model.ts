// Purpose: after this, the reader can answer: "How many nodes should we buy, and could buying more make us slower?"
// Insight: waiting for each other limits the gain; agreeing with each other makes extra nodes slower.
// Three or more measurements of throughput, spread out, find the peak before the money is spent.
//
// Mechanism: every request takes a cluster-wide turn, and during its turn it tells every peer the new value.
// The turn is alpha + beta*N of a request's own work, and up to N-1 others are ahead in the queue, so
// cost per request = 1 + (N-1)(alpha + beta*N), which is the Universal Scalability Law.

export const LAMBDA = 1000; // requests per second on one node
export const SIZES = [1, 2, 4, 8, 12, 16, 24, 32] as const;
export const BUY = [8, 12, 16, 24, 32, 48] as const;
export const START_N = 8;
export const MAX_N = 48;
export const NEED = 10000;

export type Design = "asis" | "quick" | "silent" | "lease";
export const DESIGNS: Record<Design, { alpha: number; beta: number; label: string }> = {
  asis: { alpha: 0.02, beta: 0.004, label: "as written" },
  quick: { alpha: 0.01, beta: 0.004, label: "halve the turn" },
  silent: { alpha: 0.02, beta: 0, label: "stop telling peers" },
  lease: { alpha: 0.002, beta: 0, label: "lease 500 at a time" },
};

export function usl(n: number, lambda: number, alpha: number, beta: number): number {
  return (lambda * n) / (1 + alpha * (n - 1) + beta * n * (n - 1));
}
export const truth = (d: Design, n: number) => usl(n, LAMBDA, DESIGNS[d].alpha, DESIGNS[d].beta);

/** Continuous peak of the curve, or null when it never falls. */
export const peakOf = (alpha: number, beta: number): number | null =>
  beta <= 1e-9 ? null : Math.max(1, Math.sqrt(Math.max(0, 1 - alpha) / beta));

/** Where one unit of node time goes at size n. */
export function split(d: Design, n: number) {
  const { alpha, beta } = DESIGNS[d], w = alpha * (n - 1), a = beta * n * (n - 1), t = 1 + w + a;
  return { work: 1 / t, wait: w / t, agree: a / t };
}

// Real load tests wobble. Fixed per size, within 1%, so every reader gets the same run.
const WOBBLE: Record<number, number> = { 1: 0.003, 2: -0.006, 4: 0.005, 8: 0, 12: -0.007, 16: 0.004, 24: 0.006, 32: -0.004 };
export const measure = (d: Design, n: number) => Math.round(truth(d, n) * (1 + (WOBBLE[n] ?? 0)) / 10) * 10;

export interface Point { n: number; x: number }
export interface Fit { lambda: number; alpha: number; beta: number; peak: number | null }

/** Solve a small linear system by Gaussian elimination. */
function solve(m: number[][], v: number[]): number[] {
  const n = v.length, a = m.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < n; c++) {
    const p = a.slice(c).reduce((b, _, i) => (Math.abs(a[c + i][c]) > Math.abs(a[b][c]) ? c + i : b), c);
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((r, i) => r[n] / r[i]);
}

/** Least squares on n/X = a + b(n-1) + c*n(n-1), weighted so every test counts by relative error. */
export function fit(points: Point[]): Fit | null {
  if (new Set(points.map((p) => p.n)).size < 3) return null;
  const terms = [() => 1, (n: number) => n - 1, (n: number) => n * (n - 1)];
  const run = (use: number[]) => {
    const rows = points.map((p) => use.map((t) => terms[t](p.n) * (p.x / p.n)));
    const m = use.map((_, i) => use.map((_, j) => rows.reduce((s, r) => s + r[i] * r[j], 0)));
    const v = use.map((_, i) => rows.reduce((s, r) => s + r[i], 0));
    const got = solve(m, v), out = [0, 0, 0];
    use.forEach((t, i) => (out[t] = got[i]));
    return out;
  };
  let [a, b, c] = run([0, 1, 2]);
  if (c < 0) { [a, b] = run([0, 1]); c = 0; }
  if (b < 0) { [a, , c] = run([0, 2]); b = 0; }
  if (c < 0) c = 0;
  const alpha = b / a, beta = c / a;
  return { lambda: 1 / a, alpha, beta, peak: peakOf(alpha, beta) };
}

export const ERR = 0.02;
/** Where the peak could be if every test were off by up to 2%: refit for every combination of errors. */
export function peakRange(points: Point[]): { low: number; high: number | null } | null {
  if (!fit(points)) return null;
  let low = Infinity, high: number | null = 0;
  for (let mask = 0; mask < 1 << points.length; mask++) {
    const f = fit(points.map((p, i) => ({ n: p.n, x: p.x * (mask & (1 << i) ? 1 + ERR : 1 - ERR) })))!;
    if (f.peak === null || f.peak > 200) high = null;
    else { low = Math.min(low, f.peak); if (high !== null) high = Math.max(high, f.peak); }
  }
  return { low, high };
}

export type Guess = "23000" | "14000" | "5700";
export const ANSWER: Guess = "5700";
export interface State { guess: Guess | null; design: Design; tested: number[]; bought: { n: number; design: Design }[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "test"; n: number } | { type: "buy"; n: number }
  | { type: "design"; value: Design } | { type: "reset" };

export const init = (): State => ({ guess: null, design: "asis", tested: [START_N], bought: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.bought.length ? s : { ...s, guess: a.value };
    case "test": {
      if (s.tested.includes(a.n)) return s.tested.length > 1 ? { ...s, tested: s.tested.filter((n) => n !== a.n) } : s;
      return { ...s, tested: [...s.tested, a.n].sort((x, y) => x - y) };
    }
    case "buy": return { ...s, bought: [{ n: a.n, design: s.design }, ...s.bought.filter((b) => b.n !== a.n || b.design !== s.design)].slice(0, 6) };
    case "design": return { ...s, design: a.value };
    case "reset": return init();
  }
}

export const pointsOf = (s: State): Point[] => s.tested.map((n) => ({ n, x: measure(s.design, n) }));
/** Nodes that had to be running, for all tests together. */
export const testCost = (s: State) => s.tested.reduce((t, n) => t + n, 0);
