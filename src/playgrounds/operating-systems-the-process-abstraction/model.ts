// Purpose: after this, the reader can answer "Every worker has a job, so why is the core idle,
// and how many workers would fill it?"
// Insight: a process is a saved record that moves between running, ready and blocked. A worker
// that waits on the network is blocked and uses no CPU, so "busy" workers can leave a core idle.
//
// The model: one core, a FIFO ready queue, a 10 ms time slice, 1 ms ticks. A job is a CPU burst
// followed by a wait. Switches are free here, to keep the states in focus.

export type PState = "running" | "ready" | "blocked";
export type JobKind = "webhook" | "slow" | "export";
export type Guess = "fifth" | "half" | "all";

export const JOBS: Record<JobKind, { label: string; cpu: number; wait: number; at: string; waitsFor: string }> = {
  webhook: { label: "Webhook, 100 ms", cpu: 5, wait: 95, at: "just after recv()", waitsFor: "the merchant's reply" },
  slow: { label: "Slow merchant, 500 ms", cpu: 5, wait: 495, at: "just after recv()", waitsFor: "the merchant's reply" },
  export: { label: "CSV export, CPU only", cpu: 50, wait: 0, at: "", waitsFor: "" },
};
export const WORKER_COUNTS = [1, 4, 10, 20, 40] as const;
export const SLICE = 10;
export const WARMUP = 2000;
export const MEASURE = 10000;

export interface Worker { id: number; state: PState; burst: number; wait: number; savedAt: string }
export interface Sim { t: number; job: JobKind; workers: Worker[]; ready: number[]; running: number | null; slice: number; done: number }
export interface Moved { id: number; from: PState; to: PState; why: string }

export function start(job: JobKind, n: number): Sim {
  const workers = Array.from({ length: n }, (_, i): Worker => ({ id: i + 1, state: "ready", burst: JOBS[job].cpu, wait: 0, savedAt: "the start of the job" }));
  return { t: 0, job, workers, ready: workers.map((w) => w.id), running: null, slice: 0, done: 0 };
}

/** One millisecond. Returns the next state and what moved, in order. */
export function tick(sim: Sim): { sim: Sim; moved: Moved[] } {
  const spec = JOBS[sim.job];
  const workers = sim.workers.map((w) => ({ ...w }));
  const ready = [...sim.ready];
  let { running, slice, done } = sim;
  const moved: Moved[] = [];
  const get = (id: number) => workers[id - 1];
  const move = (w: Worker, to: PState, why: string) => { moved.push({ id: w.id, from: w.state, to, why }); w.state = to; };

  // 1. waits that end: the interrupt handler makes the worker ready, not running
  for (const w of workers) {
    if (w.state !== "blocked") continue;
    w.wait -= 1;
    if (w.wait === 0) {
      done += 1;
      w.burst = spec.cpu;
      move(w, "ready", "the reply arrived, so the kernel put it in the ready queue");
      ready.push(w.id);
    }
  }
  // 2. the worker on the core uses one millisecond of CPU
  if (running !== null) {
    const w = get(running);
    w.burst -= 1;
    slice += 1;
    if (w.burst === 0 && spec.wait > 0) {
      w.wait = spec.wait;
      w.savedAt = spec.at;
      move(w, "blocked", `it called recv() and there is nothing to read, so it waits for ${spec.waitsFor}`);
      running = null;
    } else {
      if (w.burst === 0) { done += 1; w.burst = spec.cpu; }
      if (slice >= SLICE) {
        slice = 0;
        if (ready.length > 0) {
          w.savedAt = "the middle of its loop";
          move(w, "ready", "its 10 ms slice ended and another worker was ready");
          ready.push(w.id);
          running = null;
        }
      }
    }
  }
  // 3. an idle core takes the first ready worker
  if (running === null && ready.length > 0) {
    const id = ready.shift()!;
    running = id;
    slice = 0;
    move(get(id), "running", "the core was free, so the kernel loaded its saved registers");
  }
  return { sim: { ...sim, t: sim.t + 1, workers, ready, running, slice, done }, moved };
}

/** Skip ahead to the next moment a worker changes state. */
export function nextChange(sim: Sim): { sim: Sim; moved: Moved[] } {
  let r = tick(sim);
  for (let i = 0; i < 2000 && r.moved.length === 0; i++) r = tick(r.sim);
  return r;
}

export interface Run { job: JobKind; workers: number; perSec: number; cpu: number; running: number; ready: number; blocked: number; msPerJob: number }

/** Average counts over 10 simulated seconds, after a 2 second warm-up. */
export function measure(job: JobKind, n: number): Run {
  let sim = start(job, n);
  for (let i = 0; i < WARMUP; i++) sim = tick(sim).sim;
  const before = sim.done;
  let run = 0, rdy = 0, blk = 0;
  for (let i = 0; i < MEASURE; i++) {
    if (sim.running !== null) run++;
    rdy += sim.ready.length;
    blk += n - sim.ready.length - (sim.running !== null ? 1 : 0);
    sim = tick(sim).sim;
  }
  const perSec = (sim.done - before) / (MEASURE / 1000);
  return { job, workers: n, perSec, cpu: run / MEASURE, running: run / MEASURE, ready: rdy / MEASURE, blocked: blk / MEASURE, msPerJob: Math.round((n / perSec) * 1000) };
}

/** Workers that just fill one core: 1 + wait / CPU. */
export const fillsCore = (job: JobKind) => 1 + JOBS[job].wait / JOBS[job].cpu;

export interface State { job: JobKind; n: number; live: Sim; moved: Moved[]; selected: number; runs: Run[]; last: Run | null; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "job"; job: JobKind }
  | { type: "workers"; n: number }
  | { type: "next" }
  | { type: "select"; id: number }
  | { type: "run" }
  | { type: "reset" };

export function init(): State {
  return { job: "webhook", n: 4, live: start("webhook", 4), moved: [], selected: 1, runs: [], last: null, guess: null };
}

const setup = (s: State, job: JobKind, n: number): State => ({ ...s, job, n, live: start(job, n), moved: [], selected: 1, last: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "job": return setup(s, a.job, s.n);
    case "workers": return setup(s, s.job, a.n);
    case "select": return { ...s, selected: a.id };
    case "next": {
      const r = nextChange(s.live);
      return { ...s, live: r.sim, moved: r.moved, selected: r.moved[0]?.id ?? s.selected };
    }
    case "run": {
      const last = measure(s.job, s.n);
      const runs = [...s.runs.filter((r) => !(r.job === last.job && r.workers === last.workers)), last];
      return { ...s, runs, last };
    }
    case "reset": return init();
  }
}
