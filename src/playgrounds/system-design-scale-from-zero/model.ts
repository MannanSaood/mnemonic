// Scale from zero playground: a ticket site whose traffic keeps growing.
//
// After this, the reader can answer: "Which box do I add next, and why did the last one do nothing?"
// Core insight: a chain of tiers serves only what its most loaded tier allows. Growing any other
// tier changes nothing, and growing the right one hands the limit to the next tier.
//
// The numbers are this model's assumptions, not benchmarks. Out of every 10 requests, 9 are event
// pages (5 database reads each) and 1 is a purchase (one write that costs the database as much
// as 5 reads). Every replica also applies every write of its shard. Pure and deterministic.

export const WEB_RPS = 600; // requests/s one web server handles
export const DB_UNITS = 5_000; // read-sized units of work/s one database machine handles
export const READ_UNITS = 4.5; // per average request: 0.9 pages x 5 reads
export const WRITE_UNITS = 0.5; // per average request: 0.1 purchases x 5 units
export const HIT = 0.9; // share of reads a warm cache answers
export const CACHE_OPS = 50_000; // lookups/s one cache node handles

export interface Arch { web: number; replicas: number; cache: number; shards: number }
export type Tier = "web" | "cache" | "primary" | "replica";
export type Grow = "web" | "cache" | "replica" | "shard";

export const TIER_NAME: Record<Tier, string> = {
  web: "web servers", cache: "cache", primary: "database primary", replica: "read replicas",
};

/** The most requests per second each tier that exists can carry. */
export function capacities(a: Arch): Partial<Record<Tier, number>> {
  const reads = a.cache ? READ_UNITS * (1 - HIT) : READ_UNITS;
  // Reads are spread over the primary and its replicas; writes run on every copy.
  const perMachine = WRITE_UNITS + reads / (1 + a.replicas);
  const db = (DB_UNITS * a.shards) / perMachine;
  return {
    web: a.web * WEB_RPS,
    ...(a.cache ? { cache: (a.cache * CACHE_OPS) / READ_UNITS } : {}),
    primary: db,
    ...(a.replicas ? { replica: db } : {}),
  };
}

/** The tier that runs out first. Primary and replicas are equally loaded, so report the primary. */
export function bottleneck(a: Arch): { tier: Tier; capacity: number } {
  const c = capacities(a);
  let best: Tier = "web";
  for (const t of ["cache", "primary"] as const) if ((c[t] ?? Infinity) < c[best]!) best = t;
  return { tier: best, capacity: Math.floor(c[best]! + 1e-6) };
}

/** Machines in use. The load balancer is there from the second web server on. */
export const boxes = (a: Arch) => a.web + (a.web > 1 ? 1 : 0) + a.cache + a.shards * (1 + a.replicas);

export const LIMITS: Record<Grow, number> = { web: 64, cache: 4, replica: 4, shard: 8 };

export function grow(a: Arch, g: Grow): Arch {
  switch (g) {
    case "web": return { ...a, web: Math.min(LIMITS.web, a.web * 2) };
    case "cache": return { ...a, cache: Math.min(LIMITS.cache, a.cache + 1) };
    case "replica": return { ...a, replicas: Math.min(LIMITS.replica, a.replicas + 1) };
    case "shard": return { ...a, shards: Math.min(LIMITS.shard, a.shards * 2) };
  }
}

export const STAGES = [
  { name: "Weekly sales", load: 2_000 },
  { name: "Tour on sale", load: 8_000 },
  { name: "National sale day", load: 30_000 },
] as const;

export interface Move {
  id: number;
  what: Grow;
  added: number;
  before: { tier: Tier; capacity: number };
  after: { tier: Tier; capacity: number };
  /** The box went to a tier that was not the limit, so nothing more is served. */
  wasted: boolean;
}

export interface State {
  arch: Arch;
  stage: number;
  moves: Move[];
  past: Arch[];
  prediction: string | null;
}

export type Action =
  | { type: "grow"; what: Grow }
  | { type: "undo" }
  | { type: "next" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  arch: { web: 2, replicas: 0, cache: 0, shards: 1 }, stage: 0, moves: [], past: [], prediction: null,
});

export const load = (s: State) => STAGES[s.stage].load;
export const met = (s: State) => bottleneck(s.arch).capacity >= load(s);
export const canGrow = (a: Arch, g: Grow) => boxes(grow(a, g)) !== boxes(a);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.moves.length || s.prediction ? s : { ...s, prediction: a.value };
    case "next": return met(s) && s.stage < STAGES.length - 1 ? { ...s, stage: s.stage + 1 } : s;
    case "undo":
      return s.past.length ? { ...s, arch: s.past[0], past: s.past.slice(1), moves: s.moves.slice(1) } : s;
    case "grow": {
      if (!canGrow(s.arch, a.what)) return s;
      const arch = grow(s.arch, a.what);
      const before = bottleneck(s.arch), after = bottleneck(arch);
      const move: Move = {
        id: s.moves.length + 1, what: a.what, added: boxes(arch) - boxes(s.arch), before, after,
        wasted: after.capacity <= before.capacity,
      };
      return { ...s, arch, moves: [move, ...s.moves], past: [s.arch, ...s.past] };
    }
  }
}

/** What the run cost: how many boxes were added, how many of them changed nothing. */
export function summary(s: State) {
  const added = s.moves.reduce((n, m) => n + m.added, 0);
  const wasted = s.moves.filter((m) => m.wasted).reduce((n, m) => n + m.added, 0);
  const path: Tier[] = [];
  for (const m of [...s.moves].reverse()) for (const t of [m.before.tier, m.after.tier]) if (path[path.length - 1] !== t) path.push(t);
  return { added, wasted, path };
}
