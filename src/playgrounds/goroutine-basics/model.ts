// Goroutine basics playground: an invoice mailer that emails 10,000 customers at month end.
//
// Purpose. After this, the reader can answer: "What does a goroutine cost compared with a thread,
// and what is still my job once starting one is cheap?" A goroutine reserves about 2 KB of stack
// where a thread reserves megabytes, so one goroutine per email is affordable. But `go f()`
// returns at once and the program does not wait for goroutines, so main must wait for them; a
// closure reads the loop variable when it runs (shared before Go 1.22); and cheap fan-out moves
// the limit to whatever the goroutines call, here an email API that allows 100 requests a second.
//
// The model, scaled to stay deterministic and fast:
// - 1 tick = 100 ms. An accepted send takes 2 ticks (200 ms); every 20th one takes 30 ticks (3 s),
//   the slow tail of a real email API. A rejected send (HTTP 429) comes back in 1 tick.
// - Rate limit: at most 100 accepted requests per fixed one-second window (10 ticks).
// - Thread per email: creating a thread is a system call of tens of microseconds, modelled as
//   5,000 threads per tick. Each reserves 8 MiB of stack (the usual glibc default, from
//   `ulimit -s`). Goroutines: all 10,000 start within the first tick, 2 KiB of stack each.
// - Pool: an errgroup with SetLimit(k). g.Go blocks while k sends are in flight, so the loop
//   itself waits. Workers do not exist up front; each send is a goroutine, at most k alive.
// - Exit: main waits (g.Wait / wg.Wait), sleeps 2 s after the loop, or returns right after it.
//   When main returns the process exits and every unfinished send is lost, with no error.
// - go.mod older than 1.22: one loop variable shared by every iteration. A closure started in the
//   loop reads it when it runs: one goroutine per email all read the last invoice; with a limit,
//   each batch reads the value the loop holds when it blocks.
//
// Plain state + a pure step function, so it can be tested without a browser.

export const N = 10_000;
export const TICK_MS = 100;
export const FAST_TICKS = 2;
export const SLOW_TICKS = 30;
export const SLOW_EVERY = 20;
export const REJECT_TICKS = 1;
export const RATE_PER_SEC = 100;
export const WINDOW_TICKS = 10;
export const THREAD_STACK = 8 * 1024 * 1024;
export const G_STACK = 2 * 1024;
export const THREADS_PER_TICK = 5000;
export const CORES = 4;
export const SLEEP_TICKS = 20;
export const POOL_OPTIONS = [10, 20, 50, 200] as const;
export const MAX_TICKS = 5000;

export type Design = "threads" | "goroutines" | "pool";
export type Exit = "wait" | "sleep" | "return";
export type LoopVar = "go122" | "go121";
export type Guess = "mb20" | "mb800" | "gb80";

export interface Config { design: Design; pool: number; limit: boolean; exit: Exit; loopvar: LoopVar }

export const latencyTicks = (i: number) => (i % SLOW_EVERY === SLOW_EVERY - 1 ? SLOW_TICKS : FAST_TICKS);
/** The loop-variable bug needs a closure started inside the loop; a thread per email takes its argument by value. */
export const loopvarApplies = (c: Config) => c.design !== "threads" && c.loopvar === "go121";

export interface Frame { delivered: number; rejected: number; inflight: number; alive: number; osThreads: number; stack: number }

export interface RunResult {
  config: Config;
  seconds: number;
  peakStack: number;
  peakThreads: number;
  peakAlive: number;
  delivered: number;
  rejected: number;
  lost: number;
  reached: number;
  /** Most emails one customer received. */
  maxToOne: number;
  /** Main returned while sends were unfinished. */
  cutOff: boolean;
}

export interface Run {
  config: Config;
  endTick: number;
  /** Tick at which the process exited early, or null when main waited. */
  exitTick: number | null;
  frames: Frame[];
  /** Per customer: tick of the first delivered email (-1: none), emails received, tick of a 429 (-1: none). */
  firstAt: Int32Array;
  received: Int32Array;
  rejectedAt: Int32Array;
  result: RunResult;
}

/** Simulate a whole run. Pure: same config, same run. */
export function simulate(config: Config): Run {
  const { design, limit, exit } = config;
  const k = design === "pool" ? config.pool : Infinity;
  const shared = loopvarApplies(config);
  const endAt = new Int32Array(N).fill(-1);
  const ok = new Uint8Array(N); // 1 accepted, 2 rejected
  const target = new Int32Array(N);
  const done = new Uint8Array(N);
  const firstAt = new Int32Array(N).fill(-1);
  const received = new Int32Array(N);
  const rejectedAt = new Int32Array(N).fill(-1);
  const ending = new Map<number, number[]>();
  const frames: Frame[] = [];
  let next = 0, inflight = 0, windowStart = 0, windowCount = 0;
  let delivered = 0, rejected = 0, finished = 0;
  let loopEnd: number | null = null, exitAt: number | null = null, exitTick: number | null = null;
  let peakStack = 0, peakThreads = 0, peakAlive = 0;
  let t = 0;

  const unitStack = design === "threads" ? THREAD_STACK : G_STACK;
  const frame = (): Frame => {
    // main's own goroutine or thread is counted too
    const alive = inflight;
    const osThreads = design === "threads" ? alive + 1 : CORES + 1;
    const stack = (alive + 1) * unitStack;
    peakStack = Math.max(peakStack, stack); peakThreads = Math.max(peakThreads, osThreads); peakAlive = Math.max(peakAlive, alive);
    return { delivered, rejected, inflight, alive, osThreads, stack };
  };
  const loseRest = () => { exitTick = t; };

  for (; t < MAX_TICKS; t++) {
    // 1. sends that end now
    for (const i of ending.get(t) ?? []) {
      done[i] = 1; inflight--; finished++;
      const r = target[i];
      if (ok[i] === 1) { delivered++; received[r]++; if (firstAt[r] < 0) firstAt[r] = t; }
      else { rejected++; if (rejectedAt[r] < 0) rejectedAt[r] = t; }
    }
    ending.delete(t);
    // 2. a sleeping main wakes up and returns
    if (exitAt !== null && t >= exitAt) { if (finished < N) loseRest(); frames.push(frame()); break; }
    // 3. a waiting main returns once every send has finished
    if (exit === "wait" && finished === N) { frames.push(frame()); break; }
    // 4. the loop starts more sends
    if (t - windowStart >= WINDOW_TICKS) { windowStart = t - ((t - windowStart) % WINDOW_TICKS); windowCount = 0; }
    let n = N - next;
    if (design === "threads") n = Math.min(n, THREADS_PER_TICK);
    if (design === "pool") n = Math.min(n, k - inflight);
    const first = next;
    for (let j = 0; j < n; j++) {
      const i = next++;
      if (shared) target[i] = design === "goroutines" ? N - 1 : Math.min(first + n, N - 1);
      else target[i] = i;
      inflight++;
      if (limit && windowCount >= RATE_PER_SEC) { ok[i] = 2; endAt[i] = t + REJECT_TICKS; }
      else { if (limit) windowCount++; ok[i] = 1; endAt[i] = t + latencyTicks(i); }
      const list = ending.get(endAt[i]); if (list) list.push(i); else ending.set(endAt[i], [i]);
    }
    if (next === N && loopEnd === null) {
      loopEnd = t;
      if (exit === "sleep") exitAt = t + SLEEP_TICKS;
      if (exit === "return") { frames.push(frame()); if (finished < N) loseRest(); break; }
    }
    frames.push(frame());
  }

  let reached = 0, maxToOne = 0;
  for (let r = 0; r < N; r++) { if (received[r] > 0) reached++; if (received[r] > maxToOne) maxToOne = received[r]; }
  const endTick = frames.length - 1;
  const lost = N - delivered - rejected;
  return {
    config, endTick, exitTick, frames, firstAt, received, rejectedAt,
    result: {
      config, seconds: (endTick * TICK_MS) / 1000, peakStack, peakThreads, peakAlive,
      delivered, rejected, lost, reached, maxToOne, cutOff: exitTick !== null,
    },
  };
}

/** Status of one customer at tick t of a run: 0 waiting, 1 emailed, 2 got a 429, 3 lost when main returned. */
export function customerStatus(run: Run, r: number, t: number): 0 | 1 | 2 | 3 {
  if (run.firstAt[r] >= 0 && run.firstAt[r] <= t) return 1;
  if (run.rejectedAt[r] >= 0 && run.rejectedAt[r] <= t) return 2;
  if (run.exitTick !== null && t >= run.exitTick) return 3;
  return 0;
}

/** Counts per cell of `size` customers at tick t, for the board. */
export function cells(run: Run, t: number, size = 100): { sent: number; rejected: number; lost: number }[] {
  const out: { sent: number; rejected: number; lost: number }[] = [];
  for (let c = 0; c < N / size; c++) {
    let sent = 0, rej = 0, lost = 0;
    for (let r = c * size; r < (c + 1) * size; r++) {
      const s = customerStatus(run, r, t);
      if (s === 1) sent++; else if (s === 2) rej++; else if (s === 3) lost++;
    }
    out.push({ sent, rejected: rej, lost });
  }
  return out;
}

/* ---------------- playground state ---------------- */

export interface State {
  config: Config;
  guess: Guess | null;
  run: Run | null;
  /** The tick the board shows. */
  cursor: number;
  runs: RunResult[];
  recorded: boolean;
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "config"; patch: Partial<Config> }
  | { type: "start" }
  | { type: "advance"; ticks: number }
  | { type: "finish" }
  | { type: "reset" };

export const DEFAULT_CONFIG: Config = { design: "goroutines", pool: 20, limit: false, exit: "wait", loopvar: "go122" };

export function init(): State {
  return { config: { ...DEFAULT_CONFIG }, guess: null, run: null, cursor: 0, runs: [], recorded: false };
}

function record(s: State, cursor: number): State {
  if (!s.run) return s;
  const end = cursor >= s.run.endTick;
  if (!end || s.recorded) return { ...s, cursor: Math.min(cursor, s.run.endTick) };
  return { ...s, cursor: s.run.endTick, recorded: true, runs: [...s.runs, s.run.result].slice(-8) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "config": return { ...s, config: { ...s.config, ...a.patch }, run: null, cursor: 0, recorded: false };
    case "start": return { ...s, run: simulate(s.config), cursor: 0, recorded: false };
    case "advance": return s.run ? record(s, s.cursor + a.ticks) : s;
    case "finish": {
      const run = s.run ?? simulate(s.config);
      return record({ ...s, run }, run.endTick);
    }
    case "reset": return init();
  }
}

/* ---------------- words ---------------- */

export const designName = (c: Config) =>
  c.design === "threads" ? "Thread per email" : c.design === "goroutines" ? "Goroutine per email" : `errgroup, limit ${c.pool}`;
export const exitName = (e: Exit) => (e === "wait" ? "waits" : e === "sleep" ? "sleeps 2 s" : "returns");

export function bytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GiB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MiB`;
  return `${Math.round(n / 1024)} KiB`;
}

export const fmt = (n: number) => n.toLocaleString("en-US");

/** The one-line why for a finished run, most important failure first. */
export function why(r: RunResult): string {
  if (r.cutOff && r.lost > 0) return `main returned with ${fmt(r.lost)} sends unfinished. The program does not wait for goroutines: they stopped mid-send, and nothing logged an error.`;
  if (r.maxToOne > 1) return `Every closure read the shared loop variable when it ran, not when it was started. ${fmt(r.reached)} customer${r.reached === 1 ? "" : "s"} got email, one of them ${fmt(r.maxToOne)} times.`;
  if (r.rejected > 0) return `Starting the sends was cheap; the email API was not. Only ${RATE_PER_SEC} requests a second are allowed, and ${fmt(r.rejected)} came back 429.`;
  if (r.config.design === "threads") return `Every email got its own OS thread: ${fmt(r.peakAlive)} threads, each reserving ${bytes(THREAD_STACK)} of stack address space.`;
  return `All ${fmt(N)} sent. At most ${fmt(r.peakAlive)} goroutines were alive, on ${r.peakThreads} OS threads.`;
}
