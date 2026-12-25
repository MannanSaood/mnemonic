// Purpose: after this, the reader can answer: "Requests time out while waiting for a connection.
// Should I make the pool bigger?"
// Core insight: connections in use = requests per second x how long each request holds one. The
// hold includes every round trip and every wait for something else. Shortening it frees more than a
// bigger pool, and once the database runs out of CPU a bigger pool gives nothing at all.
//
// A steady flow of requests for 20 seconds, without random bursts. Real traffic is less even, so
// real pools need some room above these numbers. Pure functions, tested without a browser.

export const ORDERS = 50; // orders on the page
export const TRIP = 1; // ms on the network for each query
export const LOOKUP = 0.5; // ms of CPU for a small query
export const BATCH = 2; // ms of CPU for all lines of 50 orders in one query
export const RATES = 200; // ms until the exchange rate service answers
export const CORES = 4;
export const SECONDS = 20;
export const PATIENCE = 2; // seconds a request waits for a connection

export type Loading = "each" | "together";
export type Outside = "none" | "inside" | "after";
export interface Config { loading: Loading; outside: Outside; pool: number; rate: number }
export const POOLS = [5, 10, 20, 40];
export const RATES_PER_S = [50, 100, 200, 400];

export const queries = (c: Config) => (c.loading === "each" ? 1 + ORDERS : 2);
/** CPU time in the database for one request, in ms. */
export const cpu = (c: Config) => (c.loading === "each" ? queries(c) * LOOKUP : LOOKUP + BATCH);
/** What a request does while it holds a connection, in ms. */
export function hold(c: Config) {
  const network = queries(c) * TRIP, work = cpu(c), waiting = c.outside === "inside" ? RATES : 0;
  return { network, work, waiting, total: network + work + waiting };
}
export interface Result {
  needed: number; // connections this traffic would keep busy
  byPool: number; byCpu: number; // requests per second that each could serve
  capacity: number;
  limit: "pool" | "cpu" | null;
  served: number; failed: number;
  waits: number[]; // seconds a new request waits, at the end of each second
}
export function simulate(c: Config): Result {
  const h = hold(c).total, byPool = c.pool / (h / 1000), byCpu = CORES / (cpu(c) / 1000);
  const capacity = Math.min(byPool, byCpu), waits: number[] = [];
  let queue = 0, served = 0, failed = 0;
  for (let t = 0; t < SECONDS; t++) {
    const done = Math.min(queue + c.rate, capacity);
    queue += c.rate - done;
    served += done;
    const room = capacity * PATIENCE; // whoever stands further back gives up
    if (queue > room) { failed += queue - room; queue = room; }
    waits.push(queue / capacity);
  }
  return { needed: (c.rate * h) / 1000, byPool, byCpu, capacity, limit: c.rate <= capacity ? null : byCpu < byPool ? "cpu" : "pool", served: Math.round(served), failed: Math.round(failed), waits };
}

/* ---------------- state ---------------- */

export interface State { cfg: Config; runs: number; failedCpu: boolean; failedInside: boolean; fast: boolean; predict: string | null; revealed: boolean }
export type Action = { type: "set"; patch: Partial<Config> } | { type: "predict"; value: string } | { type: "reset" };
export const START: Config = { loading: "each", outside: "none", pool: 5, rate: 100 };
export const PREDICT_ANSWER = "fail";
export const init = (): State => ({ cfg: START, runs: 0, failedCpu: false, failedInside: false, fast: false, predict: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "set": {
      const cfg = { ...s.cfg, ...a.patch }, r = simulate(cfg);
      return {
        ...s, cfg, runs: s.runs + 1,
        revealed: s.revealed || (cfg.loading === "each" && cfg.rate === 200 && cfg.pool >= 20),
        failedCpu: s.failedCpu || (r.limit === "cpu" && cfg.pool === 40),
        failedInside: s.failedInside || (cfg.loading === "together" && cfg.outside === "inside" && r.failed > 0),
        fast: s.fast || (cfg.rate === 400 && cfg.pool === 5 && cfg.outside !== "none" && r.failed === 0),
      };
    }
  }
}
export const CHALLENGES = [
  { id: "cpu", text: "Let requests fail with the biggest pool." },
  { id: "inside", text: "Load everything in two queries, and still run out of connections." },
  { id: "fast", text: "Serve 400 requests a second with 5 connections, exchange rates included." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => (id === "cpu" ? s.failedCpu : id === "inside" ? s.failedInside : s.fast);
