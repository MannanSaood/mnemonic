// Purpose: after this, the reader can answer "Which other requests suffer when one task does not
// give way, in each of the ways to run many tasks, and what is the repair?"
// Insight: waiting is free in every design, so all of them look the same until one task keeps its
// thread. An event loop stops for everybody. A runtime with N threads loses one thread for each such
// task and stops at N. A design with preemption shares the cores and nobody else is late. The repair
// for the first two is to give the task a thread of its own.
//
// Two cores, time in ticks of 1 ms. Status requests work 1 ms, wait 30 ms for the bank, work 1 ms.

export type Design = "threads" | "loop" | "coop" | "pre";
export const DESIGNS: Design[] = ["threads", "loop", "coop", "pre"];
export type Heavy = "computes" | "blocks";
export type Count = 0 | 1 | 2;
export const COUNTS: Count[] = [0, 1, 2];
export const CORES = 2;
export const REQUESTS = 40;
export const EVERY = 5;
export const WAIT = 30;
export const HEAVY_MS = 200;
export const HEAVY_AT = 50;
/** an answer after this long is late; 32 ms is normal */
export const LATE = 60;
export const NORMAL = WAIT + 2;
/** the kernel changes threads after this long if another one is ready */
export const SLICE = 3;
/** the runtime with preemption changes tasks after this long */
export const TASK_SLICE = 10;
export const SPAN = 540;
/** terminals that are connected and wait, for the size comparison */
export const CONNECTED = 2000;

export type Cell = "idle" | "request" | "heavy";
interface Task { id: number; heavy: boolean; at: number; left: number; phase: 0 | 1; ready: number; end: number | null; holds: number }
interface Thread { worker: boolean; task: Task | null; ran: number; retired: boolean }
export interface Outcome {
  /** one row per core: who used it in each ms */
  cores: Cell[][];
  /** in each ms, how many status requests could go on and got no core */
  waiting: number[];
  latency: number[];
  late: number;
  longest: number;
  /** most OS threads that existed at the same time in this run */
  threads: number;
  /** when the last statement was done, or null */
  heavyEnd: number | null;
}

/** Whether giving the statement its own thread changes anything in this design. */
export const canMove = (d: Design) => d === "loop" || d === "coop";

export function simulate(design: Design, heavy: Heavy, count: Count, own: boolean): Outcome {
  const tasks: Task[] = Array.from({ length: REQUESTS }, (_, i) => ({ id: i, heavy: false, at: i * EVERY, left: 1, phase: 0, ready: i * EVERY, end: null, holds: 0 }));
  for (let i = 0; i < count; i++) {
    const at = HEAVY_AT + i * EVERY + 2;
    tasks.push({ id: REQUESTS + i, heavy: true, at, left: heavy === "computes" ? HEAVY_MS : 0, phase: 1, ready: at, end: null, holds: heavy === "blocks" ? HEAVY_MS : 0 });
  }
  const workers = design === "threads" ? 0 : design === "loop" ? 1 : CORES;
  const threads: Thread[] = Array.from({ length: workers }, () => ({ worker: true, task: null, ran: 0, retired: false }));
  const queue: Task[] = [];
  const cores: Cell[][] = Array.from({ length: CORES }, () => []);
  const on: (Thread | null)[] = Array.from({ length: CORES }, () => null);
  const used = on.map(() => 0);
  const line: Thread[] = []; // threads that are ready and have no core
  const waiting: number[] = [];
  let most = workers;

  const finish = (t: Task, now: number) => { t.end = now; };
  const dropThread = (th: Thread) => { th.task = null; if (!th.worker) th.retired = true; };
  const runnable = (th: Thread, now: number) => {
    if (th.retired) return false;
    if (th.task) return th.task.holds === 0 && th.task.left > 0 && th.task.ready <= now;
    return th.worker && queue.length > 0;
  };

  for (let now = 0; now < SPAN; now++) {
    // tasks that become ready
    for (const t of tasks) if (t.ready === now && t.end === null) {
      const mine = design === "threads" || (t.heavy && own && canMove(design));
      if (!mine) queue.push(t);
      else if (!threads.some((th) => th.task === t)) threads.push({ worker: false, task: t, ran: 0, retired: false });
    }
    // idle workers take tasks in turn; a task that blocks takes its thread with it
    for (const th of [...threads]) {
      if (th.worker && !th.retired && !th.task && queue.length && queue[0].holds > 0) {
        th.task = queue.shift()!;
        th.ran = 0;
        // the preemptive runtime starts another thread in place of the blocked one
        if (design === "pre") threads.push({ worker: true, task: null, ran: 0, retired: false });
      }
    }
    const ready = tasks.filter((t) => !t.heavy && t.end === null && t.ready <= now).length;
    // cores: keep the running thread until its slice is over and someone else is ready
    for (const th of threads) if (runnable(th, now) && !on.includes(th) && !line.includes(th)) line.push(th);
    for (let i = line.length - 1; i >= 0; i--) if (!runnable(line[i], now)) line.splice(i, 1);
    for (let c = 0; c < CORES; c++) {
      const th = on[c];
      if (th && (!runnable(th, now) || (used[c] >= SLICE && line.length > 0))) {
        if (runnable(th, now)) line.push(th);
        on[c] = null;
      }
      if (!on[c] && line.length) { on[c] = line.shift()!; used[c] = 0; }
    }
    let ran = 0;
    for (let c = 0; c < CORES; c++) {
      const th = on[c];
      if (th && !th.task && queue.length) { th.task = queue.shift()!; th.ran = 0; if (th.task.holds > 0) { cores[c].push("idle"); continue; } }
      if (!th || !th.task) { cores[c].push("idle"); continue; }
      const t = th.task;
      cores[c].push(t.heavy ? "heavy" : "request");
      if (!t.heavy) ran++;
      used[c]++;
      th.ran++;
      t.left--;
      if (t.left === 0) {
        if (t.phase === 0) { t.phase = 1; t.left = 1; t.ready = now + 1 + WAIT; if (design !== "threads") th.task = null; }
        else { finish(t, now + 1); dropThread(th); }
      } else if (design === "pre" && th.ran >= TASK_SLICE && queue.length) { queue.push(t); th.task = null; }
    }
    waiting.push(ready - ran);
    // time passes for the calls that hold a thread
    for (const th of threads) if (th.task && th.task.holds > 0) {
      th.task.holds--;
      if (th.task.holds === 0) {
        finish(th.task, now + 1);
        dropThread(th);
        if (design === "pre") th.retired = true;
      }
    }
    most = Math.max(most, threads.filter((th) => !th.retired).length);
  }
  const latency = tasks.filter((t) => !t.heavy).map((t) => (t.end ?? SPAN) - t.at);
  const ends = tasks.filter((t) => t.heavy).map((t) => t.end);
  return {
    cores, waiting, latency, late: latency.filter((l) => l > LATE).length, longest: Math.max(...latency), threads: most,
    heavyEnd: ends.length && ends.every((e) => e !== null) ? Math.max(...(ends as number[])) : null,
  };
}

/** OS threads needed while CONNECTED requests do nothing but wait. */
export const threadsWaiting = (d: Design) => (d === "threads" ? CONNECTED : d === "loop" ? 1 : CORES);

export type Guess = "one" | "few" | "most";
export interface Try { design: Design; heavy: Heavy; count: Count; own: boolean }
export interface State extends Try { guess: Guess | null; tried: Try[]; seenLoop: boolean }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "design"; design: Design }
  | { type: "heavy"; heavy: Heavy }
  | { type: "count"; count: Count }
  | { type: "own"; own: boolean }
  | { type: "reset" };

export const init = (): State => ({ design: "loop", heavy: "computes", count: 0, own: false, guess: null, tried: [], seenLoop: false });
const same = (a: Try, b: Try) => a.design === b.design && a.heavy === b.heavy && a.count === b.count && a.own === b.own;

function note(s: State): State {
  const now: Try = { design: s.design, heavy: s.heavy, count: s.count, own: s.own };
  if (s.count === 0) return s;
  return { ...s, tried: [...s.tried.filter((t) => !same(t, now)), now], seenLoop: s.seenLoop || (s.design === "loop" && !s.own) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "design": return note({ ...s, design: a.design, own: s.own && canMove(a.design) });
    case "heavy": return note({ ...s, heavy: a.heavy });
    case "count": return note({ ...s, count: a.count });
    case "own": return canMove(s.design) ? note({ ...s, own: a.own }) : s;
    case "reset": return init();
  }
}
