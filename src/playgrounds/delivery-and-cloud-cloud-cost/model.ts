// The monthly bill of a photo service, and six things to do about it.
//
// After this, the reader can answer: which decision is behind each line of the bill? Does the cost
// per customer rise or fall when we grow? And why does the order of "clean up" and "sign for a
// year" matter?
//
// A small model with the main lines. Start prices are examples. A contract covers the number of
// machines that run on the day it is signed, for a year. Pure state + step, tested in
// tests/delivery-and-cloud-cloud-cost.test.ts.

export interface Prices { machine: number; hot: number; cold: number; read: number; out: number; cdn: number; gateway: number; zone: number; discount: number }
/** Per machine hour, per GB, and a discount in percent. Examples, not offers. */
export const EXAMPLE: Prices = { machine: 0.1, hot: 0.023, cold: 0.0125, read: 0.01, out: 0.09, cdn: 0.05, gateway: 0.045, zone: 0.02, discount: 40 };
export type Fix = "idle" | "cold" | "small" | "cache" | "direct" | "near";
export const FIXES: Fix[] = ["idle", "small", "cache", "direct", "near", "cold"];
export interface State { customers: number; prices: Prices; done: Fix[]; signed: number | null; signedFirst: boolean }
export type Action =
  | { type: "fix"; id: Fix }
  | { type: "sign" }
  | { type: "customers"; value: number }
  | { type: "price"; key: keyof Prices; value: number }
  | { type: "reset" };

export const HOURS = 720, IDLE = 5, VIEWS = 60, STORED_GB = 40_000, OLD_SHARE = 0.8, HIT = 0.9;
export const init = (): State => ({ customers: 200_000, prices: EXAMPLE, done: [], signed: null, signedFirst: false });

export const needed = (s: State) => 3 + Math.ceil(s.customers / 50_000);
export const running = (s: State) => needed(s) + (s.done.includes("idle") ? 0 : IDLE);
/** Gigabytes of photos that customers download in a month. */
export const photosGb = (s: State) => (s.customers * VIEWS * (s.done.includes("small") ? 0.15 : 0.5)) / 1000;
export type LineId = "machines" | "storage" | "internet" | "gateway" | "zones";
export interface Line { id: LineId; cost: number; use: string }

export function bill(s: State): Line[] {
  const p = s.prices, has = (f: Fix) => s.done.includes(f), run = running(s), gb = photosGb(s);
  const kept = s.signed ?? 0, off = 1 - p.discount / 100;
  const fromStore = has("cache") ? gb * (1 - HIT) : gb;
  const old = STORED_GB * OLD_SHARE, chatter = s.customers * 0.04;
  const n = (x: number) => Math.round(x).toLocaleString("en-US");
  return [
    { id: "machines", cost: (kept * off + Math.max(0, run - kept)) * HOURS * p.machine, use: `${run} running${kept ? `, ${kept} paid by contract` : ""}` },
    { id: "storage", cost: has("cold") ? (STORED_GB - old) * p.hot + old * p.cold + old * 0.02 * p.read : STORED_GB * p.hot, use: `${n(STORED_GB)} GB${has("cold") ? `, ${n(old)} of them cold` : ""}` },
    { id: "internet", cost: gb * (has("cache") ? p.cdn : p.out), use: `${n(gb)} GB to customers` },
    { id: "gateway", cost: has("direct") ? 0 : fromStore * p.gateway, use: has("direct") ? "photos take the direct way" : `${n(fromStore)} GB from the storage` },
    { id: "zones", cost: chatter * (has("near") ? 0.2 : 1) * p.zone, use: `${n(chatter * (has("near") ? 0.2 : 1))} GB between zones` },
  ];
}
export const total = (s: State) => bill(s).reduce((n, l) => n + l.cost, 0);
export const per1000 = (s: State) => (s.customers ? (total(s) / s.customers) * 1000 : 0);
/** What signing before the clean-up costs in a year, compared with signing for what is needed. */
export const regret = (s: State) => (s.signed === null ? 0 : Math.max(0, total(s) - total({ ...s, signed: Math.min(s.signed, running(s)) })) * 12);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "fix": return { ...s, done: s.done.includes(a.id) ? s.done.filter((f) => f !== a.id) : [...s.done, a.id] };
    case "sign": return s.signed === null ? { ...s, signed: running(s), signedFirst: !s.done.includes("idle") } : s; // no way back for a year
    case "customers": return { ...s, customers: Number.isFinite(a.value) ? Math.min(5_000_000, Math.max(1000, Math.round(a.value))) : s.customers };
    case "price": return { ...s, prices: { ...s.prices, [a.key]: Number.isFinite(a.value) ? Math.min(a.key === "discount" ? 90 : 1000, Math.max(0, a.value)) : 0 } };
  }
}
