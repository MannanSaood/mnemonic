// Iterators-and-generators playground: a three-stage pipeline over a 12-row payments file.
//
// Purpose. After this, the reader can answer: "What does a generator hold, when does it do its
// work, and what does a second loop over it see?" A generator runs only when the next stage
// asks, so a chain of them moves one row at a time. It can be walked once: after the last row
// its frame is gone, and a second loop gets nothing, with no error.
//
// The reader can turn any stage into a list, step the loop row by row, and then try to add up
// the failed amounts in three ways. The trace is produced by really running the stages, as
// JavaScript generators or arrays, so the order of work is not scripted.
//
// Simplification, stated in the view: a paused stage drops its row when it is asked for the
// next one. CPython keeps the loop variable until it is rebound, so two rows can briefly overlap.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Stage = "read" | "parse" | "keep";
export const STAGES: Stage[] = ["read", "parse", "keep"];
export type Mode = "gen" | "list";
export type Modes = Record<Stage, Mode>;
export type Lane = Stage | "write";
export const LANES: Lane[] = ["read", "parse", "keep", "write"];
/** The names inspect.getgeneratorstate() uses, plus "list" for a stage that is not a generator. */
export type FrameState = "created" | "running" | "suspended" | "closed" | "list";

export interface Payment { row: number; status: "paid" | "failed"; cents: number }
const p = (row: number, status: Payment["status"], cents: number): Payment => ({ row, status, cents });
export const FILE: Payment[] = [
  p(1, "paid", 4200), p(2, "failed", 1900), p(3, "paid", 8800), p(4, "paid", 2500),
  p(5, "failed", 12000), p(6, "paid", 600), p(7, "failed", 3100), p(8, "paid", 7400),
  p(9, "paid", 5600), p(10, "paid", 990), p(11, "failed", 4500), p(12, "paid", 2000),
];
export const FAILED = FILE.filter((x) => x.status === "failed");
export const TRUE_TOTAL = FAILED.reduce((s, x) => s + x.cents, 0);

export interface Op {
  lane: Lane;
  row: number;
  /** false when the filter drops the row */
  pass: boolean;
  /** rows each stage holds after this operation: a list's contents, or the paused frame's one row */
  holds: Record<Stage, number[]>;
  /** distinct rows in memory after this operation */
  held: number;
  states: Record<Stage, FrameState>;
}

/** Run the first loop (write every failed payment) and record every operation, in order. */
export function trace(modes: Modes): Op[] {
  const ops: Op[] = [];
  const holds: Record<Stage, number[]> = { read: [], parse: [], keep: [] };
  const states = Object.fromEntries(STAGES.map((s) => [s, modes[s] === "list" ? "list" : "created"])) as Record<Stage, FrameState>;
  const record = (lane: Lane, row: number, pass: boolean) => {
    const copy = { read: [...holds.read], parse: [...holds.parse], keep: [...holds.keep] };
    ops.push({ lane, row, pass, holds: copy, held: new Set([...copy.read, ...copy.parse, ...copy.keep]).size, states: { ...states } });
  };
  const passes = (s: Stage, x: Payment) => s !== "keep" || x.status === "failed";

  function* lazy(s: Stage, up: Iterable<Payment>): Generator<Payment> {
    states[s] = "running";
    for (const x of up) {
      const ok = passes(s, x);
      holds[s] = ok ? [x.row] : [];
      record(s, x.row, ok);
      if (!ok) continue;
      states[s] = "suspended";
      yield x;
      states[s] = "running";
      holds[s] = [];
    }
    states[s] = "closed";
  }
  function eager(s: Stage, up: Iterable<Payment>): Payment[] {
    const out: Payment[] = [];
    for (const x of up) {
      const ok = passes(s, x);
      if (ok) { out.push(x); holds[s] = [...holds[s], x.row]; }
      record(s, x.row, ok);
    }
    return out;
  }
  let rows: Iterable<Payment> = FILE;
  for (const s of STAGES) rows = modes[s] === "list" ? eager(s, rows) : lazy(s, rows);
  for (const x of rows) record("write", x.row, true);
  // the loop asked once more and got StopIteration: refresh the last snapshot's states
  const last = ops[ops.length - 1];
  ops[ops.length - 1] = { ...last, states: { ...states } };
  return ops;
}

export interface Summary { peak: number; readsBeforeFirstWrite: number }
export function summary(modes: Modes): Summary {
  const ops = trace(modes);
  const first = ops.findIndex((o) => o.lane === "write");
  return { peak: Math.max(...ops.map((o) => o.held)), readsBeforeFirstWrite: ops.slice(0, first).filter((o) => o.lane === "read").length };
}

/** The same shape with n rows in the file: how many rows sit in memory at the peak. */
export function project(modes: Modes, n: number): number {
  if (modes.read === "list" || modes.parse === "list") return n;
  if (modes.keep === "list") return Math.round((n * FAILED.length) / FILE.length);
  return 1;
}

/* ---------------- the second loop ---------------- */

export type Second = "same" | "fresh" | "tally";
export interface Attempt { key: string; how: Second; modes: Modes; cents: number; right: boolean; fileReads: number; peak: number }

export function attempt(modes: Modes, how: Second): Attempt {
  const reusable = modes.keep === "list";
  const cents = how === "same" && !reusable ? 0 : TRUE_TOTAL;
  return {
    key: `${how}|${STAGES.map((s) => modes[s]).join("|")}`,
    how, modes: { ...modes }, cents, right: cents === TRUE_TOTAL,
    fileReads: how === "fresh" ? 2 : 1,
    peak: summary(modes).peak,
  };
}

export interface Challenge { id: string; text: string; met: (a: Attempt[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "zero", text: "Get a wrong total with no error.", met: (a) => a.some((x) => !x.right) },
  { id: "list", text: "Get the right total from a second loop over the same object. Note the peak.", met: (a) => a.some((x) => x.how === "same" && x.right) },
  { id: "best", text: "Get the right total with one row in memory and one read of the file.", met: (a) => a.some((x) => x.right && x.peak === 1 && x.fileReads === 1) },
];

/* ---------------- state ---------------- */

export type Guess = "right" | "zero" | "error";
export const SIZES = [100_000, 5_000_000, 50_000_000];

export interface State {
  modes: Modes;
  /** operations done so far; ops[cursor - 1] is the latest */
  cursor: number;
  guess: Guess | null;
  attempts: Attempt[];
  size: number;
}

export type Action =
  | { type: "mode"; stage: Stage; mode: Mode }
  | { type: "step" }
  | { type: "next" }
  | { type: "end" }
  | { type: "second"; how: Second }
  | { type: "size"; size: number }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export function init(): State {
  return { modes: { read: "gen", parse: "gen", keep: "gen" }, cursor: 0, guess: null, attempts: [], size: SIZES[1] };
}

export const done = (st: State) => st.cursor >= trace(st.modes).length;
/** Answered once the reader has looped twice over the same generator. */
export const revealed = (st: State) => st.attempts.some((a) => a.how === "same" && !a.right);

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "mode": return st.modes[a.stage] === a.mode ? st : { ...st, modes: { ...st.modes, [a.stage]: a.mode }, cursor: 0 };
    case "step": return done(st) ? st : { ...st, cursor: st.cursor + 1 };
    case "next": {
      const ops = trace(st.modes);
      const i = ops.findIndex((o, j) => j >= st.cursor && o.lane === "write");
      return { ...st, cursor: i < 0 ? ops.length : i + 1 };
    }
    case "end": return { ...st, cursor: trace(st.modes).length };
    case "second": {
      if (!done(st)) return st;
      const r = attempt(st.modes, a.how);
      return { ...st, attempts: [...st.attempts.filter((x) => x.key !== r.key), r] };
    }
    case "size": return { ...st, size: a.size };
    case "guess": return st.guess ? st : { ...st, guess: a.guess };
  }
}
