// After this, the reader can answer: how many random requests does it take until every one of n pods has got one?
// Insight: the first pods come quickly and the last ones slowly. While k pods are still cold, the next new one
// takes n/k requests. The sum n/n + ... + n/2 + n/1 is n times the harmonic number, about n times ln n.

export const RUNS = 300;
export const PODS = [10, 25, 50, 100, 200, 400];
export type Prediction = "n" | "2n" | "5n" | "nn";

/** A small random generator, so that a run can be repeated. */
function random(seed: number): () => number {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** For each pod, the number of the first request that reached it. */
export function firstHits(pods: number, seed: number): number[] {
  const next = random(seed), hits = new Array<number>(pods).fill(0);
  for (let request = 1, cold = pods; cold > 0; request++) {
    const pod = Math.floor(next() * pods);
    if (hits[pod] === 0) { hits[pod] = request; cold--; }
  }
  return hits;
}
export const allWarm = (pods: number, seed: number) => Math.max(...firstHits(pods, seed));
export const manyRuns = (pods: number) => Array.from({ length: RUNS }, (_, i) => allWarm(pods, i + 1));

export function harmonic(n: number): number {
  let sum = 0;
  for (let k = 1; k <= n; k++) sum += 1 / k;
  return sum;
}
export const average = (pods: number) => pods * harmonic(pods);
/** So many requests leave a pod cold with a chance of at most risk. */
export const enough = (pods: number, risk: number) => Math.ceil(pods * (Math.log(pods) + Math.log(1 / risk)));
/** The natural logarithm of n!, exact and by Stirling's formula. */
export const logFactorial = (n: number) => { let sum = 0; for (let k = 2; k <= n; k++) sum += Math.log(k); return sum; };
export const stirling = (n: number) => n * Math.log(n) - n + Math.log(2 * Math.PI * n) / 2;

export interface State { pods: number; sent: number; seed: number; n: number; prediction: Prediction | null; revealed: boolean }
export type Action = { type: "predict"; value: Prediction } | { type: "pods"; value: number } | { type: "send"; value: number } | { type: "again" } | { type: "n"; value: number } | { type: "reset" };
export const init = (): State => ({ pods: 100, sent: 0, seed: 1, n: 10, prediction: null, revealed: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "pods": return { ...s, pods: a.value, sent: 0 };
    case "send": return { ...s, sent: a.value, revealed: s.revealed || a.value >= allWarm(s.pods, s.seed) };
    case "again": return { ...s, seed: s.seed + 1, sent: 0 };
    case "n": return { ...s, n: a.value };
    case "reset": return init();
  }
}
