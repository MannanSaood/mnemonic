// CPU quota and throttling: a container on a 16-CPU node serves 100 requests a second, 5 ms of CPU
// each, and rebuilds a price table once a second, 240 ms of CPU split over its worker threads.
// That is 0.74 CPU on average. The reader sets the CPU limit, the number of threads, the period
// and the burst allowance, and the run is simulated in 1 ms ticks.
//
// After this, the reader can answer: why does a container using 37% of its CPU limit, on an idle
// node, have requests that take 16 times longer than normal? (The quota is a budget per period.
// Many threads spend it in the first part of the period, and then every thread stops until the
// next one. Threads <= limit cannot spend it early.)
//
// Simplified from the kernel's CFS bandwidth control: the quota is one pool charged every
// millisecond, where the kernel hands it to CPUs in slices of 5 ms by default. The refresh always
// starts at the beginning of a period, and the run starts after a quiet stretch, so any burst
// allowance is full. Runnable tasks take turns of 1 ms. Pure functions, tested.

export const NODE_CPUS = 16;
export const REQ_EVERY = 10;      // ms
export const REQ_CPU = 5;         // ms
export const REFRESH_EVERY = 1000;
export const REFRESH_CPU = 240;   // ms, all threads together
export const RUN_MS = 5000;
export const WINDOW = 300;        // ms on screen: the refresh and what follows
export const LIMITS = [1, 2, 4, 0] as const;       // CPUs; 0 = no limit
export const THREADS = [1, 2, 4, 8, 16] as const;
export const PERIODS = [100, 10] as const;

export interface Config { limit: (typeof LIMITS)[number]; threads: (typeof THREADS)[number]; period: (typeof PERIODS)[number]; burst: boolean }
export interface Req { at: number; done: number; ms: number; stalled: boolean }
export interface Result {
  config: Config;
  running: number[];     // threads running in each ms
  budget: number[];      // quota left at the start of each ms (Infinity with no limit)
  stalled: boolean[];    // work is ready, quota is gone
  requests: Req[];
  used: number;          // average CPUs
  p50: number; p99: number; worst: number;
  periods: number; throttled: number; stallMs: number; // nr_periods, nr_throttled, wall time stalled
  refreshMs: number;     // first refresh, start to finish
}

/** CPU time allowed per period, in ms. */
export const quotaOf = (c: Config) => (c.limit === 0 ? Infinity : c.limit * c.period);

export function percentile(xs: number[], p: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(p * s.length) - 1)];
}

export function simulate(config: Config): Result {
  const { limit, threads, period, burst } = config;
  const quota = quotaOf(config);
  const cap = burst ? quota * 2 : quota; // cpu.max.burst set to its maximum, one full quota
  let runtime = cap, cpu = 0, refreshMs = 0, nr = 0, thr = 0, hit = false;
  type Task = { left: number; req?: { at: number; stalled: boolean }; refresh?: boolean };
  let tasks: Task[] = [];
  const running: number[] = [], budget: number[] = [], stalled: boolean[] = [];
  const requests: Req[] = [];
  const width = Math.min(threads, NODE_CPUS);

  for (let t = 0; t < RUN_MS; t++) {
    if (limit && t % period === 0) {
      if (t > 0) { runtime = Math.min(runtime + quota, cap); nr++; if (hit) thr++; }
      hit = false;
    }
    if (t % REFRESH_EVERY === 0) for (let k = 0; k < threads; k++) tasks.push({ left: REFRESH_CPU / threads, refresh: true });
    if (t % REQ_EVERY === 0) tasks.push({ left: REQ_CPU, req: { at: t, stalled: false } });

    budget.push(runtime);
    const n = Math.min(width, tasks.length, runtime);
    const stop = tasks.length > 0 && runtime <= 0;
    if (stop) { hit = true; for (const x of tasks) if (x.req) x.req.stalled = true; }
    running.push(n); stalled.push(stop);
    runtime -= n; cpu += n;
    const turn = tasks.slice(0, n), rest = tasks.slice(n); // took a turn: go to the back
    for (const x of turn) x.left--;
    for (const x of turn) if (x.left <= 0 && x.req) requests.push({ at: x.req.at, done: t + 1, ms: t + 1 - x.req.at, stalled: x.req.stalled });
    const had = turn.some((x) => x.refresh);
    tasks = [...rest, ...turn.filter((x) => x.left > 0)];
    if (had && !refreshMs && !tasks.some((x) => x.refresh)) refreshMs = t + 1;
  }
  const ms = requests.map((r) => r.ms);
  return {
    config, running, budget, stalled, requests: requests.sort((a, b) => a.at - b.at), used: cpu / RUN_MS,
    p50: percentile(ms, 0.5), p99: percentile(ms, 0.99), worst: Math.max(...ms),
    periods: nr, throttled: thr, stallMs: stalled.filter(Boolean).length, refreshMs,
  };
}

/* ---- the reader's session ---- */

export type Guess = "5" | "13" | "80" | "1000";
export interface State { guess: Guess | null; ran: boolean; run: Result; seen: Result[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "run" } | { type: "limit"; value: Config["limit"] } | { type: "threads"; value: Config["threads"] }
  | { type: "period"; value: Config["period"] } | { type: "burst"; value: boolean } | { type: "reset" };

export const START: Config = { limit: 2, threads: 8, period: 100, burst: false };
export const init = (): State => ({ guess: null, ran: false, run: simulate(START), seen: [] });
const same = (a: Config, b: Config) => a.limit === b.limit && a.threads === b.threads && a.period === b.period && a.burst === b.burst;

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "guess") return s.ran ? s : { ...s, guess: a.value };
  const config = a.type === "run" ? s.run.config : ({ ...s.run.config, [a.type]: a.value } as Config);
  const run = s.seen.find((r) => same(r.config, config)) ?? (same(s.run.config, config) ? s.run : simulate(config));
  return { ...s, ran: true, run, seen: [run, ...s.seen.filter((r) => r !== run)] };
}

const isBase = (c: Config) => c.limit === START.limit && c.period === START.period;
export const CHALLENGES: { id: string; text: string; met: (r: Result) => boolean }[] = [
  { id: "threads", text: "Keep the 2 CPU limit and the 100 ms period, and stop the throttling with threads alone.", met: (r) => isBase(r.config) && !r.config.burst && r.throttled === 0 },
  { id: "burst", text: "Keep 8 threads and the same limit and period, and stop it another way.", met: (r) => isBase(r.config) && r.config.threads === 8 && r.throttled === 0 },
  { id: "period", text: "Throttle in more periods than at the start, and still get a lower p99.", met: (r) => r.config.limit === START.limit && r.config.period === 10 && r.throttled > 5 && r.p99 < 40 },
];
