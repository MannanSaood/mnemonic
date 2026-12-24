// Purpose: after this, the reader can answer: "Free memory is almost zero. Is this machine in trouble, and when will it be?"
// Insight: near-zero free memory is normal, because cold cache is given back on demand. The harm starts when
// cache that is still in use has to go, and pressure stall information (PSI) shows it as time spent waiting,
// several steps before the OOM killer acts.
//
// Mechanism, on one CPU with one disk: search requests read pages of an index. Pages that no longer fit in
// the cache must be read again, one at a time. PSI is counted per millisecond from who waits and who runs.

export const RAM = 8;        // GB
export const KERNEL = 0.6;   // kernel and system services
export const API = 1.2;      // the API's own heap
export const HOT = 2.4;      // index files that requests keep reading
export const JOB = 1;        // heap of one export job
export const FLOOR = 0.1;    // the kernel starts reclaiming before free memory reaches zero
export const MAX_JOBS = 7;

export const FREE_ALARM = 0.5; // GB
export const PSI_ALARM = 10;   // percent, avg10

export const SPAN = 10000;   // ms simulated: the 10 s that avg10 looks at
const EVERY = 80, PAIR = 2;  // two requests arrive together every 80 ms
const CPU = 12;              // ms of CPU per request
const READS = 30;            // index pages read per request
const DISK = 2;              // ms per page read again from disk
const WORKERS = 4;

export type Tick = 0 | 1 | 2 | 3; // idle, ready, running, waiting for memory
export interface Result {
  jobs: number; archive: boolean;
  free: number; cache: number; coldCache: number; hotCache: number; available: number;
  missing: number;             // share of the index that had to leave the cache
  some: number; full: number;  // percent of the 10 s
  p50: number; p99: number;    // request latency, ms
  oom: boolean;
  lanes: Tick[][];             // first 400 ms per worker
  someAt: boolean[]; fullAt: boolean[];
}
export const VIEW = 400;

/** Where the memory is. */
export function memory(jobs: number, archive: boolean) {
  const heap = KERNEL + API + jobs * JOB;
  const room = RAM - FLOOR - heap;
  const hotCache = Math.max(0, Math.min(HOT, room));
  const coldCache = archive ? Math.max(0, room - hotCache) : 0;
  const cache = hotCache + coldCache;
  return { heap, hotCache, coldCache, cache, free: Math.max(0, RAM - heap - cache), missing: 1 - hotCache / HOT, oom: room < 0 };
}

const rank = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? 0;

export function simulate(jobs: number, archive: boolean): Result {
  const m = memory(jobs, archive);
  const base = { jobs, archive, free: m.free, cache: m.cache, coldCache: m.coldCache, hotCache: m.hotCache, available: m.free + m.cache, missing: m.missing, oom: m.oom };
  if (m.oom) return { ...base, some: 0, full: 0, p50: 0, p99: 0, lanes: [], someAt: [], fullAt: [] };

  // The CPU work of a request is spread around its page reads. `carry` spreads fractional misses evenly.
  interface Req { at: number; cpu: number; refaults: number; wait: number }
  const workers: (Req | null)[] = Array(WORKERS).fill(null);
  const queue: Req[] = [];
  const latency: number[] = [];
  const lanes: Tick[][] = workers.map(() => []);
  const someAt: boolean[] = [], fullAt: boolean[] = [];
  let carry = 0, some = 0, full = 0, turn = 0, disk = -1;

  for (let t = 0; t < SPAN; t++) {
    if (t % EVERY === 0) for (let i = 0; i < PAIR; i++) {
      carry += READS * m.missing;
      const refaults = Math.floor(carry + 1e-9);
      carry -= refaults;
      queue.push({ at: t, cpu: CPU, refaults, wait: 0 });
    }
    for (let w = 0; w < WORKERS; w++) if (!workers[w] && queue.length) {
      workers[w] = queue.shift()!;
    }
    // A request alternates: 1 ms of CPU, then its share of page reads.
    const blocked = workers.map((r) => !!r && r.wait > 0);
    if (disk < 0 || !blocked[disk]) disk = Array.from({ length: WORKERS }, (_, i) => (disk + 1 + i + WORKERS) % WORKERS).find((w) => blocked[w]) ?? -1;
    const ready = workers.map((r, w) => !!r && !blocked[w]);
    const run = Array.from({ length: WORKERS }, (_, i) => (turn + i) % WORKERS).find((w) => ready[w]) ?? -1;
    const isSome = blocked.some(Boolean), isFull = isSome && run < 0;
    if (isSome) some++;
    if (isFull) full++;
    if (t < VIEW) {
      workers.forEach((r, w) => lanes[w].push(!r ? 0 : blocked[w] ? 3 : w === run ? 2 : 1));
      someAt.push(isSome); fullAt.push(isFull);
    }
    if (disk >= 0) workers[disk]!.wait--;
    if (run >= 0) {
      const r = workers[run]!;
      const due = Math.ceil(r.refaults / r.cpu);
      r.cpu--; r.refaults -= due; r.wait += due * DISK;
      turn = run + 1;
    }
    for (let w = 0; w < WORKERS; w++) {
      const r = workers[w];
      if (r && r.cpu === 0 && r.wait === 0) { latency.push(t + 1 - r.at); workers[w] = null; }
    }
  }
  // Requests still inside count with the time they have waited so far.
  for (const r of [...workers, ...queue]) if (r) latency.push(SPAN - r.at);
  latency.sort((a, b) => a - b);
  return { ...base, some: (100 * some) / SPAN, full: (100 * full) / SPAN, p50: rank(latency, 0.5), p99: rank(latency, 0.99), lanes, someAt, fullAt };
}

const cache = new Map<string, Result>();
export function result(jobs: number, archive: boolean): Result {
  const key = `${jobs}/${archive}`;
  if (!cache.has(key)) cache.set(key, simulate(jobs, archive));
  return cache.get(key)!;
}
export const freeAlarm = (r: Result) => r.free < FREE_ALARM;
export const psiAlarm = (r: Result) => r.some > PSI_ALARM;

export type Gate = "none" | "free" | "psi";
export type Guess = "same" | "slow" | "killed";
export const ANSWER: Guess = "same";
export interface Row { id: number; what: string; r: Result }
export interface State { guess: Guess | null; jobs: number; archive: boolean; gate: Gate; refused: number; rows: Row[]; note: string }
export type Action = { type: "guess"; value: Guess } | { type: "archive" } | { type: "add" } | { type: "remove" } | { type: "gate"; value: Gate } | { type: "reset" };

export const init = (): State => ({ guess: null, jobs: 0, archive: false, gate: "none", refused: 0, rows: [{ id: 1, what: "start", r: result(0, false) }], note: "" });

const add = (s: State, what: string): State => ({ ...s, rows: [...s.rows, { id: s.rows.length + 1, what, r: result(s.jobs, s.archive) }] });

export function step(s: State, a: Action): State {
  const now = result(s.jobs, s.archive);
  switch (a.type) {
    case "guess": return s.archive ? s : { ...s, guess: a.value };
    case "archive": return s.archive || now.oom ? s : add({ ...s, archive: true, note: "" }, "read the archive");
    case "add": {
      if (now.oom) return s;
      if ((s.gate === "free" && freeAlarm(now)) || (s.gate === "psi" && psiAlarm(now))) {
        return { ...s, refused: s.refused + 1, note: s.gate === "free" ? `Job refused: only ${now.free.toFixed(1)} GB free.` : `Job refused: tasks waited for memory ${Math.round(now.some)}% of the last 10 s.` };
      }
      return add({ ...s, jobs: s.jobs + 1, note: "" }, `job ${s.jobs + 1}`);
    }
    case "remove": return s.jobs === 0 || now.oom ? s : add({ ...s, jobs: s.jobs - 1, note: "" }, `${s.jobs - 1} jobs`);
    case "gate": {
      // A new gate starts from the busy but healthy machine, so that the two can be compared.
      const fresh: State = { ...init(), guess: s.guess, archive: true, gate: a.value };
      return { ...fresh, rows: [{ id: 1, what: "archive in cache", r: result(0, true) }] };
    }
    case "reset": return init();
  }
}
