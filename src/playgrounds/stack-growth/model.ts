// Goroutine stack growth: one goroutine exports a support thread by recursion, and the reader
// drives the call depth while the stack fills, hits the guard and is copied to a bigger one.
//
// Purpose. After this, the reader can answer: "What happens when a goroutine's stack is full,
// and why is that cheap?" The function prologue finds the stack pointer below the guard, the
// runtime allocates a stack twice as big, copies the used part and rewrites every pointer into
// the old stack. Because the size doubles, the bytes copied over a whole run stay below the
// final stack size. The counterfactual (segmented stacks, Go 1.2 and earlier) never copies,
// but a loop that calls across a segment boundary pays a split on every single call.
//
// Facts used (runtime/stack.go, current Go):
// - stackMin = 2048: a new goroutine's stack starts at 2 KB on Linux (Go 1.19+ may start it
//   larger, at the average stack size seen by the last GC; we start at the minimum).
// - stackGuard = 800 (nosplit room) + 128 (StackSmall) = 928 bytes on linux/amd64, normal build.
//   The prologue compares SP - framesize with lo + stackGuard and calls morestack if below.
// - newstack doubles the size, and keeps doubling until the new frame fits above the guard.
// - copystack copies only the used part (hi - SP) and adjusts pointers into the old stack.
// - The limit is 1,000,000,000 bytes on 64-bit (debug.SetMaxStack); past it the program dies with
//   "runtime: goroutine stack exceeds 1000000000-byte limit" and "fatal error: stack overflow".
// - During GC the stack is halved if less than a quarter of it is in use (used counts the
//   800-byte nosplit room too), never below 2 KB.
// Frame sizes are our assumption: 256 B for exportTicket, 160 B per exportThread call, 320 B
// for the writeLine leaf. Real sizes come from the compiler (`go build -gcflags=-S`).
//
// Plain state + a pure step function, so it can be tested without a browser.

export const STACK_MIN = 2048;
export const GUARD = 928;
export const NOSPLIT = 800;
export const MAX_STACK = 1_000_000_000;
export const ROOT_FRAME = 256;
export const LEAF_FRAME = 320;
export const HOT_CALLS = 1000;
/** Deepest call chain we draw frame by frame. The runaway button goes past it analytically. */
export const MAX_DEPTH = 600;
export const FRAME_OPTIONS = [160, 1024] as const;
export type FrameSize = (typeof FRAME_OPTIONS)[number];
export type Mode = "contiguous" | "segmented";
export type Guess = "extend" | "copy" | "crash";

export interface Frame { fn: "exportTicket" | "exportThread" | "writeLine"; size: number; seg: number }
export interface Flash { kind: "grow" | "split" | "shrink" | "free"; from: number; to: number; copied: number; ptrs: number; oldHi: number; newHi: number }
export interface HotRun { mode: Mode; depth: number; frame: number; runtimeCalls: number; copied: number }
export interface Metrics {
  calls: number;
  /** Times the prologue check failed and the runtime had to step in (morestack). */
  morestack: number;
  copies: number;
  bytesCopied: number;
  ptrsAdjusted: number;
  segAllocs: number;
  segFrees: number;
  shrinks: number;
  maxSize: number;
  maxDepth: number;
}

export interface State {
  mode: Mode;
  frameSize: FrameSize;
  frames: Frame[];
  /** Contiguous: the one stack's size and its top address (stacks grow down from hi). */
  size: number;
  hi: number;
  /** Segmented: the size of each linked segment, oldest first. */
  segs: number[];
  /** Sizes of every contiguous stack this goroutine has had, oldest first (for the history row). */
  history: number[];
  nextBase: number;
  m: Metrics;
  flash: Flash | null;
  events: string[];
  hot: HotRun[];
  crashed: string | null;
  guess: Guess | null;
}

export type Action =
  | { type: "call"; n: number }
  | { type: "ret"; n: number }
  | { type: "hot" }
  | { type: "gc" }
  | { type: "runaway" }
  | { type: "mode"; mode: Mode }
  | { type: "frame"; size: FrameSize }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

const BASE = 0xc000040000;
const STRIDE = 0x4000000;

const emptyMetrics = (): Metrics => ({
  calls: 0, morestack: 0, copies: 0, bytesCopied: 0, ptrsAdjusted: 0, segAllocs: 0, segFrees: 0, shrinks: 0, maxSize: STACK_MIN, maxDepth: 0,
});

function fresh(mode: Mode, frameSize: FrameSize, hot: HotRun[], guess: Guess | null): State {
  const hi = BASE + STACK_MIN;
  return {
    mode, frameSize,
    frames: [{ fn: "exportTicket", size: ROOT_FRAME, seg: 0 }],
    size: STACK_MIN, hi, segs: [STACK_MIN], history: [STACK_MIN], nextBase: BASE + STRIDE,
    m: emptyMetrics(), flash: null,
    events: [`exportTicket starts on a fresh ${kb(STACK_MIN)} stack. Its frame holds st, the Stats that every call below gets a pointer to.`],
    hot, crashed: null, guess,
  };
}

export function init(): State {
  return fresh("contiguous", 160, [], null);
}

export const kb = (b: number) =>
  b < 10240 && b % 1024 !== 0 ? `${b.toLocaleString("en-US")} B`
  : b >= 1_000_000_000 ? `${+(b / 1_000_000_000).toFixed(2)} GB`
    : b >= 1048576 ? `${+(b / 1048576).toFixed(b % 1048576 ? 1 : 0)} MB`
      : b >= 1024 ? `${+(b / 1024).toFixed(b % 1024 ? 1 : 0)} KB` : `${b} B`;
export const hex = (n: number) => "0x" + n.toString(16);

export const used = (s: Pick<State, "frames">) => s.frames.reduce((a, f) => a + f.size, 0);
/** exportThread calls on the stack (the depth the reader controls). */
export const depth = (s: Pick<State, "frames">) => s.frames.filter((f) => f.fn === "exportThread").length;
/** Pointers into the stack: every exportThread frame holds st *Stats, which points at exportTicket's frame. */
export const stackPointers = (s: Pick<State, "frames">) => depth(s);
/** Address of st, in exportTicket's frame at the top of the stack. */
export const statsAddr = (s: Pick<State, "hi">) => s.hi - 0x40;
export const segUsed = (s: State, i: number) => s.frames.filter((f) => f.seg === i).reduce((a, f) => a + f.size, 0);

/** The size newstack picks: double, and keep doubling until the frame fits above the guard. */
export function grownSize(size: number, usedBytes: number, frame: number): number {
  let n = size * 2;
  while (n - usedBytes < frame + GUARD) n *= 2;
  return n;
}

type Draft = State;

function clone(s: State): Draft {
  return { ...s, frames: [...s.frames], segs: [...s.segs], history: [...s.history], m: { ...s.m }, events: [...s.events], flash: null };
}

function log(d: Draft, e: string) {
  d.events = [e, ...d.events].slice(0, 30);
}

/** Push one frame, growing or splitting the stack first if the prologue check fails. Returns false on a crash. */
function push(d: Draft, fn: Frame["fn"], size: number, quiet: boolean): boolean {
  d.m.calls++;
  if (d.mode === "contiguous") {
    const u = used(d);
    if (u + size > d.size - GUARD) {
      const to = grownSize(d.size, u, size);
      if (to > MAX_STACK) {
        d.crashed = `runtime: goroutine stack exceeds ${MAX_STACK}-byte limit\nfatal error: stack overflow`;
        return false;
      }
      const ptrs = stackPointers(d);
      const from = d.size;
      const oldHi = d.hi;
      const newHi = d.nextBase + to;
      d.nextBase += STRIDE;
      d.m.morestack++; d.m.copies++; d.m.bytesCopied += u; d.m.ptrsAdjusted += ptrs;
      d.size = to; d.hi = newHi; d.history.push(to);
      d.m.maxSize = Math.max(d.m.maxSize, to);
      d.flash = { kind: "grow", from, to, copied: u, ptrs, oldHi, newHi };
      if (!quiet) log(d, `${fn} needs ${size} B but only ${Math.max(0, from - GUARD - u)} B are left above the guard. morestack: new ${kb(to)} stack, ${kb(u)} copied, ${ptrs} pointer${ptrs === 1 ? "" : "s"} to st rewritten from ${hex(oldHi - 0x40)} to ${hex(newHi - 0x40)}. The old stack is freed.`);
    }
    d.frames.push({ fn, size, seg: 0 });
  } else {
    const cur = d.segs.length - 1;
    const segU = d.frames.filter((f) => f.seg === cur).reduce((a, f) => a + f.size, 0);
    let seg = cur;
    if (segU + size > d.segs[cur] - GUARD) {
      const to = Math.max(STACK_MIN, size + GUARD);
      d.segs.push(to);
      seg = cur + 1;
      d.m.morestack++; d.m.segAllocs++;
      d.flash = { kind: "split", from: d.segs[cur], to, copied: 0, ptrs: 0, oldHi: d.hi, newHi: d.hi };
      if (!quiet) log(d, `${fn} does not fit in segment ${cur + 1}. morestack: allocate segment ${cur + 2} (${kb(to)}) and link it. Nothing is copied.`);
    }
    d.frames.push({ fn, size, seg });
  }
  d.m.maxDepth = Math.max(d.m.maxDepth, depth(d));
  return true;
}

/** Pop one frame. Segmented: leaving a segment frees it (the old runtime's lessstack). */
function pop(d: Draft, quiet: boolean) {
  if (d.frames.length <= 1) return;
  const f = d.frames.pop()!;
  if (d.mode === "segmented" && f.seg > 0 && !d.frames.some((x) => x.seg === f.seg)) {
    d.segs.pop();
    d.m.segFrees++;
    d.flash = { kind: "free", from: 0, to: 0, copied: 0, ptrs: 0, oldHi: d.hi, newHi: d.hi };
    if (!quiet) log(d, `${f.fn} returns across the segment boundary: segment ${f.seg + 1} is unlinked and freed.`);
  }
}

function call(s: State, n: number): State {
  if (s.crashed) return s;
  const d = clone(s);
  const before = { morestack: d.m.morestack };
  for (let i = 0; i < n && depth(d) < MAX_DEPTH; i++) {
    if (!push(d, "exportThread", d.frameSize, false)) break;
  }
  if (d.m.morestack === before.morestack) {
    const left = d.mode === "contiguous" ? d.size - GUARD - used(d) : d.segs[d.segs.length - 1] - GUARD - segUsed(d, d.segs.length - 1);
    log(d, `${n === 1 ? "One reply deeper" : `${n} replies deeper`}: depth ${depth(d)}. The prologue check passed every time; ${Math.max(0, left)} B left above the guard.`);
  }
  return d;
}

function ret(s: State, n: number): State {
  if (s.crashed || s.frames.length <= 1) return s;
  const d = clone(s);
  for (let i = 0; i < n && d.frames.length > 1; i++) pop(d, false);
  if (d.mode === "contiguous") log(d, `Returned to depth ${depth(d)}. The stack stays ${kb(d.size)}: returning never shrinks it, only the GC does.`);
  return d;
}

/** At the current depth, the writeLine leaf is called and returns HOT_CALLS times in a loop. */
function hot(s: State): State {
  if (s.crashed) return s;
  const d = clone(s);
  const before = { morestack: d.m.morestack, copied: d.m.bytesCopied };
  let lastFlash: Flash | null = null;
  for (let i = 0; i < HOT_CALLS; i++) {
    push(d, "writeLine", LEAF_FRAME, true);
    lastFlash = d.flash ?? lastFlash;
    pop(d, true);
  }
  const runtimeCalls = d.m.morestack - before.morestack;
  const copied = d.m.bytesCopied - before.copied;
  d.flash = lastFlash;
  d.hot = [...d.hot, { mode: d.mode, depth: depth(d), frame: d.frameSize, runtimeCalls, copied }].slice(-6);
  log(d, d.mode === "contiguous"
    ? `Hot loop at depth ${depth(d)}: writeLine called ${HOT_CALLS} times. The runtime stepped in ${runtimeCalls} time${runtimeCalls === 1 ? "" : "s"}${runtimeCalls ? ` (one growth, ${kb(copied)} copied), then the bigger stack simply stayed` : ": there was room every time"}.`
    : runtimeCalls
      ? `Hot loop at depth ${depth(d)}: writeLine called ${HOT_CALLS} times and crossed the segment boundary every time: ${runtimeCalls} segment allocations and ${runtimeCalls} frees. This is the hot split.`
      : `Hot loop at depth ${depth(d)}: writeLine fit in the current segment every time, so no splits. Move one or two replies deeper or shallower and try again.`);
  return d;
}

function gc(s: State): State {
  if (s.crashed) return s;
  const d = clone(s);
  if (d.mode === "segmented") {
    log(d, "GC: segments were already freed as calls returned, so there is nothing to shrink.");
    return d;
  }
  const u = used(d);
  const to = d.size / 2;
  if (to < STACK_MIN) {
    log(d, `GC scans the stack. It is already the minimum ${kb(STACK_MIN)}.`);
    return d;
  }
  if (u + NOSPLIT >= d.size / 4) {
    log(d, `GC scans the stack: ${kb(u)} in use (plus ${NOSPLIT} B nosplit room) is not under a quarter of ${kb(d.size)}, so it keeps its size.`);
    return d;
  }
  const ptrs = stackPointers(d);
  const oldHi = d.hi;
  const newHi = d.nextBase + to;
  d.nextBase += STRIDE;
  d.size = to; d.hi = newHi; d.history.push(to);
  d.m.copies++; d.m.bytesCopied += u; d.m.ptrsAdjusted += ptrs; d.m.shrinks++;
  d.flash = { kind: "shrink", from: to * 2, to, copied: u, ptrs, oldHi, newHi };
  log(d, `GC scans the stack: under a quarter is in use, so it is copied into a ${kb(to)} stack (${kb(u)} copied, ${ptrs} pointer${ptrs === 1 ? "" : "s"} rewritten). One halving per GC cycle.`);
  return d;
}

/** Infinite recursion, computed in jumps instead of frame by frame. */
export function runawayResult(s: Pick<State, "frames" | "size" | "frameSize">) {
  let size = s.size, u = used(s), dep = depth(s), copies = 0, copied = 0, ptrs = 0;
  const f = s.frameSize;
  for (;;) {
    const fit = Math.max(0, Math.floor((size - GUARD - u) / f));
    u += fit * f; dep += fit;
    const to = grownSize(size, u, f);
    if (to > MAX_STACK) return { depth: dep, used: u, size, copies, copied, ptrs };
    copies++; copied += u; ptrs += dep; size = to;
  }
}

function runaway(s: State): State {
  if (s.crashed || s.mode !== "contiguous") return s;
  const d = clone(s);
  const r = runawayResult(s);
  d.m.morestack += r.copies + 1; d.m.copies += r.copies; d.m.bytesCopied += r.copied; d.m.ptrsAdjusted += r.ptrs;
  d.m.maxDepth = r.depth; d.m.maxSize = r.size; d.size = r.size;
  for (let x = s.size * 2; x <= r.size; x *= 2) d.history.push(x);
  d.crashed = `runtime: goroutine stack exceeds ${MAX_STACK}-byte limit\nfatal error: stack overflow`;
  log(d, `A reply that quotes itself: exportThread never stops. ${r.copies} more copies took the stack to ${kb(r.size)} at depth ${r.depth.toLocaleString("en-US")}. The next doubling would pass the 1 GB limit, so the program dies.`);
  return d;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "call": return call(s, a.n);
    case "ret": return ret(s, a.n);
    case "hot": return hot(s);
    case "gc": return gc(s);
    case "runaway": return runaway(s);
    case "mode": return a.mode === s.mode ? s : fresh(a.mode, s.frameSize, s.hot, s.guess);
    case "frame": return a.size === s.frameSize ? s : fresh(s.mode, a.size, s.hot, s.guess);
    case "guess": return s.m.copies > 0 || s.crashed ? s : { ...s, guess: a.guess };
  }
}

/** Plays a script of actions from a fresh state. Used by tests. */
export function play(...actions: Action[]): State {
  return actions.reduce(step, init());
}

/**
 * A straight chain of `n` exportThread calls under exportTicket, computed in jumps (the lesson's
 * cost meter uses depth 50,000, far past what we draw).
 */
export function chainCost(n: number, frame: number = 160) {
  let size = STACK_MIN, u = ROOT_FRAME, dep = 0, copies = 0, copied = 0;
  while (dep < n) {
    const fit = Math.min(n - dep, Math.max(0, Math.floor((size - GUARD - u) / frame)));
    u += fit * frame; dep += fit;
    if (dep === n) break;
    const to = grownSize(size, u, frame);
    if (to > MAX_STACK) return { size, used: u, copies, copied, crashed: true };
    copies++; copied += u; size = to;
  }
  return { size, used: u, copies, copied, crashed: false };
}
