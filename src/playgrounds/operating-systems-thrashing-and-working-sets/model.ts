// Purpose: after this, the reader can answer "The CPU is only partly busy, so we ran one more
// job. Why did the whole batch get many times slower, and how many jobs should run at once?"
// Insight: each job has a set of pages it needs right now. While the sets fit in memory
// together, one more job gives more work done. When they no longer fit, every job waits for the
// disk and evicts pages the others need, so running fewer finishes the batch sooner.
//
// A page here stands for 32 MB of a job's memory, and one step is 10 ms, the time to work
// through such a page. All jobs share one memory with LRU replacement and one disk. The first
// use of a page is free, because new memory does not come from disk. Bringing an evicted page
// back takes 20 steps, and the disk serves one page at a time.

export const CORES = 4;
export const JOBS = 24; // in one batch
export const SET = 40; // pages a job keeps using, 1.25 GB
export const TOUCHES = 1200; // steps of work per job
export const ROUND = 50; // steps of work before a job waits for the database
export const PAUSE = 50; // steps it waits
export const SWAP = 20; // steps to bring one page back
export const MAX = 10;
const STEP_S = 0.01;

/** Pages of memory for the jobs: 7.5 GB or 10 GB. */
export type Memory = "240" | "320";
export type Pattern = "rounds" | "jumps";
export interface Setup { limit: number; memory: Memory; pattern: Pattern; gate: boolean }
export interface Run {
  steps: number;
  faults: number; // pages brought back from disk
  busy: number; // share of the cores that did work, 0 to 1
  atOnce: number; // the most jobs that ran together
  /** Early in the batch: how many of its pages each running job has in memory. */
  sample: { id: number; has: number }[];
}
export const seconds = (r: Run) => r.steps * STEP_S;
/** How many working sets fit. */
export const room = (memory: Memory) => Math.floor(Number(memory) / SET);

interface Job { id: number; left: number; page: number; wake: number; at: "ready" | "disk" | "pause"; rnd: number }

export function simulate({ limit, memory, pattern, gate }: Setup): Run {
  const frames = Number(memory), max = gate ? Math.min(limit, room(memory)) : limit;
  const inMemory = new Set<number>(); // in order of last use, oldest first
  const known = new Set<number>(); // pages that were used before
  const disk: Job[] = [];
  let jobs: Job[] = [], next = 0, done = 0, t = 0, faults = 0, work = 0, atOnce = 0, diskFree = 0;
  let sample: Run["sample"] = [];
  const key = (j: Job) => j.id * SET + j.page;
  const pick = (j: Job) => {
    if (pattern === "rounds") { j.page = (j.page + 1) % SET; return; }
    j.rnd = (j.rnd * 48271) % 2147483647;
    j.page = j.rnd % SET;
  };
  const bring = (k: number) => {
    if (inMemory.size >= frames) inMemory.delete(inMemory.values().next().value!); // unused for longest, whoever owns it
    inMemory.add(k);
  };
  const holds = (j: Job) => Array.from({ length: SET }, (_, p) => inMemory.has(j.id * SET + p)).filter(Boolean).length;
  while (done < JOBS) {
    while (jobs.length < max && next < JOBS) {
      const j: Job = { id: next, left: TOUCHES, page: 0, wake: 0, at: "ready", rnd: 1000 + next * 7919 };
      pick(j); jobs.push(j); next++;
    }
    atOnce = Math.max(atOnce, jobs.length);
    if (disk.length && t >= diskFree) {
      const j = disk.shift()!;
      bring(key(j)); j.at = "ready"; diskFree = t + SWAP;
    }
    let cores = CORES, ended = false;
    const n = jobs.length;
    for (let i = 0; i < n && cores; i++) {
      const j = jobs[(i + t) % n]; // take turns
      if (j.at === "pause" && t >= j.wake) j.at = "ready";
      if (j.at !== "ready") continue;
      const k = key(j);
      if (!known.has(k)) { known.add(k); bring(k); }
      if (!inMemory.has(k)) {
        faults++; j.at = "disk";
        if (!disk.length) diskFree = Math.max(diskFree, t + SWAP);
        disk.push(j);
        continue;
      }
      cores--; work++; j.left--;
      inMemory.delete(k); inMemory.add(k); // now the newest
      pick(j);
      if (!j.left) { ended = true; done++; for (let p = 0; p < SET; p++) inMemory.delete(j.id * SET + p); }
      else if (j.left % ROUND === 0) { j.at = "pause"; j.wake = t + 1 + PAUSE; }
    }
    if (ended) jobs = jobs.filter((j) => j.left);
    t++;
    if (t === 600) sample = [...jobs].sort((a, b) => a.id - b.id).map((j) => ({ id: j.id + 1, has: holds(j) }));
  }
  return { steps: t, faults, busy: work / (t * CORES), atOnce, sample };
}

export type Guess = "faster" | "little" | "far";
export interface State { setup: Setup; runs: Record<string, Run>; last: string | null; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; setup: Partial<Setup> }
  | { type: "run" }
  | { type: "sweep" }
  | { type: "reset" };

export const keyOf = (s: Setup) => [s.limit, s.memory, s.pattern, s.gate ? "gate" : "free"].join("-");
export const init = (): State => ({ setup: { limit: 6, memory: "240", pattern: "rounds", gate: false }, runs: {}, last: null, guess: null });
export const runOf = (s: State, over: Partial<Setup> = {}): Run | undefined => s.runs[keyOf({ ...s.setup, ...over })];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "set": {
      const setup = { ...s.setup, ...a.setup };
      return { ...s, setup: { ...setup, limit: Math.min(MAX, Math.max(1, setup.limit)) }, last: null };
    }
    case "run": { const k = keyOf(s.setup); return { ...s, last: k, runs: s.runs[k] ? s.runs : { ...s.runs, [k]: simulate(s.setup) } }; }
    case "sweep": {
      const runs = { ...s.runs };
      for (let limit = 1; limit <= MAX; limit++) { const x = { ...s.setup, limit }; runs[keyOf(x)] ??= simulate(x); }
      return { ...s, runs, last: keyOf(s.setup) };
    }
    case "reset": return init();
  }
}
