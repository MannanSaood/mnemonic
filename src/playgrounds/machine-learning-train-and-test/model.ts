// After this, the reader can answer: why did the test promise more than the launch delivered, and
// how do I split the data? (A random split puts next week, and other visits of the same customer,
// into training. Hold back what will be new after the launch: later weeks, or whole customers.)
//
// An invented shop: 60 customers, one visit a week for 20 weeks. The model is a real nearest-neighbour
// vote: it looks up the five most similar known visits and says what most of them did.

export type Split = "random" | "time" | "customer";
export type Next = "later" | "new";
export const SPLITS: Record<Split, { label: string; note: string }> = {
  random: { label: "Random visits", note: "Every fourth visit or so, picked by chance." },
  time: { label: "The last 5 weeks", note: "Train on weeks 1 to 15, test on weeks 16 to 20." },
  customer: { label: "Whole customers", note: "All visits of 20 customers are held back." },
};
export const NEXTS: Record<Next, { label: string; note: string }> = {
  later: { label: "The same customers, next month", note: "60 known customers in weeks 21 to 25." },
  new: { label: "A new city", note: "200 customers the shop has never seen." },
};
export const CUSTOMERS = 60, NEWCOMERS = 200, WEEKS = 20, LAST = 5;

export interface Visit { customer: number; week: number; looks: number[]; basket: number; bought: boolean }
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Each customer has a habit that changes now and then, and looks (hour, device, distance) that never change. */
function shop(first: number, customers: number, weeks: number, seed: number): Visit[] {
  const next = rng(seed), out: Visit[] = [];
  for (let c = 0; c < customers; c++) {
    const looks = [next(), next(), next()];
    let habit = next() < 0.5;
    for (let week = 1; week <= weeks; week++) {
      if (next() < 0.03) habit = !habit;
      const basket = next(), chance = (habit ? 0.75 : 0) + (basket > 0.5 ? 0.25 : 0);
      out.push({ customer: first + c, week, looks, basket, bought: next() < chance });
    }
  }
  return out;
}
const ALL = shop(0, CUSTOMERS, WEEKS + LAST, 51);
export const KNOWN = ALL.filter((v) => v.week <= WEEKS);
export const FUTURE: Record<Next, Visit[]> = { later: ALL.filter((v) => v.week > WEEKS), new: shop(1000, NEWCOMERS, LAST, 12) };

/** The five nearest known visits vote. */
export function guess(train: Visit[], v: Visit): boolean {
  const near: { d: number; yes: boolean }[] = [];
  for (const t of train) {
    let d = ((t.week - v.week) * 0.02) ** 2 + ((t.basket - v.basket) * 0.3) ** 2;
    for (let i = 0; i < 3; i++) d += (t.looks[i] - v.looks[i]) ** 2;
    if (near.length < 5) near.push({ d, yes: t.bought });
    else if (d < near[4].d) near[4] = { d, yes: t.bought };
    else continue;
    near.sort((a, b) => a.d - b.d);
  }
  return near.filter((n) => n.yes).length > near.length / 2;
}
export const score = (train: Visit[], test: Visit[]) => test.filter((v) => guess(train, v) === v.bought).length / test.length;

const picks = (() => { const next = rng(21); return KNOWN.map(() => next() < 0.25); })();
export const held = (split: Split, v: Visit, i: number) => (split === "random" ? picks[i] : split === "time" ? v.week > WEEKS - LAST : v.customer % 3 === 0);

const memo = new Map<string, number>();
const once = (key: string, f: () => number) => { if (!memo.has(key)) memo.set(key, f()); return memo.get(key)!; };
/** What the held-back part says. */
export const promise = (split: Split) => once(split, () => score(KNOWN.filter((v, i) => !held(split, v, i)), KNOWN.filter((v, i) => held(split, v, i))));
/** What happens after the launch, with a model trained on everything known. */
export const real = (next: Next) => once(`real/${next}`, () => score(KNOWN, FUTURE[next]));

export interface State { next: Next; split: Split | null; guess: string | null; launched: string[]; tried: Split[] }
export type Action = { type: "guess"; value: string } | { type: "next"; value: Next } | { type: "split"; value: Split } | { type: "launch" } | { type: "reset" };
export const init = (): State => ({ next: "later", split: null, guess: null, launched: [], tried: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.launched.length ? s : { ...s, guess: a.value };
    case "next": return { ...s, next: a.value };
    case "split": return { ...s, split: a.value, tried: s.tried.includes(a.value) ? s.tried : [...s.tried, a.value] };
    case "launch": return !s.split || s.launched.includes(s.next) ? s : { ...s, launched: [...s.launched, s.next] };
    case "reset": return init();
  }
}
export const pct = (v: number) => `${Math.round(v * 100)}%`;
