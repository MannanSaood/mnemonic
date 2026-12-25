// After this, the reader can answer: how can questions with two answers make a good forecast, and
// when do I stop adding them? (Each small tree learns the errors the others left. Together they
// follow any shape. Past some point they follow the noise, and the error on new days rises.)
//
// Invented orders per minute over a day, from a fixed seed. The trees are real: each is one question,
// the one that lowers the squared error most, found by trying every cut.

export interface Point { x: number; y: number }
export interface Stump { cut: number; low: number; high: number }
export const RATE = 0.5, MAX = 400;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Orders per minute at an hour of the day: lunch, and a larger peak in the evening. */
export const truth = (h: number) => 6 + 34 * Math.exp(-(((h - 12.5) / 1.6) ** 2)) + 52 * Math.exp(-(((h - 19) / 2) ** 2));
const measure = (n: number, seed: number): Point[] => {
  const next = rng(seed);
  return Array.from({ length: n }, (_, i) => { const x = ((i + next()) / n) * 24; return { x, y: Math.max(0, truth(x) + (next() + next() + next() - 1.5) * 26) }; });
};
export const TRAIN = measure(48, 6), FRESH = measure(90, 40);
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
export const AVERAGE = mean(TRAIN.map((p) => p.y));

/** The tree for one given question: the average of what is left on each side. */
export function ask(cut: number, left: number[]): Stump {
  return { cut, low: mean(left.filter((_, i) => TRAIN[i].x < cut)), high: mean(left.filter((_, i) => TRAIN[i].x >= cut)) };
}
/** Try every cut between two neighbours and keep the best. Points are in order of x. */
export function bestStump(left: number[]): Stump {
  const n = left.length, all = left.reduce((a, b) => a + b, 0);
  let sum = 0, win = 1, gain = -1;
  for (let i = 1; i < n; i++) {
    sum += left[i - 1];
    const g = (sum * sum) / i + ((all - sum) ** 2) / (n - i);
    if (g > gain + 1e-12) { gain = g; win = i; }
  }
  return ask((TRAIN[win - 1].x + TRAIN[win].x) / 2, left);
}
export const say = (s: Stump, x: number) => (x < s.cut ? s.low : s.high);
/** The first tree counts in full, each later one with half of its answer. */
export const forecast = (trees: Stump[], x: number) => trees.reduce((s, t, i) => s + (i ? RATE : 1) * say(t, x), AVERAGE);
export const leftOver = (trees: Stump[]) => TRAIN.map((p) => p.y - forecast(trees, p.x));
export const miss = (trees: Stump[], pts: Point[]) => Math.sqrt(mean(pts.map((p) => (p.y - forecast(trees, p.x)) ** 2)));

export interface Score { train: number; fresh: number }
export interface State { cut: number; trees: Stump[]; scores: Score[]; guess: string | null }
export type Action = { type: "guess"; value: string } | { type: "cut"; value: number } | { type: "best" } | { type: "add"; n: number } | { type: "reset" };
const start = (cut: number): Pick<State, "cut" | "trees" | "scores"> => {
  const trees = [ask(cut, leftOver([]))];
  return { cut, trees, scores: [{ train: miss(trees, TRAIN), fresh: miss(trees, FRESH) }] };
};
export const init = (): State => ({ ...start(6), guess: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.trees.length >= 100 ? s : { ...s, guess: a.value };
    case "cut": return { ...s, ...start(a.value) };
    case "best": return { ...s, ...start(Math.round(bestStump(leftOver([])).cut * 4) / 4) };
    case "add": {
      const trees = [...s.trees], scores = [...s.scores];
      const left = leftOver(trees), off = FRESH.map((p) => p.y - forecast(trees, p.x));
      for (let i = 0; i < a.n && trees.length < MAX; i++) {
        const t = bestStump(left);
        trees.push(t);
        TRAIN.forEach((p, k) => { left[k] -= RATE * say(t, p.x); });
        FRESH.forEach((p, k) => { off[k] -= RATE * say(t, p.x); });
        scores.push({ train: Math.sqrt(mean(left.map((v) => v * v))), fresh: Math.sqrt(mean(off.map((v) => v * v))) });
      }
      return { ...s, trees, scores };
    }
    case "reset": return init();
  }
}
/** The number of trees with the lowest miss on new days, among those built so far. */
export const bestCount = (scores: Score[]) => scores.reduce((b, s, i) => (s.fresh < scores[b].fresh ? i : b), 0) + 1;
export const clock = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
