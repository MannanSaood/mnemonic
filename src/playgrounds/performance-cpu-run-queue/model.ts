// The CPU run queue: one host with 4 CPUs delivers 400 webhooks a second. Each delivery is a
// thread that needs 4 ms of CPU, so the deliveries always add up to 40% of the host. The reader
// changes how many threads wake at the same moment, which CPUs they may use, and whether a batch
// job shares the host. Time moves in 1 ms ticks.
//
// After this, the reader can answer: why can two hosts show the same CPU utilisation while one
// makes its threads wait? (Utilisation counts busy CPU time. A ready thread waiting for its turn
// is in a run queue, and only run-queue latency, or the queue's length, shows it.)
//
// Simplified from Linux: one queue per CPU, first come first served; a waking thread goes to the
// allowed CPU with the least ahead of it; an idle CPU takes a waiting thread from the longest
// queue; a delivery runs its 4 ms without interruption; the batch job runs at nice 19 and gives way
// at once when a delivery wakes. Pure functions, tested.

export const CPUS = 4;
export const WORK = 4;            // ms of CPU per delivery
export const RATE = 400;          // deliveries per second
export const RUN_MS = 800;
export const WINDOW = 80;         // ms shown on screen
export const SIZES = [2, 4, 8, 16, 32] as const;
export const HOG = -1;
export const IDLE = 0;

export type Size = (typeof SIZES)[number];
export type Batch = "off" | "nice";
export interface Config { size: Size; cpus: 4 | 2; batch: Batch }
export interface Delivery { id: number; wake: number; start: number; end: number; cpu: number; wait: number }
export interface Result {
  config: Config;
  lanes: number[][];              // [cpu][ms]: delivery id, HOG or IDLE
  queues: number[][][];           // [ms][cpu]: ids of deliveries waiting
  deliveries: Delivery[];
  util: number; perCpu: number[]; // share of CPU time that was busy, batch job included
  maxQueue: number;               // most deliveries ready but not running at one instant
  p50: number; p99: number; worst: number; // run-queue wait per delivery, ms
  p99Total: number;               // wake to finish
  hist: { label: string; count: number }[];
}

export const periodOf = (size: number) => (size * 1000) / RATE;

export function percentile(xs: number[], p: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(p * s.length) - 1)];
}

const BUCKETS: [string, number, number][] = [["0", 0, 0], ["1", 1, 1], ["2 to 3", 2, 3], ["4 to 7", 4, 7], ["8 to 15", 8, 15], ["16 to 31", 16, 31], ["32 to 63", 32, 63]];

export function simulate(config: Config): Result {
  const { size, cpus, batch } = config;
  const all: (Delivery & { left: number })[] = [];
  const queue: number[][] = Array.from({ length: CPUS }, () => []);
  const running: number[] = Array(CPUS).fill(batch === "off" ? IDLE : HOG);
  const lanes: number[][] = Array.from({ length: CPUS }, () => []);
  const queues: number[][][] = [];
  const get = (id: number) => all[id - 1];

  const run = (c: number, id: number, t: number) => {
    running[c] = id;
    if (id > 0 && get(id).start < 0) { get(id).start = t; get(id).cpu = c; }
  };
  /** The CPU is free: next in its own queue, else a thread from the longest allowed queue, else the batch job. */
  const pick = (c: number, t: number) => {
    let from = c;
    if (!queue[c].length && c < cpus) for (let o = 0; o < cpus; o++) if (queue[o].length > queue[from].length) from = o;
    const id = queue[from].shift();
    if (id !== undefined) return run(c, id, t);
    run(c, batch === "off" ? IDLE : HOG, t);
  };

  for (let t = 0; t < RUN_MS; t++) {
    if (t % periodOf(size) === 0) {
      for (let k = 0; k < size; k++) {
        const id = all.length + 1;
        all.push({ id, wake: t, start: -1, end: -1, cpu: -1, wait: 0, left: WORK });
        let best = 0, load = Infinity;
        for (let i = 0; i < cpus; i++) {
          const c = (id + i) % cpus; // ties go round, so no CPU is a favourite
          const ahead = queue[c].length + (running[c] > 0 ? 1 : 0);
          if (ahead < load) { load = ahead; best = c; }
        }
        if (running[best] > 0) queue[best].push(id);
        else run(best, id, t); // idle, or the batch job gives way
      }
    }
    queues.push(queue.map((q) => [...q]));
    for (let c = 0; c < CPUS; c++) {
      const id = running[c];
      lanes[c].push(id);
      if (id > 0) {
        const d = get(id);
        d.left--;
        if (d.left === 0) {
          d.end = t + 1;
          pick(c, t + 1);
        }
      }
    }
  }

  const done = all.filter((d) => d.end >= 0).map(({ left: _left, ...d }) => ({ ...d, wait: d.start - d.wake }));
  const waits = done.map((d) => d.wait);
  const perCpu = lanes.map((l) => l.filter((x) => x !== IDLE).length / RUN_MS);
  return {
    config, lanes, queues, deliveries: done,
    util: perCpu.reduce((a, b) => a + b, 0) / CPUS, perCpu,
    maxQueue: Math.max(...queues.map((q) => q.reduce((a, x) => a + x.length, 0))),
    p50: percentile(waits, 0.5), p99: percentile(waits, 0.99), worst: Math.max(...waits),
    p99Total: percentile(done.map((d) => d.end - d.wake), 0.99),
    hist: BUCKETS.map(([label, lo, hi]) => ({ label, count: waits.filter((w) => w >= lo && w <= hi).length })),
  };
}

/* ---- the reader's session ---- */

export type Guess = "0" | "4" | "28" | "80";
export interface State { guess: Guess | null; run: Result; seen: Result[]; at: number }
export type Action =
  | { type: "guess"; value: Guess } | { type: "size"; value: Size } | { type: "cpus"; value: 4 | 2 }
  | { type: "batch"; value: Batch } | { type: "at"; value: number } | { type: "reset" };

export const START: Config = { size: 2, cpus: 4, batch: "off" };
export const init = (): State => { const run = simulate(START); return { guess: null, run, seen: [run], at: 0 }; };
const same = (a: Config, b: Config) => a.size === b.size && a.cpus === b.cpus && a.batch === b.batch;

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "guess") return revealed(s) ? s : { ...s, guess: a.value };
  if (a.type === "at") return { ...s, at: Math.max(0, Math.min(WINDOW - 1, a.value)) };
  const config = { ...s.run.config, [a.type]: a.value } as Config;
  const run = s.seen.find((r) => same(r.config, config)) ?? simulate(config);
  return { ...s, run, seen: [run, ...s.seen.filter((r) => r !== run)] };
}

export const revealed = (s: State) => s.seen.some((r) => r.config.size === 32 && r.config.cpus === 4 && r.config.batch === "off");

export const CHALLENGES: { id: string; text: string; met: (r: Result) => boolean }[] = [
  { id: "wait", text: "Keep the CPU at 40% and push the p99 wait past 20 ms.", met: (r) => Math.round(r.util * 100) === 40 && r.p99 > 20 },
  { id: "hot", text: "Make deliveries wait while half of the CPUs sit idle.", met: (r) => r.worst > 0 && r.perCpu.filter((u) => u === 0).length === 2 },
  { id: "full", text: "Get the CPU to 100% with no delivery waiting at all.", met: (r) => r.util === 1 && r.worst === 0 },
];
