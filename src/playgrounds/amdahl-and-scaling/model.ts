// Speed-up dial: a nightly billing report runs on a pool of workers. The job has a short serial
// start and finish, 64 batches to price in parallel, and, in the code as written, an append to one
// shared report buffer under one lock. The reader picks how many workers to run, predicts the
// speed-up, and watches a timeline of every worker: computing, holding the lock, or waiting for it.
//
// Purpose. After this, the reader can answer: "Why did 16 workers make my job only about 3x
// faster, and what would make more workers help?" Speed-up is capped by the part that runs one at
// a time (Amdahl), and code under a shared lock is part of it, not just the code outside the
// loop. Past the cap, each extra worker only adds another waiter, and when a lock handoff costs
// more with more waiters (cache lines moving between cores, wake-ups), throughput falls. Moving
// the work out of the lock shrinks the serial part and the curve climbs again. Growing the job
// with the workers (Gustafson) hides a fixed serial start, but not a lock that every batch needs.
//
// The simulation is a deterministic discrete-event run in milliseconds. Plain state + a pure
// step function, so it can be tested without a browser.

export type Mode = "lock" | "local";
export type Job = "fixed" | "grow";
export type Guess = "near16" | "about7" | "under4";

/** Serial start: load the price tables and open the output. Fixed, whatever the job size. */
export const START_MS = 60;
/** Serial finish: totals and the summary page. Fixed. */
export const FINISH_MS = 20;
/** Batches in the fixed job. */
export const BATCHES = 64;
/** Batches each worker brings in the growing job. */
export const GROW_PER_WORKER = 16;
/** Pricing one batch: pure CPU, parallel. */
export const COMPUTE_MS = 30;
/** Formatting and appending one batch's lines. Under the lock in "lock" mode. */
export const APPEND_MS = 3;
/** Extra lock hold per worker already queued when the lock is handed over. */
export const HANDOFF_MS = 0.4;
/** Merging one worker-local part at the end in "local" mode (a copy). */
export const MERGE_MS = 0.25;
export const WORKER_STEPS = [1, 2, 4, 8, 12, 16, 24, 32] as const;
export const MAX_WORKERS = 32;
/** The predict question is about this many workers. */
export const PREDICT_N = 16;

export type SegKind = "serial" | "compute" | "wait" | "lock" | "merge";
export interface Seg { w: number; kind: SegKind; t0: number; t1: number }

export interface Sim {
  n: number;
  mode: Mode;
  job: Job;
  handoff: boolean;
  batches: number;
  total: number;
  /** One worker running the original code on the same job. */
  baseline: number;
  speedup: number;
  /** Worker-milliseconds spent waiting for the lock. */
  waitMs: number;
  /** Time the lock was held. */
  lockMs: number;
  segs: Seg[];
}

export interface Point { key: string; n: number; speedup: number; total: number }

export interface State {
  n: number;
  mode: Mode;
  job: Job;
  handoff: boolean;
  last: Sim;
  points: Point[];
  guess: Guess | null;
}

export type Action =
  | { type: "workers"; n: number }
  | { type: "more" }
  | { type: "fewer" }
  | { type: "mode"; mode: Mode }
  | { type: "job"; job: Job }
  | { type: "handoff"; on: boolean }
  | { type: "sweep" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const batchesFor = (job: Job, n: number) => (job === "fixed" ? BATCHES : GROW_PER_WORKER * n);

/** Time for one worker running the original code: everything back to back, no waiting. */
export const baselineMs = (batches: number) => START_MS + batches * (COMPUTE_MS + APPEND_MS) + FINISH_MS;

/** Series key for the chart: one curve per code + job + handoff combination. */
export const seriesKey = (mode: Mode, job: Job, handoff: boolean) =>
  `${mode}-${job}${mode === "lock" && !handoff ? "-nohandoff" : ""}`;

/* ---------------- the simulation ---------------- */

interface Arrival { t: number; w: number }

/** Run the job on n workers. Deterministic and pure. */
export function simulate(n: number, mode: Mode, job: Job, handoff = true): Sim {
  const batches = batchesFor(job, n);
  const segs: Seg[] = [];
  let waitMs = 0, lockMs = 0;
  segs.push({ w: 0, kind: "serial", t0: 0, t1: START_MS });
  const t0 = START_MS;
  let left = batches;
  let loopEnd = t0;

  if (mode === "local") {
    // Each worker prices and formats into its own buffer. Nothing is shared, so nobody waits.
    const free = Array.from({ length: n }, () => t0);
    while (left > 0) {
      let w = 0;
      for (let i = 1; i < n; i++) if (free[i] < free[w]) w = i;
      const end = free[w] + COMPUTE_MS + APPEND_MS;
      segs.push({ w, kind: "compute", t0: free[w], t1: end });
      free[w] = end;
      left--;
    }
    loopEnd = Math.max(...free);
    const merge = batches * MERGE_MS;
    segs.push({ w: 0, kind: "merge", t0: loopEnd, t1: loopEnd + merge });
    loopEnd += merge;
  } else {
    // Each worker prices its batch, then queues for the one lock to append. FIFO handoff.
    const arrivals: Arrival[] = [];
    const take = (w: number, t: number) => {
      if (left === 0) return;
      left--;
      segs.push({ w, kind: "compute", t0: t, t1: t + COMPUTE_MS });
      arrivals.push({ t: t + COMPUTE_MS, w });
    };
    for (let w = 0; w < n; w++) take(w, t0);
    const queue: Arrival[] = [];
    let lockFree = t0;
    for (;;) {
      arrivals.sort((a, b) => a.t - b.t || a.w - b.w);
      const nextArrival = arrivals.length ? arrivals[0].t : Infinity;
      const grantAt = queue.length ? Math.max(lockFree, queue[0].t) : Infinity;
      if (nextArrival === Infinity && grantAt === Infinity) break;
      if (nextArrival <= grantAt) {
        queue.push(arrivals.shift()!);
        continue;
      }
      const g = queue.shift()!;
      // Everyone still queued at the handover makes it slower: the lock word and the buffer's
      // cache lines move to the new owner's core, and sleeping waiters must be woken in turn.
      const hold = APPEND_MS + (handoff ? HANDOFF_MS * queue.length : 0);
      if (grantAt > g.t) {
        segs.push({ w: g.w, kind: "wait", t0: g.t, t1: grantAt });
        waitMs += grantAt - g.t;
      }
      segs.push({ w: g.w, kind: "lock", t0: grantAt, t1: grantAt + hold });
      lockMs += hold;
      lockFree = grantAt + hold;
      loopEnd = Math.max(loopEnd, lockFree);
      take(g.w, lockFree);
    }
  }
  segs.push({ w: 0, kind: "serial", t0: loopEnd, t1: loopEnd + FINISH_MS });
  const total = loopEnd + FINISH_MS;
  const baseline = baselineMs(batches);
  return { n, mode, job, handoff, batches, total, baseline, speedup: baseline / total, waitMs, lockMs, segs };
}

/* ---------------- the laws, for the chart ---------------- */

/** Amdahl: speed-up on n workers when a fraction s of the one-worker time is serial. */
export const amdahl = (s: number, n: number) => 1 / (s + (1 - s) / n);
/** Gustafson: scaled speed-up when a fraction s of the time on n workers is serial. */
export const gustafson = (s: number, n: number) => n - s * (n - 1);

/** Serial share of the original one-worker run if you count only the code outside the loop. */
export const SERIAL_OUTSIDE = (START_MS + FINISH_MS) / baselineMs(BATCHES);
/** Serial share once the appends under the lock are counted too. */
export const SERIAL_WITH_LOCK = (START_MS + FINISH_MS + BATCHES * APPEND_MS) / baselineMs(BATCHES);
/**
 * Best case with the lock and free handoffs: the appends never overlap each other, and the first
 * one cannot start before one batch is priced. A lock serialises its critical sections with each
 * other, not with the pricing, so this sits a little under Amdahl's 1 / SERIAL_WITH_LOCK.
 */
export const LOCK_CEILING = baselineMs(BATCHES) / (START_MS + FINISH_MS + COMPUTE_MS + BATCHES * APPEND_MS);

/* ---------------- step ---------------- */

export const ANSWER: Guess = "under4";
export const revealed = (s: State) =>
  s.points.some((p) => p.key === seriesKey("lock", "fixed", true) && p.n >= PREDICT_N);

function record(points: Point[], key: string, sim: Sim): Point[] {
  const rest = points.filter((p) => !(p.key === key && p.n === sim.n));
  return [...rest, { key, n: sim.n, speedup: sim.speedup, total: sim.total }].sort((a, b) => a.n - b.n);
}

function rerun(s: State, patch: Partial<Pick<State, "n" | "mode" | "job" | "handoff">>): State {
  const next = { ...s, ...patch };
  const sim = simulate(next.n, next.mode, next.job, next.handoff);
  return { ...next, last: sim, points: record(s.points, seriesKey(next.mode, next.job, next.handoff), sim) };
}

export function init(): State {
  const last = simulate(1, "lock", "fixed", true);
  return {
    n: 1, mode: "lock", job: "fixed", handoff: true, last,
    points: [{ key: seriesKey("lock", "fixed", true), n: 1, speedup: last.speedup, total: last.total }],
    guess: null,
  };
}

const stepIndex = (n: number) => {
  let i = 0;
  for (let k = 0; k < WORKER_STEPS.length; k++) if (WORKER_STEPS[k] <= n) i = k;
  return i;
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "guess":
      return revealed(s) ? s : { ...s, guess: a.guess };
    case "workers": {
      const n = Math.max(1, Math.min(MAX_WORKERS, Math.round(a.n)));
      return rerun(s, { n });
    }
    case "more":
      return rerun(s, { n: WORKER_STEPS[Math.min(WORKER_STEPS.length - 1, stepIndex(s.n) + 1)] });
    case "fewer": {
      const i = stepIndex(s.n);
      const n = WORKER_STEPS[i] < s.n ? WORKER_STEPS[i] : WORKER_STEPS[Math.max(0, i - 1)];
      return rerun(s, { n });
    }
    case "mode":
      return a.mode === s.mode ? s : rerun(s, { mode: a.mode });
    case "job":
      return a.job === s.job ? s : rerun(s, { job: a.job });
    case "handoff":
      return a.on === s.handoff ? s : rerun(s, { handoff: a.on });
    case "sweep": {
      const key = seriesKey(s.mode, s.job, s.handoff);
      let points = s.points;
      for (const n of WORKER_STEPS) points = record(points, key, simulate(n, s.mode, s.job, s.handoff));
      return { ...s, points };
    }
  }
}

/* ---------------- the reader's numbers ---------------- */

export const pointsFor = (s: State, key: string) => s.points.filter((p) => p.key === key);

export function best(points: Point[]): Point | null {
  return points.reduce<Point | null>((b, p) => (!b || p.speedup > b.speedup ? p : b), null);
}

/** Share of worker time spent queueing for the lock in a run. */
export const waitShare = (sim: Sim) => (sim.n * sim.total > 0 ? sim.waitMs / (sim.n * sim.total) : 0);
