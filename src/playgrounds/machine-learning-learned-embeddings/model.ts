// After this, the reader can answer: where do the positions of an embedding come from, and what does
// near mean? (They come from predicting neighbours. Near means "used alike", so habits and one-off
// events in the data end up in the positions too.)
//
// Invented orders of an office supplier. Each product gets two numbers, trained to predict which other
// products share an order with it (skip-gram with a full softmax, plain gradient descent).

export const PRODUCTS = ["coffee", "filters", "sugar", "mugs", "paper", "envelopes", "toner North", "toner South", "keyboard", "mouse", "headset", "monitor"] as const;
const HABITS = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]];
export const MUGS = 3, NORTH = 6, SOUTH = 7;
export const ORDERS = [15, 600] as const;
export type Orders = (typeof ORDERS)[number];
export const STOPS = [0, 5, 15, 40, 100, 300] as const;
export const LAST = STOPS.length - 1;

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** An order: two to four products of one habit, sometimes a stray one, never both toners. */
export function baskets(orders: Orders, promo: boolean): number[][] {
  const r = random(9);
  return Array.from({ length: orders }, () => {
    const kind = HABITS[Math.floor(r() * 3)], items = new Set<number>(), n = 2 + Math.floor(r() * 3), stray = r() < 0.15, other = Math.floor(r() * 12);
    for (let i = 0; i < 12 && items.size < n; i++) {
      const p = kind[Math.floor(r() * 4)];
      if ((p === NORTH && items.has(SOUTH)) || (p === SOUTH && items.has(NORTH))) continue;
      items.add(p);
    }
    if (stray && !(other === NORTH && items.has(SOUTH)) && !(other === SOUTH && items.has(NORTH))) items.add(other);
    if (promo && (items.has(NORTH) || items.has(SOUTH))) items.add(MUGS); // a free mug with every toner
    return [...items].sort((a, b) => a - b);
  });
}
export function together(list: number[][]): number[][] {
  const c = PRODUCTS.map(() => PRODUCTS.map(() => 0));
  for (const b of list) for (const i of b) for (const j of b) if (i !== j) c[i][j]++;
  return c;
}

export type Vec = [number, number];
function train(counts: number[][]): Vec[][] {
  const r = random(3), n = PRODUCTS.length, small = (): Vec => [r() - 0.5, r() - 0.5];
  const own = PRODUCTS.map(small), ctx = PRODUCTS.map(small), kept: Vec[][] = [], rows = counts.map((c) => c.reduce((a, b) => a + b, 0));
  for (let t = 0; ; t++) {
    if ((STOPS as readonly number[]).includes(t)) kept.push(own.map((v) => [...v] as Vec));
    if (t === STOPS[LAST]) return kept;
    const go = own.map((): Vec => [0, 0]), gc = own.map((): Vec => [0, 0]);
    for (let i = 0; i < n; i++) {
      if (!rows[i]) continue;
      const e = ctx.map((c) => Math.exp(own[i][0] * c[0] + own[i][1] * c[1])), all = e.reduce((a, b) => a + b, 0);
      for (let j = 0; j < n; j++) {
        const miss = e[j] / all - counts[i][j] / rows[i];
        for (const d of [0, 1]) { go[i][d] += miss * ctx[j][d]; gc[j][d] += miss * own[i][d]; }
      }
    }
    for (let i = 0; i < n; i++) for (const d of [0, 1]) { own[i][d] -= 0.35 * go[i][d]; ctx[i][d] -= 0.35 * gc[i][d]; }
  }
}
const cache = new Map<string, { counts: number[][]; kept: Vec[][] }>();
export function world(orders: Orders, promo: boolean) {
  const key = `${orders}/${promo}`;
  let w = cache.get(key);
  if (!w) { const counts = together(baskets(orders, promo)); cache.set(key, (w = { counts, kept: train(counts) })); }
  return w;
}
export const cosine = (a: Vec, b: Vec) => (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
export function nearest(vecs: Vec[], i: number): { i: number; like: number }[] {
  return vecs.map((v, j) => ({ i: j, like: cosine(vecs[i], v) })).filter((x) => x.i !== i).sort((a, b) => b.like - a.like);
}

export interface State { orders: Orders; promo: boolean; stop: number; pick: number; guess: string | null; revealed: boolean; mugsBefore: string | null }
export type Action = { type: "guess"; value: string } | { type: "pick"; value: number } | { type: "stop"; value: number } | { type: "orders"; value: Orders } | { type: "promo" } | { type: "reset" };
export const init = (): State => ({ orders: 600, promo: false, stop: 0, pick: NORTH, guess: null, revealed: false, mugsBefore: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "pick": return { ...s, pick: a.value };
    case "stop": return { ...s, stop: a.value, revealed: s.revealed || a.value === LAST };
    case "orders": return { ...s, orders: a.value };
    case "promo": return { ...s, promo: !s.promo, pick: MUGS };
    case "reset": return init();
  }
}
