// Select playground: one push-notification batcher loop selecting over ctx.Done(), jobs,
// retries and a flush timer, simulated the way runtime/select.go's selectgo runs it.
//
// Purpose. After this, the reader can answer: "When several select cases are ready, which one
// runs, and what does a closed or nil channel do to my loop?" The runtime shuffles the non-nil
// cases into a random poll order on every select, so written order gives no priority; a closed
// channel is ready forever (the zero value, ok == false); a nil channel is left out entirely;
// a default case runs whenever nothing else is ready; and with no ready case and no default
// the goroutine puts one sudog on every channel and parks until one of them wakes it.
//
// The steps follow selectgo: drop nil cases, build pollorder with cheaprandn, sort lockorder by
// channel address, lock, pass 1 in poll order, then default / park (pass 2) / wake (pass 3).
// A second, separate pure function compares a flush timer made once (a Ticker) with a fresh
// time.After on every loop iteration.
//
// Plain state + pure step functions, so it can be tested without a browser. Randomness comes
// from a seeded generator kept in the state.

export type Cid = "done" | "jobs" | "retries" | "tick";
export type CState = "idle" | "ready" | "closed" | "nil";
export type Code = "naive" | "fixed";
export type Winner = Cid | "default";

export const CIDS: Cid[] = ["done", "jobs", "retries", "tick"];
export const ALLOWED: Record<Cid, CState[]> = {
  done: ["idle", "closed", "nil"],
  jobs: ["idle", "ready", "closed", "nil"],
  retries: ["idle", "ready", "closed", "nil"],
  tick: ["idle", "ready", "nil"],
};
/** Made-up hchan addresses. Only their order matters: it fixes the lock order. */
export const ADDR: Record<Cid, string> = {
  tick: "0xc000020120",
  done: "0xc00007e0c0",
  jobs: "0xc000118060",
  retries: "0xc0001180c0",
};
export const EXPR: Record<Cid, string> = {
  done: "ctx.Done()",
  jobs: "jobs",
  retries: "retries",
  tick: "flush timer",
};
export const BATCH = 1000;

// ---------------------------------------------------------------- random numbers

/** mulberry32: returns a number in [0, 1) and the next seed. */
export function rand(seed: number): [number, number] {
  const t = (seed + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return [((r ^ (r >>> 14)) >>> 0) / 4294967296, t];
}

// ---------------------------------------------------------------- one selectgo

export interface Scan { c: Cid; ready: boolean }
export interface SelectResult {
  pollorder: Cid[];
  lockorder: Cid[];
  /** Pass 1: the cases looked at, in poll order, up to the first ready one. */
  scanned: Scan[];
  /** The chosen case, "default", or null when the select must park. */
  winner: Winner | null;
  seed: number;
}

export const isReady = (s: CState) => s === "ready" || s === "closed";
export const lockOrder = (cs: Cid[]) => [...cs].sort((a, b) => (ADDR[a] < ADDR[b] ? -1 : 1));

/** One select over `chans`, cases in source order `order`. Mirrors selectgo's pass 1. */
export function selectOnce(chans: Record<Cid, CState>, order: Cid[], hasDefault: boolean, seed: number): SelectResult {
  const po: Cid[] = [];
  let s = seed;
  for (const c of order) {
    if (chans[c] === "nil") continue; // nil cases are left out of both orders
    const [r, next] = rand(s);
    s = next;
    const j = Math.floor(r * (po.length + 1)); // cheaprandn(norder + 1)
    po.push(po[j]);
    po[j] = c;
  }
  const scanned: Scan[] = [];
  let winner: Winner | null = null;
  for (const c of po) {
    const ready = isReady(chans[c]);
    scanned.push({ c, ready });
    if (ready) { winner = c; break; }
  }
  if (winner === null && hasDefault) winner = "default";
  return { pollorder: po, lockorder: lockOrder(po), scanned, winner, seed: s };
}

// ---------------------------------------------------------------- playground state

export type Guess = "all" | "half" | "few";
export const ANSWER: Guess = "half";

export type ChallengeId = "noPriority" | "spin" | "nilFix" | "defaultSpin" | "wake";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "noPriority", text: "Cancel ctx while jobs still has work, and run 1,000×. Find a shutdown that handled 3 or more pushes after cancel." },
  { id: "spin", text: "In the naive code, close jobs (everything else idle) and run 1,000×. Count the selects spent on the zero value." },
  { id: "nilFix", text: "Switch to the fixed code with jobs still closed. The worker sets jobs = nil once, then parks instead of spinning." },
  { id: "defaultSpin", text: "Add a default case with nothing ready and run 1,000×." },
  { id: "wake", text: "Run once with nothing ready so the select parks, then make one channel ready to wake it." },
];

export type TraceKind = "case" | "default" | "park" | "forever" | "wake" | "check";
export interface Trace {
  kind: TraceKind;
  sel: SelectResult | null;
  winner: Cid | null;
  /** For a wake: the sudogs removed from the other channels in pass 3. */
  dequeued: Cid[];
  /** What the case body did. */
  effect: Effect | null;
}

export type Effect = "push" | "zero" | "nilled" | "flush" | "return" | "spin";

export interface Batch {
  code: Code;
  hasDefault: boolean;
  config: Record<Cid, CState>;
  selects: number;
  wins: Record<Winner, number>;
  /** Fixed code only: loop-top ctx.Err() checks that returned before any select. */
  checks: number;
  pushes: number;
  zeros: number;
  spins: number;
  flushes: number;
  nilled: number;
  /** The select number that parked, or null if the loop never parked. */
  parkedAt: number | null;
  /** Parked with no channel at all: blocks forever. */
  forever: boolean;
  shutdowns: number;
  /** Pushes handled between cancel and return, one entry per shutdown. */
  afterCancel: number[];
}

export interface Ev { id: number; ok: boolean; path: string[]; text: string }

export interface State {
  config: Record<Cid, CState>;
  hasDefault: boolean;
  code: Code;
  doneLast: boolean;
  /** Channels the fixed code has set to nil after seeing them closed. */
  nilled: Cid[];
  status: "running" | "parked" | "returned";
  parkedOn: Cid[];
  trace: Trace | null;
  batch: Batch | null;
  seed: number;
  guess: Guess | null;
  interval: number;
  log: Ev[];
  nextId: number;
  done: ChallengeId[];
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; c: Cid; v: CState }
  | { type: "setDefault"; on: boolean }
  | { type: "setCode"; code: Code }
  | { type: "setOrder"; doneLast: boolean }
  | { type: "once" }
  | { type: "batch" }
  | { type: "interval"; ms: number }
  | { type: "reset" };

export const SEED = 0x5e1ec7;
export const INTERVALS = [300, 600, 900, 1400] as const;

export const initConfig = (): Record<Cid, CState> => ({ done: "closed", jobs: "ready", retries: "idle", tick: "idle" });

export function init(): State {
  return {
    config: initConfig(), hasDefault: false, code: "naive", doneLast: false, nilled: [],
    status: "running", parkedOn: [], trace: null, batch: null, seed: SEED, guess: null,
    interval: 300, log: [], nextId: 1, done: [],
  };
}

export const caseOrder = (doneLast: boolean): Cid[] => (doneLast ? ["jobs", "retries", "tick", "done"] : ["done", "jobs", "retries", "tick"]);

export function effective(st: Pick<State, "config" | "nilled">): Record<Cid, CState> {
  const e = { ...st.config };
  for (const c of st.nilled) e[c] = "nil";
  return e;
}

const NAME: Record<Cid, string> = { done: "ctx.Done()", jobs: "jobs", retries: "retries", tick: "the flush timer" };

/** What the case body does for a chosen case, given the code and the channel's state. */
export function bodyEffect(c: Cid, s: CState, code: Code): Effect {
  if (c === "done") return "return";
  if (c === "tick") return "flush";
  if (s === "closed") return code === "fixed" ? "nilled" : "zero";
  return "push";
}

function effectText(c: Cid, e: Effect): string {
  switch (e) {
    case "return": return "ctx.Done() is closed, so the worker flushes and returns.";
    case "flush": return "The flush timer fired: the batch is sent.";
    case "push": return `Received a push from ${c} and added it to the batch.`;
    case "zero": return `${c} is closed, so the receive returned the zero Push at once. The naive code adds an empty push and loops straight back.`;
    case "nilled": return `${c} is closed: ok == false, so the fixed code sets ${c} = nil. Later selects leave this case out.`;
    case "spin": return "Nothing was ready, so default ran. The loop goes straight round again.";
  }
}

function log(st: State, ok: boolean, path: string[], text: string): Pick<State, "log" | "nextId"> {
  return { log: [{ id: st.nextId, ok, path, text }, ...st.log].slice(0, 6), nextId: st.nextId + 1 };
}

const met = (st: State, id: ChallengeId, ok: boolean): ChallengeId[] => (ok && !st.done.includes(id) ? [...st.done, id] : st.done);

/** Apply a chosen case's body to the worker state. */
function applyWinner(st: State, c: Cid, chans: Record<Cid, CState>): Pick<State, "nilled" | "status"> & { effect: Effect } {
  const effect = bodyEffect(c, chans[c], st.code);
  if (effect === "return") return { nilled: [], status: "returned", effect };
  if (effect === "nilled") return { nilled: [...st.nilled, c], status: "running", effect };
  return { nilled: st.nilled, status: "running", effect };
}

// ---------------------------------------------------------------- 1,000 selects

/**
 * Run the worker loop for BATCH selects from a fresh start. Ready channels stay ready (a steady
 * supply), idle ones stay idle, closed ones stay closed. When the worker returns, a new one
 * starts with the same settings, so a cancelled ctx gives many measured shutdowns.
 */
export function runBatch(config: Record<Cid, CState>, code: Code, hasDefault: boolean, doneLast: boolean, seed: number): { batch: Batch; seed: number } {
  const b: Batch = {
    code, hasDefault, config: { ...config }, selects: 0,
    wins: { done: 0, jobs: 0, retries: 0, tick: 0, default: 0 }, checks: 0,
    pushes: 0, zeros: 0, spins: 0, flushes: 0, nilled: 0, parkedAt: null, forever: false,
    shutdowns: 0, afterCancel: [],
  };
  const order = caseOrder(doneLast);
  let nilled: Cid[] = [];
  let since = 0;
  let s = seed;
  let iterations = 0;
  while (iterations < BATCH) {
    iterations++;
    const chans = effective({ config, nilled });
    if (code === "fixed" && chans.done === "closed") {
      // `if ctx.Err() != nil { return }` at the top of the loop
      b.checks++; b.shutdowns++; b.afterCancel.push(since);
      nilled = []; since = 0;
      continue;
    }
    const r = selectOnce(chans, order, hasDefault, s);
    s = r.seed;
    b.selects++;
    if (r.winner === null) {
      b.parkedAt = b.selects;
      b.forever = r.pollorder.length === 0;
      break;
    }
    b.wins[r.winner]++;
    if (r.winner === "default") { b.spins++; continue; }
    const e = bodyEffect(r.winner, chans[r.winner], code);
    if (e === "return") { b.shutdowns++; b.afterCancel.push(since); nilled = []; since = 0; }
    else if (e === "push") { b.pushes++; since++; }
    else if (e === "zero") b.zeros++;
    else if (e === "nilled") { b.nilled++; nilled = [...nilled, r.winner]; }
    else if (e === "flush") b.flushes++;
  }
  return { batch: b, seed: s };
}

export const avg = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);
export const max = (xs: number[]) => xs.reduce((a, x) => Math.max(a, x), 0);
/** Share of selects that did no useful work: zero values from a closed channel and default spins. */
export const wasted = (b: Batch) => (b.selects ? (b.zeros + b.spins) / b.selects : 0);

// ---------------------------------------------------------------- step

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "guess":
      return st.batch ? st : { ...st, guess: a.guess };
    case "interval":
      return { ...st, interval: a.ms };
    case "setDefault":
      return { ...st, hasDefault: a.on };
    case "setOrder":
      return { ...st, doneLast: a.doneLast };
    case "setCode":
      return { ...st, code: a.code, nilled: [], status: "running", parkedOn: [], trace: null };
    case "set": {
      if (!ALLOWED[a.c].includes(a.v)) return st;
      const config = { ...st.config, [a.c]: a.v };
      if (st.status !== "parked") {
        return { ...st, config, nilled: st.nilled.filter((c) => c !== a.c), status: st.status === "returned" ? "running" : st.status };
      }
      // A parked select is waiting with one sudog on each channel it captured.
      if (!st.parkedOn.includes(a.c)) {
        return {
          ...st, config,
          ...log(st, false, ["parked", a.c, "no sudog"], `The parked select captured its channels when it started, and ${a.c} was nil then. Nobody wakes it; the next select will see the change.`),
        };
      }
      if (!isReady(a.v)) {
        return { ...st, config, ...log(st, false, ["parked", a.c], `The select is still parked. Changing the variable now does not touch the sudog already queued on ${a.c}'s channel.`) };
      }
      // Wake: the operation on a.c dequeues our sudog, wins the selectDone CAS, and readies us.
      const chans = { ...effective(st), [a.c]: a.v };
      const w = applyWinner(st, a.c, chans);
      const dequeued = st.parkedOn.filter((c) => c !== a.c);
      const trace: Trace = { kind: "wake", sel: null, winner: a.c, dequeued, effect: w.effect };
      const how = a.v === "closed" ? `close(${a.c}) woke every waiter on it` : `a value arrived on ${a.c}`;
      return {
        ...st, config, nilled: w.nilled, status: w.status, parkedOn: [], trace,
        done: met(st, "wake", true),
        ...log(st, true, ["park", a.c, "CAS selectDone", "pass 3"],
          `Woken: ${how}. That operation won the selectDone race, so this case is the one. Back in selectgo the worker locks all ${st.parkedOn.length} channels again and removes its ${dequeued.length} other sudog${dequeued.length === 1 ? "" : "s"}. ${effectText(a.c, w.effect)}`),
      };
    }
    case "once": {
      if (st.status === "parked") return st;
      const base: State = st.status === "returned" ? { ...st, nilled: [], status: "running" } : st;
      const chans = effective(base);
      if (base.code === "fixed" && chans.done === "closed") {
        const trace: Trace = { kind: "check", sel: null, winner: "done", dequeued: [], effect: "return" };
        return { ...base, status: "returned", trace, ...log(base, true, ["ctx.Err()", "return"], "ctx.Err() is non-nil at the top of the loop, so the worker returns before it reaches select. No push is handled after cancel.") };
      }
      const r = selectOnce(chans, caseOrder(base.doneLast), base.hasDefault, base.seed);
      const path = ["shuffle", "lock", ...r.scanned.map((x) => `${x.c}${x.ready ? " ✓" : ""}`)];
      if (r.winner === null) {
        if (r.pollorder.length === 0) {
          const trace: Trace = { kind: "forever", sel: r, winner: null, dequeued: [], effect: null };
          return { ...base, seed: r.seed, status: "parked", parkedOn: [], trace, ...log(base, false, ["no channels", "park"], "Every case is nil and there is no default. The select parks on no channel at all, so nothing can ever wake it.") };
        }
        const trace: Trace = { kind: "park", sel: r, winner: null, dequeued: [], effect: null };
        return {
          ...base, seed: r.seed, status: "parked", parkedOn: r.lockorder, trace,
          ...log(base, true, [...path, "sudogs", "park"], `Nothing was ready and there is no default. Pass 2 put one sudog on each of ${r.lockorder.length} channels, in lock order, and parked the worker. It uses no CPU until one of them fires.`),
        };
      }
      if (r.winner === "default") {
        const trace: Trace = { kind: "default", sel: r, winner: null, dequeued: [], effect: "spin" };
        return { ...base, seed: r.seed, trace, ...log(base, false, [...path, "default"], effectText("jobs", "spin")) };
      }
      const w = applyWinner(base, r.winner, chans);
      const trace: Trace = { kind: "case", sel: r, winner: r.winner, dequeued: [], effect: w.effect };
      const ok = w.effect !== "zero";
      const others = r.scanned.length - 1;
      return {
        ...base, seed: r.seed, nilled: w.nilled, status: w.status, trace,
        ...log(base, ok, [...path, NAME[r.winner]], `${others ? `Poll order put ${others} case${others === 1 ? "" : "s"} ahead; ` : ""}${r.winner} was the first ready case in this select's random order. ${effectText(r.winner, w.effect)}`),
      };
    }
    case "batch": {
      const { batch: b, seed } = runBatch(st.config, st.code, st.hasDefault, st.doneLast, st.seed);
      let done = st.done;
      done = met({ ...st, done }, "noPriority", b.code === "naive" && max(b.afterCancel) >= 3);
      done = met({ ...st, done }, "spin", b.code === "naive" && b.zeros >= BATCH / 2);
      done = met({ ...st, done }, "nilFix", b.code === "fixed" && b.config.jobs === "closed" && b.nilled >= 1 && b.zeros === 0);
      done = met({ ...st, done }, "defaultSpin", b.spins >= BATCH / 2);
      const text = b.parkedAt !== null
        ? `The loop parked at select ${b.parkedAt}${b.forever ? " on no channel at all: it will block forever" : ": nothing was ready, so the goroutine sleeps until a channel fires"}.`
        : b.shutdowns > 0
          ? `${b.shutdowns} shutdowns. Pushes handled after cancel: ${avg(b.afterCancel).toFixed(2)} on average, ${max(b.afterCancel)} at worst.`
          : `${b.selects} selects: ${b.pushes} pushes, ${b.flushes} flushes, ${b.zeros + b.spins} did nothing useful.`;
      return { ...st, batch: b, seed, done, nilled: [], status: "running", parkedOn: [], ...log(st, wasted(b) < 0.5, [`${BATCH}×`, "histogram"], text) };
    }
  }
}

// ---------------------------------------------------------------- the flush timer

export interface FlushRun {
  flushes: number;
  timers: number;
  /** Longest time any push sat in the batch before a flush (or until the window ended). */
  maxWaitMs: number;
  /** Pushes still unflushed when the window ended. */
  stranded: number;
}

/**
 * Pushes arrive every `intervalMs`; the batch should flush every 1,000 ms. "ticker" makes one
 * time.Ticker before the loop. "after" puts `case <-time.After(time.Second)` inside the loop,
 * which starts a new one-second timer every time the loop goes round.
 */
export function flushRun(intervalMs: number, kind: "ticker" | "after", windowMs = 10_000, everyMs = 1000): FlushRun {
  const jobs: number[] = [];
  for (let t = intervalMs; t <= windowMs; t += intervalMs) jobs.push(t);
  let flushes = 0;
  let maxWait = 0;
  let pending: number[] = [];
  const flushAt = (t: number) => {
    for (const j of pending) maxWait = Math.max(maxWait, t - j);
    pending = [];
    flushes++;
  };
  if (kind === "ticker") {
    let ji = 0;
    for (let t = everyMs; t <= windowMs; t += everyMs) {
      while (ji < jobs.length && jobs[ji] < t) pending.push(jobs[ji++]);
      flushAt(t);
    }
    while (ji < jobs.length) pending.push(jobs[ji++]);
    const stranded = pending.length;
    for (const j of pending) maxWait = Math.max(maxWait, windowMs - j);
    return { flushes, timers: 1, maxWaitMs: maxWait, stranded };
  }
  let now = 0;
  let ji = 0;
  let timers = 0;
  for (;;) {
    timers++; // time.After(time.Second) evaluated as the select starts
    const deadline = now + everyMs;
    const next = ji < jobs.length ? jobs[ji] : Infinity;
    if (next < deadline) {
      if (next > windowMs) break;
      pending.push(next);
      ji++;
      now = next;
    } else {
      if (deadline > windowMs) break;
      flushAt(deadline);
      now = deadline;
    }
  }
  const stranded = pending.length;
  for (const j of pending) maxWait = Math.max(maxWait, windowMs - j);
  return { flushes, timers, maxWaitMs: maxWait, stranded };
}
