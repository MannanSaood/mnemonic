// Framing a design playground: one tile, "Sales today", on a payments dashboard.
//
// After this, the reader can answer: "Which requirement would make me choose a different design?"
// Core insight: the requirements pick the design. Turn one of them and another design becomes the
// simplest that works, while the design you already drew stops working or is more than you need.
//
// The numbers are this model's assumptions, not benchmarks. A design is judged on three things:
// does the data fit, is the answer fresh enough, and does the load stay under the machines'
// capacity. Of the designs that pass, the one with the fewest parts to run wins. Pure.

export const WRITES = 200; // payments recorded per second
export const SUM_UNITS = 20; // adding up a seller's day costs this many single-row reads
export const TOTAL_WRITE_UNITS = 3; // insert the payment, then find and update the seller's total
export const SELLERS = 2_000; // sellers with the dashboard open; the cache has one entry for each
export const MACHINE_UNITS = 5_000; // units of work/s one database machine carries
export const MACHINE_GB = 2_000; // data one database machine holds
export const SHARDS = 4;

export const READS = [0.1, 1, 5, 20] as const; // tile reads per payment
export const AGES = [0, 5, 60] as const; // seconds the number may be behind
export const SIZES = [50, 500, 8_000] as const; // GB
export interface Req { reads: number; age: number; size: number }

export type ReadPath = "sum" | "cache" | "total";
export type Place = "one" | "shards";
export interface Design { place: Place; path: ReadPath }
export const PATHS: ReadPath[] = ["sum", "cache", "total"];
export const PLACES: Place[] = ["one", "shards"];
/** Fewest parts to run first. The order is a judgement: a cache expires by itself, a total must be backfilled. */
export const DESIGNS: Design[] = PLACES.flatMap((place) => PATHS.map((path) => ({ place, path })));
export const same = (a: Design, b: Design) => a.place === b.place && a.path === b.path;
export const nameOf = (d: Design) =>
  `${d.place === "one" ? "one database" : `${SHARDS} shards`} ${{ sum: "that adds up on every read", cache: "with a cache", total: "with a running total" }[d.path]}`;

/** Units of database work per second. */
export function loadOf(d: Design, r: Req): number {
  const reads = WRITES * r.reads;
  if (d.path === "sum") return WRITES + reads * SUM_UNITS;
  if (d.path === "total") return WRITES * TOTAL_WRITE_UNITS + reads;
  // Each seller's entry is refilled at most once per allowed age, and never more often than it is read.
  const fills = r.age === 0 ? reads : Math.min(reads, SELLERS / r.age);
  return WRITES + fills * SUM_UNITS;
}

export interface Verdict { ok: boolean; use: number; fits: boolean; fresh: boolean; carries: boolean }
export function judge(d: Design, r: Req): Verdict {
  const n = d.place === "one" ? 1 : SHARDS;
  const use = loadOf(d, r) / (n * MACHINE_UNITS);
  const fits = r.size <= n * MACHINE_GB, fresh = d.path !== "cache" || r.age > 0, carries = use <= 1;
  return { ok: fits && fresh && carries, use, fits, fresh, carries };
}

/** The simplest design that meets every requirement. */
export const winner = (r: Req): Design => DESIGNS.find((d) => judge(d, r).ok)!;

export interface State {
  req: Req;
  /** the design the reader has drawn */
  built: Design;
  /** every requirement set seen, oldest first */
  seen: Req[];
  prediction: string | null;
  /** the reader asked for an exact number while reads were heavy */
  revealed: boolean;
}
export type Action =
  | { type: "set"; dial: keyof Req; value: number }
  | { type: "build"; design: Design }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const START: Req = { reads: 20, age: 60, size: 50 };
export const init = (): State => ({
  req: START, built: { place: "one", path: "cache" }, seen: [START], prediction: null, revealed: false,
});

const key = (r: Req) => `${r.reads}|${r.age}|${r.size}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "build": return { ...s, built: a.design };
    case "set": {
      const req = { ...s.req, [a.dial]: a.value };
      if (key(req) === key(s.req)) return s;
      return { ...s, req, seen: [...s.seen, req], revealed: s.revealed || (req.age === 0 && winner(req).path === "total") };
    }
  }
}

/** What the run showed: how often the winner changed, and how the drawn design held up. */
export function summary(s: State) {
  let flips = 0;
  for (let i = 1; i < s.seen.length; i++) if (!same(winner(s.seen[i]), winner(s.seen[i - 1]))) flips++;
  const sets = [...new Map(s.seen.map((r) => [key(r), r])).values()];
  return {
    changes: s.seen.length - 1,
    flips,
    sets: sets.length,
    held: sets.filter((r) => judge(s.built, r).ok).length,
    best: sets.filter((r) => same(winner(r), s.built)).length,
    found: DESIGNS.filter((d) => sets.some((r) => same(winner(r), d))).length,
  };
}
