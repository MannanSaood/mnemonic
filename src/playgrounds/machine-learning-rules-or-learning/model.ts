// After this, the reader can answer: when is one IF enough, and when does a model that learns from
// examples earn its place? (With few known answers the model guesses and the rule wins. With many,
// it weighs all the signs at once and beats the rule. With none, there is nothing to learn from.)
//
// Invented orders from a fixed seed. The model is a real one: for each of the 64 combinations of signs
// it counts how many known orders were false, and blocks when that is the cheaper side.

export const SIGNS = [
  { id: "new", label: "new account", bad: 0.75, good: 0.2 },
  { id: "addr", label: "other address", bad: 0.8, good: 0.12 },
  { id: "fast", label: "3 orders in an hour", bad: 0.4, good: 0.03 },
  { id: "big", label: "over €300", bad: 0.5, good: 0.15 },
  { id: "mail", label: "throw-away email", bad: 0.3, good: 0.03 },
  { id: "night", label: "at night", bad: 0.4, good: 0.2 },
] as const;
export const BAD_RATE = 0.02;
/** What a mistake costs, in euros. */
export const MISS = 100, BLOCK = 10;
export const LATER = 10_000;
export const SIZES = [0, 50, 500, 50_000] as const;
export type Size = (typeof SIZES)[number];
export type Mode = "all" | "any";

export interface Order { bad: boolean; signs: number }

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Signs are stored as bits: bit i is on when sign i is present. */
export function orders(n: number, seed: number): Order[] {
  const next = rng(seed);
  return Array.from({ length: n }, () => {
    const bad = next() < BAD_RATE;
    let signs = 0;
    SIGNS.forEach((s, i) => { if (next() < (bad ? s.bad : s.good)) signs |= 1 << i; });
    return { bad, signs };
  });
}
const later = orders(LATER, 99);

export interface Cost { missed: number; blocked: number; caught: number; euros: number }
export function cost(block: (signs: number) => boolean): Cost {
  let missed = 0, blocked = 0, caught = 0;
  for (const o of later) {
    const b = block(o.signs);
    if (o.bad && b) caught++;
    else if (o.bad) missed++;
    else if (b) blocked++;
  }
  return { missed, blocked, caught, euros: missed * MISS + blocked * BLOCK };
}
export const DO_NOTHING = cost(() => false);

export function rule(picked: number, mode: Mode): (signs: number) => boolean {
  if (!picked) return () => false;
  return mode === "all" ? (s) => (s & picked) === picked : (s) => (s & picked) !== 0;
}

/** Learn a table: of the known orders with exactly these signs, how many were false? */
export function learn(examples: Order[]): ((signs: number) => boolean) | null {
  if (!examples.length) return null;
  const seen = new Array<number>(64).fill(0), bad = new Array<number>(64).fill(0);
  for (const o of examples) { seen[o.signs]++; if (o.bad) bad[o.signs]++; }
  // Block when the expected loss of letting the order pass is higher than that of blocking it.
  return (signs) => bad[signs] * MISS > (seen[signs] - bad[signs]) * BLOCK;
}
const known = new Map<Size, Cost | null>();
/** Cost of the model on later orders, after learning from n known answers. */
export function learnedCost(n: Size): Cost | null {
  if (!known.has(n)) {
    const f = learn(orders(n, 11));
    known.set(n, f && cost(f));
  }
  return known.get(n)!;
}
export const badIn = (n: Size) => orders(n, 11).filter((o) => o.bad).length;

export interface State { guess: string | null; picked: number; mode: Mode; size: Size | null; seen: Size[] }
export type Action =
  | { type: "guess"; value: string } | { type: "sign"; i: number } | { type: "mode"; value: Mode }
  | { type: "learn"; n: Size } | { type: "reset" };
export const init = (): State => ({ guess: null, picked: 0, mode: "all", size: null, seen: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.seen.includes(50) ? s : { ...s, guess: a.value };
    case "sign": return { ...s, picked: s.picked ^ (1 << a.i) };
    case "mode": return { ...s, mode: a.value };
    case "learn": return { ...s, size: a.n, seen: s.seen.includes(a.n) ? s.seen : [...s.seen, a.n] };
    case "reset": return init();
  }
}
export const euro = (n: number) => `€${Math.round(n).toLocaleString("en-US")}`;
