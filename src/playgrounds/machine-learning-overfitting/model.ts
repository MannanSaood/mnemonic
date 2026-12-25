// After this, the reader can answer: how do I see that a model learned the noise? (Training error
// always falls when the curve gets more freedom. The error on new points falls and then rises.
// More data or a penalty on large weights calms the same curve down.)
//
// Invented measurements from a fixed seed: load of a service against response time. Every curve is
// a real least-squares fit, worked out in the browser.

export interface Point { x: number; y: number }
export const MAX_DEGREE = 11;
export const SIZES = [12, 60] as const;
export type Size = (typeof SIZES)[number];
export const PENALTIES = [0, 0.03, 3] as const;
export type Penalty = (typeof PENALTIES)[number];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Response time in ms at a load between 0 and 1 (of 1,000 requests per second). */
export const truth = (x: number) => 40 + 18 / (1.12 - x);
function measure(n: number, seed: number): Point[] {
  const next = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const x = (i + 0.2 + 0.6 * next()) / n;
    return { x, y: truth(x) + (next() + next() + next() - 1.5) * 36 };
  });
}
export const TRAIN: Record<Size, Point[]> = { 12: measure(12, 4), 60: measure(60, 9) };
export const FRESH = measure(80, 77);

/** Legendre polynomials on -1..1: the same curves as 1, x, x², ... with far better numbers. */
function terms(x: number, degree: number): number[] {
  const u = 2 * x - 1, t = [1, u];
  for (let k = 1; k < degree; k++) t.push(((2 * k + 1) * u * t[k] - k * t[k - 1]) / (k + 1));
  return t.slice(0, degree + 1);
}
export interface Curve { w: number[] }
export function fit(pts: Point[], degree: number, penalty: number): Curve {
  const n = degree + 1, rows = pts.map((p) => terms(p.x, degree));
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) =>
    j === n ? rows.reduce((s, r, k) => s + r[i] * pts[k].y, 0) : rows.reduce((s, r) => s + r[i] * r[j], 0) + (i === j && i > 0 ? penalty : 0)));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c] / a[c][c]; for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k]; }
  }
  return { w: a.map((r, i) => r[n] / r[i]) };
}
export const at = (c: Curve, x: number) => terms(x, c.w.length - 1).reduce((s, t, i) => s + t * c.w[i], 0);
/** Typical miss in ms: the root of the mean squared error. */
export const miss = (c: Curve, pts: Point[]) => Math.sqrt(pts.reduce((s, p) => s + (p.y - at(c, p.x)) ** 2, 0) / pts.length);

export interface Row { degree: number; train: number; fresh: number }
const memo = new Map<string, Row[]>();
/** Both errors for every degree. */
export function sweep(size: Size, penalty: Penalty): Row[] {
  const key = `${size}/${penalty}`;
  if (!memo.has(key)) memo.set(key, Array.from({ length: MAX_DEGREE + 1 }, (_, degree) => { const c = fit(TRAIN[size], degree, penalty); return { degree, train: miss(c, TRAIN[size]), fresh: miss(c, FRESH) }; }));
  return memo.get(key)!;
}
export const best = (rows: Row[]) => rows.reduce((a, b) => (b.fresh < a.fresh ? b : a)).degree;

export interface State { degree: number; size: Size; penalty: Penalty; guess: string | null; visited: number[] }
export type Action = { type: "guess"; value: string } | { type: "degree"; value: number } | { type: "size"; value: Size } | { type: "penalty"; value: Penalty } | { type: "reset" };
export const init = (): State => ({ degree: 1, size: 12, penalty: 0, guess: null, visited: [1] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.visited.includes(MAX_DEGREE) ? s : { ...s, guess: a.value };
    case "degree": return { ...s, degree: a.value, visited: s.visited.includes(a.value) ? s.visited : [...s.visited, a.value] };
    case "size": return { ...s, size: a.value };
    case "penalty": return { ...s, penalty: a.value };
    case "reset": return init();
  }
}
