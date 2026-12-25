// After this, the reader can answer: how sure is a score from a small test set, and how often
// would the worse of two prompts win the comparison by luck?
// A small simulation: each prompt has a fixed true pass rate per kind of case (made up), and every
// run draws real cases at random from that. No model is called.

export const KINDS = [
  { name: "Order status", share: 0.3, a: 0.95, b: 0.95 },
  { name: "Refund rules", share: 0.3, a: 0.7, b: 0.9 },
  { name: "Address change", share: 0.2, a: 0.8, b: 0.85 },
  { name: "Not our topic", share: 0.2, a: 0.65, b: 0.6 },
] as const;
const truth = (k: "a" | "b") => KINDS.reduce((n, x) => n + x.share * x[k], 0);
export const TRUE_A = truth("a"), TRUE_B = truth("b"); // 78.5% and 84.5%
export const SIZES = [20, 50, 200, 1000] as const;
export const REPEATS = 200;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export interface Run { n: number; a: number; b: number; fixed: number; broken: number; kinds: { n: number; a: number; b: number }[] }
/** Both prompts answer the same cases. Half of the luck is shared, because a hard case is hard for both. */
export function evaluate(n: number, seed: number): Run {
  const r = rng(seed), run: Run = { n, a: 0, b: 0, fixed: 0, broken: 0, kinds: KINDS.map(() => ({ n: 0, a: 0, b: 0 })) };
  for (let i = 0; i < n; i++) {
    let x = r(), k = 0;
    while (k < KINDS.length - 1 && x >= KINDS[k].share) x -= KINDS[k++].share;
    const u = r(), v = r() < 0.5 ? u : r();
    const a = u < KINDS[k].a, b = v < KINDS[k].b, kind = run.kinds[k];
    kind.n++;
    if (a) { run.a++; kind.a++; }
    if (b) { run.b++; kind.b++; }
    if (b && !a) run.fixed++;
    if (a && !b) run.broken++;
  }
  return run;
}
/** Half the width of a 95% interval around a pass rate (normal approximation). */
export const margin = (passed: number, n: number) => { const p = passed / n; return 1.96 * Math.sqrt((p * (1 - p)) / n); };
/** Is the difference larger than luck explains? Only cases where the prompts disagree count. */
export const sure = (r: Pick<Run, "fixed" | "broken">) => Math.abs(r.fixed - r.broken) > 1.96 * Math.sqrt(r.fixed + r.broken);

export interface Many { diffs: number[]; wrong: number; ties: number; sureRight: number; sureWrong: number }
export function repeat(n: number, seed: number): Many {
  const m: Many = { diffs: [], wrong: 0, ties: 0, sureRight: 0, sureWrong: 0 };
  for (let i = 0; i < REPEATS; i++) {
    const r = evaluate(n, seed * 1000 + i);
    m.diffs.push((r.b - r.a) / n);
    if (r.b < r.a) m.wrong++; else if (r.b === r.a) m.ties++;
    if (sure(r)) { if (r.b > r.a) m.sureRight++; else m.sureWrong++; }
  }
  return m;
}

export const DEMOS = [
  { q: "Where is my order?", a: true, b: true },
  { q: "Can I return an opened item?", a: true, b: true },
  { q: "Write me a poem about shoes.", a: true, b: false },
] as const;

export interface State { guess: "a" | "b" | null; n: number; seed: number; run: Run | null; many: Many | null; sizes: number[] }
export type Action = { type: "guess"; value: "a" | "b" } | { type: "size"; n: number } | { type: "run" } | { type: "repeat" } | { type: "reset" };
export const init = (): State => ({ guess: null, n: 50, seed: 0, run: null, many: null, sizes: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.run ? s : { ...s, guess: a.value };
    case "size": return { ...s, n: a.n, run: s.run ? evaluate(a.n, s.seed + 3) : null, many: s.many ? repeat(a.n, 7) : null, sizes: s.many && !s.sizes.includes(a.n) ? [...s.sizes, a.n] : s.sizes };
    case "run": return { ...s, seed: s.seed + 1, run: evaluate(s.n, s.seed + 4) };
    case "repeat": return { ...s, many: repeat(s.n, 7), sizes: s.sizes.includes(s.n) ? s.sizes : [...s.sizes, s.n] };
    case "reset": return init();
  }
}
