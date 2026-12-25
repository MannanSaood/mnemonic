// One load, three ways to run it: machines, containers, functions.
//
// After this, the reader can answer: which way is the cheapest for my load, and at how much more
// load does that change? How many connections will the database see at the peak? And what do my own
// hours do to the answer?
//
// Rules of the small model: a copy of a server works on `perCopy` calls at a time, and at least two
// copies run (two zones). Machines are sized for the peak all day. Containers follow the load.
// Functions are paid by call and by busy time, one call for each copy. Start prices are examples.
// Pure state + step, tested in tests/delivery-and-cloud-choosing-compute.test.ts.

export type Way = "machine" | "container" | "fn";
export const WAYS: Way[] = ["machine", "container", "fn"];
export const HOURS = { night: 8, day: 14, peak: 2 };
export type Block = keyof typeof HOURS;
export const BLOCKS: Block[] = ["night", "day", "peak"];
export const DAYS = 30;

export interface Load { night: number; day: number; peak: number; ms: number }
export interface Prices { machine: number; container: number; million: number; busy: number; hour: number; care: number }
export interface State { load: Load; prices: Prices; perCopy: number; pool: number; limit: number }
export type Action =
  | { type: "load"; key: keyof Load; value: number }
  | { type: "price"; key: keyof Prices; value: number }
  | { type: "limit"; value: number }
  | { type: "preset"; id: string }
  | { type: "reset" };

export const PRESETS: { id: string; name: string; load: Load }[] = [
  { id: "shop", name: "Shop with an evening peak", load: { night: 20, day: 80, peak: 400, ms: 200 } },
  { id: "rare", name: "Now and then", load: { night: 0, day: 0.1, peak: 2, ms: 200 } },
  { id: "flat", name: "Always busy", load: { night: 400, day: 400, peak: 400, ms: 200 } },
];
/** Prices per hour of a copy, per million calls, per busy hour of a function. Examples, not offers. */
export const EXAMPLE: Prices = { machine: 0.05, container: 0.06, million: 0.2, busy: 0.06, hour: 60, care: 0 };
export const init = (): State => ({ load: PRESETS[0].load, prices: EXAMPLE, perCopy: 10, pool: 5, limit: 200 });

const clean = (n: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0);
/** Calls that are being worked on at the same moment. */
export const atOnce = (perSecond: number, ms: number) => (perSecond * ms) / 1000;
export const copies = (s: State, b: Block) => Math.max(2, Math.ceil(atOnce(s.load[b], s.load.ms) / s.perCopy));
export const callsPerMonth = (l: Load) => BLOCKS.reduce((n, b) => n + l[b] * HOURS[b] * 3600, 0) * DAYS;
export const highest = (l: Load) => Math.max(l.night, l.day, l.peak);

export function cost(s: State, w: Way): number {
  const { load, prices: p } = s;
  if (w === "machine") return Math.max(...BLOCKS.map((b) => copies(s, b))) * 24 * DAYS * p.machine + p.care * p.hour;
  if (w === "container") return BLOCKS.reduce((n, b) => n + copies(s, b) * HOURS[b], 0) * DAYS * p.container;
  const calls = callsPerMonth(load);
  return (calls / 1e6) * p.million + ((calls * load.ms) / 1000 / 3600) * p.busy;
}
export function connections(s: State, w: Way): number {
  if (w === "fn") return Math.ceil(atOnce(highest(s.load), s.load.ms));
  return Math.max(...BLOCKS.map((b) => copies(s, b))) * s.pool;
}
export const cheapest = (s: State): Way => WAYS.reduce((a, b) => (cost(s, b) < cost(s, a) ? b : a));

const scaled = (s: State, k: number): State => ({ ...s, load: { ...s.load, night: s.load.night * k, day: s.load.day * k, peak: s.load.peak * k } });
/** The multiple of today's load at which a function stops being cheaper than containers. */
export function crossover(s: State): number | null {
  if (callsPerMonth(s.load) === 0) return null;
  const fnWins = (k: number) => cost(scaled(s, k), "fn") < cost(scaled(s, k), "container");
  let lo = 1e-6, hi = 1e6;
  if (!fnWins(lo) || fnWins(hi)) return null;
  for (let i = 0; i < 80; i++) { const mid = Math.sqrt(lo * hi); if (fnWins(mid)) lo = mid; else hi = mid; }
  return hi;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "preset": return { ...s, load: PRESETS.find((p) => p.id === a.id)?.load ?? s.load };
    case "load": return { ...s, load: { ...s.load, [a.key]: clean(a.value, a.key === "ms" ? 60_000 : 100_000) } };
    case "price": return { ...s, prices: { ...s.prices, [a.key]: clean(a.value, 10_000) } };
    case "limit": return { ...s, limit: clean(a.value, 100_000) };
  }
}
