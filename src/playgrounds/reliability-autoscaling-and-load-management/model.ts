// After this, the reader can answer: why can adding web pods make a ticket sale fail harder, and
// how do you work out the most pods you should ever run?
// A web pod does 50 requests a second and keeps a pool of database connections open. The
// database does 600 requests a second with up to 240 connections. Beyond that its workers get in
// each other's way, so the more connections there are, the less it does. A buyer waits 3 seconds.
// Then the pod drops the request.

export const SECONDS = 180;
export const POD_RPS = 50;
export const TARGET_RPS = 35;
export const POOLS = [20, 10, 5] as const;
export const DB_RPS = 600;
export const DB_CONNECTIONS = 240;
export const PATIENCE = 3;
export const CHECK_EVERY = 15;
export const READY_AFTER = 30;
export const FLOOR = 6;
export const QUIET = 200;
export const SALE = 1100;
export const MAX_PODS = [6, 12, 24, 48] as const;

export interface Config { max: number; pool: number; early: boolean; cache: boolean }
export interface Second { t: number; asked: number; served: number; pods: number; podsCan: number; dbCan: number }
export interface Run { config: Config; seconds: Second[]; asked: number; served: number; missed: number; topPods: number; topConnections: number }

export const demand = (t: number) => (t < 30 ? QUIET : t < 45 ? QUIET + ((SALE - QUIET) * (t - 30)) / 15 : t < 135 ? SALE : t < 150 ? SALE - ((SALE - QUIET) * (t - 135)) / 15 : QUIET);
/** Requests a second that the database can carry. With the cache, half of the requests never reach it. */
export const dbCan = (pods: number, pool: number, cache: boolean) => DB_RPS * Math.min(1, DB_CONNECTIONS / (pods * pool)) * (cache ? 2 : 1);
/** The most pods that make sense: the lower of the two limits of the database. */
export const ceiling = (pool: number, cache: boolean) => Math.min(Math.floor((DB_RPS * (cache ? 2 : 1)) / POD_RPS), Math.floor(DB_CONNECTIONS / pool));

export function simulate(config: Config): Run {
  const seconds: Second[] = [];
  const line: { t: number; n: number }[] = [];
  const starting: { at: number; n: number }[] = [];
  let pods = config.early ? config.max : Math.min(FLOOR, config.max);
  for (let t = 0; t < SECONDS; t++) {
    while (starting.length && starting[0].at <= t) pods += starting.shift()!.n;
    const asked = demand(t), can = dbCan(pods, config.pool, config.cache);
    if (t % CHECK_EVERY === 0) {
      const floor = config.early ? config.max : FLOOR;
      const want = Math.min(config.max, Math.max(floor, Math.ceil(asked / TARGET_RPS)));
      const have = pods + starting.reduce((n, s) => n + s.n, 0);
      if (want > have) starting.push({ at: t + READY_AFTER, n: want - have });
    }
    line.push({ t, n: asked });
    while (line.length && t - line[0].t >= PATIENCE) line.shift(); // these buyers have left
    const podsCan = pods * POD_RPS;
    let work = Math.min(podsCan, can), served = 0;
    while (work > 0.001 && line.length) {
      const n = Math.min(line[0].n, work);
      served += n; work -= n; line[0].n -= n;
      if (line[0].n <= 0.001) line.shift();
    }
    seconds.push({ t, asked, served, pods, podsCan, dbCan: can });
  }
  const sum = (f: (s: Second) => number) => Math.round(seconds.reduce((n, s) => n + f(s), 0));
  const asked = sum((s) => s.asked), served = sum((s) => s.served);
  const topPods = Math.max(...seconds.map((s) => s.pods));
  return { config, seconds, asked, served, missed: asked - served, topPods, topConnections: topPods * config.pool };
}

export interface State { config: Config; started: boolean; prediction: string | null; seen: Config[] }
export type Action = { type: "predict"; value: string } | { type: "start" } | { type: "set"; patch: Partial<Config> } | { type: "reset" };
export const init = (): State => ({ config: { max: 12, pool: 20, early: false, cache: false }, started: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": { const config = { ...s.config, max: 48 }; return { ...s, started: true, config, seen: [config] }; }
    case "set": { const config = { ...s.config, ...a.patch }; return { ...s, config, seen: s.started ? [...s.seen, config] : s.seen }; }
    case "reset": return init();
  }
}
