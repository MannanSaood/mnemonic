// After this, the reader can answer: why does one changing line at the top empty a prompt cache,
// when does caching not pay, and what does routing to a small model cost in wrong answers?
// The arithmetic is real: the cached part ends at the first block that changes. The 100 questions
// for the router are made up with a fixed random seed.

export type BlockId = "time" | "customer" | "rules" | "handbook" | "question";
export const BLOCKS: Record<BlockId, { label: string; tokens: number; fixed: boolean }> = {
  time: { label: "Current time", tokens: 20, fixed: false },
  customer: { label: "Customer’s name and plan", tokens: 50, fixed: false },
  rules: { label: "Rules", tokens: 3000, fixed: true },
  handbook: { label: "Handbook", tokens: 6000, fixed: true },
  question: { label: "Question", tokens: 60, fixed: false },
};
export const TOTAL = Object.values(BLOCKS).reduce((n, b) => n + b.tokens, 0);
export const START: BlockId[] = ["time", "customer", "rules", "handbook", "question"];
/** Tokens before the first block that changes from call to call. */
export function reusable(order: BlockId[]): number {
  let n = 0;
  for (const id of order) { if (!BLOCKS[id].fixed) break; n += BLOCKS[id].tokens; }
  return n;
}
export const LIFETIME = 5, STORE = 1.25, READ = 0.1; // minutes, price factors
/** Share of calls that find the entry still there, when calls come at random moments and each one renews it. */
export const hitRate = (perHour: number) => 1 - Math.exp(-(perHour / 60) * LIFETIME);
export interface Bill { hit: number; cached: number; perCall: number; saved: number }
/** Average input price of a call, counted in tokens at the normal price. */
export function bill(order: BlockId[], perHour: number): Bill {
  const n = reusable(order), hit = n ? hitRate(perHour) : 0, perCall = TOTAL - n + n * (hit * READ + (1 - hit) * STORE);
  return { hit, cached: n * hit, perCall: n ? perCall : TOTAL, saved: n ? 1 - perCall / TOTAL : 0 };
}

export interface Q { hard: number; looks: number }
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
/** How hard a question is, and how hard it looks to the router. */
export const QUESTIONS: Q[] = (() => { const r = rng(7); return Array.from({ length: 100 }, () => { const hard = r(); return { hard, looks: Math.min(1, Math.max(0, hard + (r() - 0.5) * 0.4)) }; }); })();
export const SMALL_PRICE = 0.1;
/** The large model is right unless a question is very hard, the small one only up to medium. */
export const right = (q: Q, small: boolean) => q.hard < (small ? 0.62 : 0.94);
export interface Routed { small: number; wrong: number; price: number }
export function route(line: number): Routed {
  const small = QUESTIONS.filter((q) => q.looks < line / 100);
  const wrong = QUESTIONS.filter((q) => !right(q, q.looks < line / 100)).length;
  return { small: small.length, wrong, price: small.length * SMALL_PRICE + (100 - small.length) };
}

export interface State { order: BlockId[]; perHour: number; line: number; ran: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "move"; id: BlockId; by: -1 | 1 } | { type: "perHour"; value: number } | { type: "line"; value: number } | { type: "reset" };
export const init = (): State => ({ order: START, perHour: 200, line: 0, ran: false, prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true };
    case "move": {
      const i = s.order.indexOf(a.id), j = i + a.by;
      if (j < 0 || j >= s.order.length) return s;
      const order = [...s.order];
      [order[i], order[j]] = [order[j], order[i]];
      return { ...s, order };
    }
    case "perHour": return { ...s, perHour: Number.isFinite(a.value) ? Math.min(100000, Math.max(0, a.value)) : 0 };
    case "line": return { ...s, line: Math.min(100, Math.max(0, a.value)) };
    case "reset": return init();
  }
}
