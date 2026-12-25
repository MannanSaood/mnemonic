// Atomics playground: a usage meter for an API, shared by two threads.
//
// Purpose. After this, the reader can answer: "Every call here is atomic. Why does the meter still
// lose counts, and which single operation fixes it?" An atomic operation cannot be split, and two
// in a row can: the other thread fits in between. The repair is to say the whole change in one
// operation, or to make the last operation notice that the value has moved.
//
// The reader picks a job and the operations that do it, plays the scheduler, and can count every
// order. The model runs one operation at a time, as the interleaving of whole operations. It says
// nothing about memory ordering, which matters only when a second variable is involved.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Job = "count" | "flush" | "limit" | "max";
export const JOBS: Job[] = ["count", "flush", "limit", "max"];
export type Way = "loadStore" | "fetchAdd" | "casIgnored" | "swap" | "loadSub" | "loadAdd" | "casLoop" | "fetchMax";
export const WAYS: Record<Job, Way[]> = {
  count: ["loadStore", "casIgnored", "fetchAdd"],
  flush: ["loadStore", "swap", "loadSub"],
  limit: ["loadAdd", "casLoop"],
  max: ["loadStore", "fetchMax"],
};
export const WAY_NAME: Record<Way, string> = {
  loadStore: "load, store", fetchAdd: "fetch_add", casIgnored: "compare_exchange, result ignored", swap: "swap", loadSub: "load, fetch_sub",
  loadAdd: "load, fetch_add", casLoop: "compare_exchange, in a loop", fetchMax: "fetch_max",
};
export type Tid = 0 | 1;
export const T_NAME = ["A", "B"];
export const LIMIT = 100;
export const MS = [480, 310];
export const START: Record<Job, number> = { count: 41, flush: 41, limit: 99, max: 120 };
export const VAR: Record<Job, string> = { count: "calls", flush: "calls", limit: "used", max: "slowest" };

/** The lines a thread runs. Each line is one atomic operation. */
export function lines(job: Job, way: Way, t: Tid): string[] {
  if (job === "flush" && t === 0) return ["calls.fetch_add(1)", "calls.fetch_add(1)"];
  switch (way) {
    case "loadStore":
      return job === "count" ? ["n = calls.load()", "calls.store(n + 1)"]
        : job === "flush" ? ["n = calls.load()", "calls.store(0)\nbill n"]
          : [`${MS[t]} > slowest.load() ?`, `slowest.store(${MS[t]})`];
    case "fetchAdd": return ["calls.fetch_add(1)"];
    case "casIgnored": return ["n = calls.load()", "calls.compare_exchange(\n  n, n + 1)"];
    case "swap": return ["n = calls.swap(0)\nbill n"];
    case "loadSub": return ["n = calls.load()", "calls.fetch_sub(n)\nbill n"];
    case "loadAdd": return [`used.load() < ${LIMIT} ?`, "used.fetch_add(1)"];
    case "casLoop": return [`n = used.load()\nn < ${LIMIT} ?`, "used.compare_exchange(\n  n, n + 1)"];
    case "fetchMax": return [`slowest.fetch_max(${MS[t]})`];
  }
}

export interface Thread { pc: number; n: number | null; done: boolean; /** what the thread did in the end */ out: string }
export interface World { v: number; th: [Thread, Thread]; billed: number; admitted: number }
export const world = (job: Job): World => ({
  v: START[job], th: [{ pc: 0, n: null, done: false, out: "" }, { pc: 0, n: null, done: false, out: "" }], billed: 0, admitted: 0,
});
export const over = (w: World) => w.th[0].done && w.th[1].done;

/** Run thread t's next operation. */
export function advance(job: Job, way: Way, from: World, t: Tid): { w: World; text: string } {
  const w: World = { ...from, th: [{ ...from.th[0] }, { ...from.th[1] }] };
  const me = w.th[t];
  const who = T_NAME[t];
  const end = (out: string) => { me.done = true; me.out = out; };
  if (job === "flush" && t === 0) {
    w.v++;
    if (++me.pc === 2) end("2 calls served");
    return { w, text: `${who} added 1: ${w.v}` };
  }
  if (me.pc === 0) {
    switch (way) {
      case "fetchAdd": w.v++; end("counted"); return { w, text: `${who} added 1: ${w.v}` };
      case "swap": w.billed = w.v; w.v = 0; end(`billed ${w.billed}`); return { w, text: `${who} took ${w.billed} and left 0` };
      case "fetchMax": w.v = Math.max(w.v, MS[t]); end("reported"); return { w, text: `${who} kept the larger: ${w.v}` };
    }
    me.n = w.v;
    me.pc = 1;
    if (job === "max" && MS[t] <= w.v) { end("not slower"); return { w, text: `${who} loaded ${me.n}, nothing to do` }; }
    if (job === "limit" && w.v >= LIMIT) { end("refused"); return { w, text: `${who} loaded ${me.n}: full, refused` }; }
    return { w, text: `${who} loaded ${me.n}` };
  }
  const n = me.n!;
  switch (way) {
    case "loadStore":
      w.v = job === "count" ? n + 1 : job === "flush" ? 0 : MS[t];
      if (job === "flush") w.billed = n;
      end(job === "flush" ? `billed ${n}` : job === "count" ? "counted" : "reported");
      return { w, text: `${who} stored ${w.v}` };
    case "loadSub": w.v -= n; w.billed = n; end(`billed ${n}`); return { w, text: `${who} subtracted ${n}: ${w.v}` };
    case "loadAdd": w.v++; w.admitted++; end("let in"); return { w, text: `${who} added 1: ${w.v}` };
    default: // the two ways with compare_exchange
      if (w.v === n) {
        w.v = n + 1;
        if (way === "casLoop") w.admitted++;
        end(way === "casLoop" ? "let in" : "counted");
        return { w, text: `${who} swapped ${n} for ${w.v}` };
      }
      if (way === "casIgnored") { end("not counted"); return { w, text: `${who}'s swap failed: ${w.v}, not ${n}. Ignored` }; }
      me.pc = 0;
      me.n = null;
      return { w, text: `${who}'s swap failed: ${w.v}, not ${n}. Start over` };
  }
}

export function broken(job: Job, w: World): boolean {
  switch (job) {
    case "count": return w.v !== START.count + 2;
    case "flush": return w.billed + w.v !== START.flush + 2;
    case "limit": return w.v > LIMIT || w.v !== START.limit + w.admitted;
    case "max": return w.v !== Math.max(...MS);
  }
}

export function verdict(job: Job, w: World): string {
  switch (job) {
    case "count": return `2 calls were served and the meter went from 41 to ${w.v}.${broken(job, w) ? " One call is missing." : ""}`;
    case "flush": {
      const lost = START.flush + 2 - w.billed - w.v;
      return `43 calls were served. ${w.billed} are billed and ${w.v} are left for the next bill.${lost ? ` ${lost} ${lost === 1 ? "is" : "are"} lost.` : ""}`;
    }
    case "limit": return w.v > LIMIT ? `${w.v} of ${LIMIT} used. Both threads saw a free place, and there was one.` : `${w.v} of ${LIMIT} used. One was let in, and one was refused.`;
    case "max": return broken(job, w) ? `The report says ${w.v} ms. The slowest call took 480.` : "The report says 480 ms, which is right.";
  }
}

export interface Tally { total: number; bad: number; /** a shortest order that goes wrong */ example: Tid[] | null }
export function everyOrder(job: Job, way: Way): Tally {
  const go = (w: World): Tally => {
    if (over(w)) return broken(job, w) ? { total: 1, bad: 1, example: [] } : { total: 1, bad: 0, example: null };
    const out: Tally = { total: 0, bad: 0, example: null };
    for (const t of [0, 1] as Tid[]) {
      if (w.th[t].done) continue;
      const r = go(advance(job, way, w, t).w);
      out.total += r.total;
      out.bad += r.bad;
      if (r.example && (!out.example || r.example.length + 1 < out.example.length)) out.example = [t, ...r.example];
    }
    return out;
  };
  return go(world(job));
}

/* ---------------- the playground ---------------- */

export type Guess = "no" | "yes" | "order";
export const ANSWER: Guess = "yes";
export interface Row { job: Job; way: Way; total: number; bad: number }
export interface State {
  job: Job;
  way: Way;
  w: World;
  trace: { id: number; t: Tid; text: string }[];
  seq: number;
  runs: number;
  badRuns: number;
  rows: Row[];
  guess: Guess | null;
  seenLoss: boolean;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "job"; job: Job }
  | { type: "way"; way: Way }
  | { type: "step"; t: Tid }
  | { type: "again" }
  | { type: "every" }
  | { type: "example" }
  | { type: "reset" };

const fresh = (job: Job, way: Way) => ({ job, way, w: world(job), trace: [] as State["trace"] });
export const init = (): State => ({ ...fresh("count", "loadStore"), seq: 0, runs: 0, badRuns: 0, rows: [], guess: null, seenLoss: false });

function doStep(s: State, t: Tid): State {
  if (s.w.th[t].done) return s;
  const { w, text } = advance(s.job, s.way, s.w, t);
  const n = { ...s, w, seq: s.seq + 1, trace: [...s.trace, { id: s.seq + 1, t, text }] };
  if (!over(w)) return n;
  const bad = broken(s.job, w);
  return { ...n, runs: n.runs + 1, badRuns: n.badRuns + (bad ? 1 : 0), seenLoss: n.seenLoss || bad };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.seenLoss ? s : { ...s, guess: a.guess };
    case "job": return { ...s, ...fresh(a.job, WAYS[a.job][0]) };
    case "way": return WAYS[s.job].includes(a.way) ? { ...s, ...fresh(s.job, a.way) } : s;
    case "step": return doStep(s, a.t);
    case "again": return { ...s, ...fresh(s.job, s.way) };
    case "every": {
      if (s.rows.some((r) => r.job === s.job && r.way === s.way)) return s;
      const { total, bad } = everyOrder(s.job, s.way);
      return { ...s, rows: [...s.rows, { job: s.job, way: s.way, total, bad }], seenLoss: s.seenLoss || bad > 0 };
    }
    case "example": {
      const { example } = everyOrder(s.job, s.way);
      if (!example) return s;
      const n = example.reduce(doStep, { ...s, ...fresh(s.job, s.way) });
      return { ...n, runs: s.runs, badRuns: s.badRuns };
    }
    case "reset": return init();
  }
}
