// Purpose: after this, the reader can answer: "Which of these six features should be services of
// their own, and which must stay together?" by naming the force that decides each case.
// Core insight: reasons to split (scaling, change rate, failure) and reasons to keep together (one
// transaction, chatty calls, features that change together) pull against each other. One service
// fails on the first set, one service per noun fails on the second, and the good cut follows the
// forces, not the nouns.
//
// Six features of an online shop. The reader puts each one in a service. Placing an order is one
// request that needs four of them. The model computes six measures from the grouping. The numbers
// are an illustration with realistic directions, not a benchmark.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Feature = "orders" | "stock" | "pricing" | "payments" | "search" | "images";
export const FEATURES: Feature[] = ["orders", "stock", "pricing", "payments", "search", "images"];

/** cores: needed at peak. gb: memory per running copy. releases: a week. */
export const INFO: Record<Feature, { name: string; note: string; cores: number; gb: number; releases: number }> = {
  orders: { name: "Orders", note: "saves the order", cores: 2, gb: 0.3, releases: 3 },
  stock: { name: "Stock", note: "same transaction as Orders", cores: 1, gb: 0.2, releases: 1 },
  pricing: { name: "Pricing", note: "asked once per order line", cores: 1, gb: 0.2, releases: 4 },
  payments: { name: "Payments", note: "asked once per order", cores: 1, gb: 0.2, releases: 1 },
  search: { name: "Search", note: "24 cores at peak, 10 releases a week", cores: 24, gb: 4, releases: 10 },
  images: { name: "Images", note: "resizes photos, crashes on bad files", cores: 8, gb: 1.5, releases: 1 },
};
/** What placing an order needs, and how often Orders calls it. An order has 6 lines. */
export const LINES = 6;
export const ORDER_PATH: Feature[] = ["orders", "stock", "pricing", "payments"];
const CALLS: Partial<Record<Feature, number>> = { stock: LINES, pricing: LINES, payments: 1 };
/** Time spent working, wherever the code runs: 20 ms orders, 2 ms a line for stock and for pricing, 60 ms payments. */
const WORK_MS = 20 + 2 * LINES * 2 + 60;
export const HOP_MS = 8;
/** 99.9% available is about 43 minutes down in a 30-day month. */
const DOWN_PER_SERVICE = 43;
const IMAGE_CRASHES = { times: 6, minutes: 10 };
/** Features edited by one ordinary request: gift wrap on an order line. */
export const GIFT_WRAP: Feature[] = ["orders", "stock", "pricing"];

export const SLOTS = [1, 2, 3, 4, 5, 6] as const;
export type Slot = (typeof SLOTS)[number];
export type Grouping = Record<Feature, Slot>;
export const ONE: Grouping = { orders: 1, stock: 1, pricing: 1, payments: 1, search: 1, images: 1 };
export const NOUNS: Grouping = { orders: 1, stock: 2, pricing: 3, payments: 4, search: 5, images: 6 };

export const services = (g: Grouping): Feature[][] =>
  SLOTS.map((s) => FEATURES.filter((f) => g[f] === s)).filter((x) => x.length > 0);

export type MeasureId = "latency" | "half" | "together" | "down" | "memory" | "others";
export interface Measure { id: MeasureId; name: string; value: number; text: string; target: string; ok: boolean; force: "split" | "keep" }

export function measures(g: Grouping): Measure[] {
  const svcs = services(g);
  const calls = FEATURES.reduce((n, f) => n + (g[f] === g.orders ? 0 : CALLS[f] ?? 0), 0);
  const latency = WORK_MS + calls * HOP_MS;
  const half = g.stock === g.orders ? 0 : 1;
  const together = new Set(GIFT_WRAP.map((f) => g[f])).size;
  const path = new Set(ORDER_PATH.map((f) => g[f]));
  const down = path.size * DOWN_PER_SERVICE + (path.has(g.images) ? IMAGE_CRASHES.times * IMAGE_CRASHES.minutes : 0);
  // One copy has 2 cores and carries every feature of its service; at least 2 copies run.
  const memory = svcs.reduce((n, fs) => {
    const copies = Math.max(2, Math.ceil(fs.reduce((c, f) => c + INFO[f].cores, 0) / 2));
    return n + copies * fs.reduce((m, f) => m + INFO[f].gb, 0);
  }, 0);
  const others = FEATURES.filter((f) => !ORDER_PATH.includes(f) && path.has(g[f])).reduce((n, f) => n + INFO[f].releases, 0);
  return [
    { id: "latency", name: "Time to place an order", value: latency, text: `${latency} ms`, target: "150 ms or less", ok: latency <= 150, force: "keep" },
    { id: "half", name: "Order saved without its stock", value: half, text: half ? "can happen" : "cannot happen", target: "cannot happen", ok: !half, force: "keep" },
    { id: "together", name: "Services released for gift wrap", value: together, text: String(together), target: "1", ok: together === 1, force: "keep" },
    { id: "down", name: "Checkout down, a month", value: down, text: `${down} min`, target: "90 min or less", ok: down <= 90, force: "split" },
    { id: "memory", name: "Memory at peak", value: memory, text: `${Math.round(memory)} GB`, target: "60 GB or less", ok: memory <= 60, force: "split" },
    { id: "others", name: "Checkout released for others", value: others, text: `${others} a week`, target: "0", ok: others === 0, force: "split" },
  ];
}
export const passed = (g: Grouping) => measures(g).filter((m) => m.ok).length;
export const measure = (g: Grouping, id: MeasureId) => measures(g).find((m) => m.id === id)!;

/* ---------------- state ---------------- */

export interface State {
  grouping: Grouping;
  selected: Feature;
  sawNouns: boolean;
  best: number;
  /** solved with Payments inside the order service, and with it apart */
  solvedWith: boolean;
  solvedWithout: boolean;
  moves: number;
  predict: string | null;
}
export type Action =
  | { type: "select"; feature: Feature }
  | { type: "move"; to: Slot }
  | { type: "preset"; which: "one" | "nouns" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  grouping: { ...ONE }, selected: "search", sawNouns: false, best: passed(ONE),
  solvedWith: false, solvedWithout: false, moves: 0, predict: null,
});
export const PREDICT_ANSWER = "double";

function regroup(s: State, grouping: Grouping): State {
  const n = passed(grouping), done = n === 6;
  return {
    ...s, grouping, moves: s.moves + 1, best: Math.max(s.best, n),
    sawNouns: s.sawNouns || services(grouping).length === 6,
    solvedWith: s.solvedWith || (done && grouping.payments === grouping.orders),
    solvedWithout: s.solvedWithout || (done && grouping.payments !== grouping.orders),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "select": return { ...s, selected: a.feature };
    case "predict": return s.sawNouns ? s : { ...s, predict: a.value };
    case "preset": return regroup(s, a.which === "one" ? { ...ONE } : { ...NOUNS });
    case "move": return s.grouping[s.selected] === a.to ? s : regroup(s, { ...s.grouping, [s.selected]: a.to });
  }
}

/** Slots worth offering: the ones in use, and the first empty one. */
export function openSlots(g: Grouping): { slot: Slot; empty: boolean }[] {
  const used = SLOTS.filter((s) => FEATURES.some((f) => g[f] === s));
  const free = SLOTS.find((s) => !used.includes(s));
  return [...used.map((slot) => ({ slot, empty: false })), ...(free ? [{ slot: free, empty: true }] : [])];
}

export const CHALLENGES = [
  { id: "nouns", text: "Split it into one service per noun and see which targets are missed." },
  { id: "all", text: "Meet all six targets." },
  { id: "either", text: "Meet all six twice, once with Payments beside Orders and once with Payments apart." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return id === "nouns" ? s.sawNouns : id === "all" ? s.best === 6 : s.solvedWith && s.solvedWithout;
}
