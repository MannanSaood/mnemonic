// After this, the reader can answer: why does training crawl, zigzag or fly off, and what repairs it?
// (The slope says where down is, and the step size says how far to go. One step size has to suit all
// inputs, so inputs of very different size make a narrow valley. Scaling makes it round.)
//
// Forty invented deliveries from a fixed seed. Two weights are learned with real gradient descent on
// the mean squared error. Inputs and target are centred, so no third knob is needed.

export type Unit = "km" | "metres" | "scaled";
export const UNITS: Record<Unit, { label: string; note: string }> = {
  km: { label: "km and items", note: "Distance from 0 to 20, items from 1 to 4. The distance varies about five times as much." },
  metres: { label: "metres and items", note: "Distance from 0 to 20,000, items from 1 to 4. The same trips, another unit." },
  scaled: { label: "both scaled", note: "Each input: subtract its average, divide by its spread. Both now vary by about 1." },
};
export const RATES = [0.001, 0.01, 0.025, 0.05, 0.4, 1.1] as const;
export const MAX_STEPS = 200;
/** Within one percent of the lowest error that can be reached. */
export const CLOSE = 1.01;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const next = rng(5);
const RAW = Array.from({ length: 40 }, () => {
  const km = next() * 20, items = 1 + Math.floor(next() * 4);
  return { km, items, min: 10 + 4 * km + 3 * items + (next() - 0.5) * 8 };
});
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const spread = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))); };

export interface Problem { a: number; b: number; c: number; w1: number; w2: number; low: number; pull1: number; pull2: number; total: number }
/** The error as a function of the two weights: a·w1² + 2b·w1·w2 + c·w2² − 2·pull·w + total. */
export function problem(unit: Unit): Problem {
  const km = RAW.map((r) => r.km), items = RAW.map((r) => r.items), y = RAW.map((r) => r.min);
  const f1 = unit === "metres" ? 1000 : unit === "scaled" ? 1 / spread(km) : 1, f2 = unit === "scaled" ? 1 / spread(items) : 1;
  const mk = mean(km), mi = mean(items), my = mean(y);
  const x1 = km.map((v) => (v - mk) * f1), x2 = items.map((v) => (v - mi) * f2), t = y.map((v) => v - my);
  const dot = (p: number[], q: number[]) => mean(p.map((v, i) => v * q[i]));
  const a = dot(x1, x1), b = dot(x1, x2), c = dot(x2, x2), pull1 = dot(x1, t), pull2 = dot(x2, t), total = dot(t, t);
  const det = a * c - b * b, w1 = (pull1 * c - pull2 * b) / det, w2 = (pull2 * a - pull1 * b) / det;
  return { a, b, c, w1, w2, pull1, pull2, total, low: total - pull1 * w1 - pull2 * w2 };
}
const PROBLEMS: Record<Unit, Problem> = { km: problem("km"), metres: problem("metres"), scaled: problem("scaled") };
export const get = (u: Unit) => PROBLEMS[u];
export type Weights = [number, number];
export const loss = (p: Problem, [w1, w2]: Weights) => p.a * w1 * w1 + 2 * p.b * w1 * w2 + p.c * w2 * w2 - 2 * p.pull1 * w1 - 2 * p.pull2 * w2 + p.total;
export const slope = (p: Problem, [w1, w2]: Weights): Weights => [2 * (p.a * w1 + p.b * w2 - p.pull1), 2 * (p.b * w1 + p.c * w2 - p.pull2)];
export function down(p: Problem, w: Weights, rate: number): Weights {
  const [g1, g2] = slope(p, w);
  return [w[0] - rate * g1, w[1] - rate * g2];
}

export type End = "arrived" | "walking" | "flew off";
/** Walk from zero until close, lost, or out of steps. */
export function walk(unit: Unit, rate: number, limit = MAX_STEPS): { path: Weights[]; end: End } {
  const p = get(unit), first = loss(p, [0, 0]);
  const path: Weights[] = [[0, 0]];
  for (let i = 0; i < limit; i++) {
    const w = down(p, path[path.length - 1], rate), e = loss(p, w);
    path.push(w);
    if (!Number.isFinite(e) || e > first * 1000) return { path, end: "flew off" };
    if (e <= p.low * CLOSE) return { path, end: "arrived" };
  }
  return { path, end: "walking" };
}

export interface Run { unit: Unit; rate: number; steps: number; end: End; error: number }
export interface State { unit: Unit; rate: number; path: Weights[]; end: End | null; runs: Run[]; guess: string | null }
export type Action = { type: "guess"; value: string } | { type: "unit"; value: Unit } | { type: "rate"; value: number } | { type: "one" } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ unit: "km", rate: 0.01, path: [[0, 0]], end: null, runs: [], guess: null });
const fresh = (s: State): State => ({ ...s, path: [[0, 0]], end: null });
const note = (s: State): State => {
  if (!s.end) return s;
  const run: Run = { unit: s.unit, rate: s.rate, steps: s.path.length - 1, end: s.end, error: loss(get(s.unit), s.path[s.path.length - 1]) };
  return { ...s, runs: [run, ...s.runs.filter((r) => r.unit !== run.unit || r.rate !== run.rate)].slice(0, 8) };
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.runs.some((r) => r.unit === "metres") ? s : { ...s, guess: a.value };
    case "unit": return fresh({ ...s, unit: a.value });
    case "rate": return fresh({ ...s, rate: a.value });
    case "one": {
      if (s.end) return s;
      const p = get(s.unit), w = down(p, s.path[s.path.length - 1], s.rate), path = [...s.path, w], e = loss(p, w);
      const end: End | null = e > loss(p, [0, 0]) * 1000 ? "flew off" : e <= p.low * CLOSE ? "arrived" : path.length > MAX_STEPS ? "walking" : null;
      return note({ ...s, path, end });
    }
    case "run": return note({ ...s, ...walk(s.unit, s.rate) });
    case "reset": return init();
  }
}
