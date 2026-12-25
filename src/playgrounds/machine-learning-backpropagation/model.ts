// After this, the reader can answer: how does a network find out how much each weight is to blame?
// (Walk back from the error. At each step multiply what arrives by the local slope. One walk gives
// all slopes; nudging needs one full pass for every weight.)
//
// A network with one hidden unit forecasts a response time (in units of 10 ms) from the load
// (in thousands of requests per second). One measurement: at load 2 it was 5.

export const KEYS = ["w1", "b1", "w2", "b2"] as const;
export type Key = (typeof KEYS)[number];
export type Weights = Record<Key, number>;
export const LOAD = 2, WANT = 5, RATE = 0.02, NUDGE = 0.001;
export const START: Weights = { w1: 1.5, b1: -1, w2: 0.5, b2: 1 };

export interface Pass { sum: number; bend: number; y: number; loss: number }
export function forward(w: Weights): Pass {
  const sum = w.w1 * LOAD + w.b1, bend = Math.max(0, sum), y = w.w2 * bend + w.b2;
  return { sum, bend, y, loss: (y - WANT) ** 2 };
}
export interface Slopes extends Weights { y: number; bend: number; sum: number }
/** One walk back. Each line uses the result of the line above. */
export function backward(w: Weights): Slopes {
  const p = forward(w);
  const y = 2 * (p.y - WANT), bend = y * w.w2, sum = p.sum > 0 ? bend : 0;
  return { y, w2: y * p.bend, b2: y, bend, sum, w1: sum * LOAD, b1: sum };
}
/** The slow way: change one weight a little, run everything again. */
export const nudge = (w: Weights, k: Key) => (forward({ ...w, [k]: w[k] + NUDGE }).loss - forward(w).loss) / NUDGE;

/** What each step back reveals, with the sum behind it. */
export const STEPS = 4;
export function shown(w: Weights, back: number): { text: string }[] {
  const p = forward(w), s = backward(w), f = (v: number) => num(v);
  return [
    { text: `The loss is (${f(p.y)} − ${WANT})². Its slope for the forecast is 2 × (${f(p.y)} − ${WANT}) = ${f(s.y)}.` },
    { text: `The forecast is w2 × ${f(p.bend)} + b2. So w2 gets ${f(s.y)} × ${f(p.bend)} = ${f(s.w2)}, b2 gets ${f(s.b2)}, and ${f(s.y)} × ${f(w.w2)} = ${f(s.bend)} goes on to the bend.` },
    { text: p.sum > 0 ? `The sum is above 0, so the bend passes ${f(s.sum)} on unchanged.` : "The sum is not above 0, so the bend is shut. Nothing gets through." },
    { text: `The sum is w1 × ${LOAD} + b1. So w1 gets ${f(s.sum)} × ${LOAD} = ${f(s.w1)}, and b1 gets ${f(s.b1)}.` },
  ].slice(0, back);
}

export interface State { w: Weights; back: number; held: Weights; clear: boolean; losses: number[]; guess: string | null; revealed: boolean; checked: Key[] }
export type Action =
  | { type: "guess"; value: string } | { type: "back" } | { type: "set"; key: Key; value: number } | { type: "check"; key: Key }
  | { type: "learn"; times: number } | { type: "clear" } | { type: "restart" } | { type: "reset" };
const NOTHING: Weights = { w1: 0, b1: 0, w2: 0, b2: 0 };
export const init = (): State => ({ w: START, back: 0, held: NOTHING, clear: true, losses: [], guess: null, revealed: false, checked: [] });
/** One step of training. If old slopes are not cleared, the new ones are added on top. */
function learn(s: State): State {
  const g = backward(s.w), held = { ...NOTHING }, w = { ...s.w };
  for (const k of KEYS) { held[k] = (s.clear ? 0 : s.held[k]) + g[k]; w[k] -= RATE * held[k]; }
  return { ...s, w, held, losses: [...(s.losses.length ? s.losses : [forward(s.w).loss]), forward(w).loss] };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "back": { const back = Math.min(STEPS, s.back + 1); return { ...s, back, revealed: s.revealed || back === STEPS }; }
    case "set": return { ...s, w: { ...s.w, [a.key]: a.value }, losses: [], held: NOTHING };
    case "check": return s.checked.includes(a.key) ? s : { ...s, checked: [...s.checked, a.key] };
    case "learn": { let n = { ...s, back: STEPS, revealed: true }; for (let i = 0; i < a.times; i++) n = learn(n); return n; }
    case "clear": return { ...s, clear: !s.clear, w: START, held: NOTHING, losses: [] };
    case "restart": return { ...s, w: START, held: NOTHING, losses: [] };
    case "reset": return init();
  }
}
export const num = (v: number) => String(+v.toFixed(Math.abs(v) < 10 ? 2 : 1) || 0).replace("-", "−");
