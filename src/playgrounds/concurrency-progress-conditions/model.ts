// Four threads add their request's time to one total. The reader steps them, stops one of them
// in the middle, lets the others run, and then lets the scheduler work against thread A.
//
// Purpose. After this, the reader can answer: "One thread is paused. Who else is stuck?" With a
// lock, everybody may be. Lock-free means that somebody always finishes, and wait-free means that
// everybody who keeps running does, in a limited number of steps. None of that is about speed.
//
// Each line is one step of one thread. A thread that waits for the lock uses its step to look again.

export type Design = "lock" | "cas" | "add";
export const DESIGNS: Design[] = ["lock", "cas", "add"];
export const DESIGN_NAMES: Record<Design, string> = { lock: "a lock", cas: "compare-and-swap loop", add: "one atomic add" };
export const PROMISES: Record<Design, string> = { lock: "blocking", cas: "lock-free", add: "wait-free" };
export const LETTERS = ["A", "B", "C", "D"];
export const LINES: Record<Design, string[]> = {
  lock: ["take the lock", "n = total", "total = n + ms", "free the lock"],
  cas: ["n = total", "CAS(total, n, n + ms)"],
  add: ["add(total, ms)"],
};
export const RUN_STEPS = 30;
export const AGAINST = 10;

export interface Thread { pc: number; n: number; done: number; /** steps used in the current operation */ steps: number; stopped: boolean }
export interface World { design: Design; total: number; owner: number | null; t: Thread[] }
export const world = (design: Design): World => ({ design, total: 0, owner: null, t: LETTERS.map(() => ({ pc: 0, n: 0, done: 0, steps: 0, stopped: false })) });

export type Kind = "ok" | "done" | "fail";
export interface Happened { w: World; text: string; kind: Kind }

/** Thread i runs its next line. */
export function advance(from: World, i: number): Happened {
  const w: World = { ...from, t: from.t.map((t) => ({ ...t })) };
  const t = w.t[i], who = LETTERS[i];
  t.steps++;
  const end = () => { t.pc = 0; t.steps = 0; t.done++; };
  if (w.design === "add") { w.total++; end(); return { w, text: `${who} added its time in one step`, kind: "done" }; }
  if (w.design === "cas") {
    if (t.pc === 0) { t.n = w.total; t.pc = 1; return { w, text: `${who} read the total: ${t.n}`, kind: "ok" }; }
    t.pc = 0;
    if (w.total !== t.n) return { w, text: `${who}'s swap failed. It expected ${t.n} and found ${w.total}, so somebody else has finished. ${who} starts again`, kind: "fail" };
    w.total++;
    end();
    return { w, text: `${who}'s swap worked. The total is ${w.total}`, kind: "done" };
  }
  if (t.pc === 0) {
    if (w.owner !== null) return { w, text: `${who} looked at the lock. ${LETTERS[w.owner]} has it, so ${who} waits`, kind: "fail" };
    w.owner = i; t.pc = 1;
    return { w, text: `${who} took the lock`, kind: "ok" };
  }
  if (t.pc === 1) { t.n = w.total; t.pc = 2; return { w, text: `${who} read the total: ${t.n}`, kind: "ok" }; }
  if (t.pc === 2) { w.total = t.n + 1; t.pc = 3; return { w, text: `${who} wrote ${w.total}`, kind: "ok" }; }
  w.owner = null;
  end();
  return { w, text: `${who} freed the lock`, kind: "done" };
}

/** The threads that are not stopped take turns, one step each. */
export function runOthers(from: World, steps = RUN_STEPS): World {
  let w = from;
  const live = w.t.flatMap((t, i) => (t.stopped ? [] : [i]));
  for (let k = 0; k < steps && live.length; k++) w = advance(w, live[k % live.length]).w;
  return w;
}

/**
 * A fresh start in which the scheduler does its worst to A. A gets ten steps, and before each one
 * B runs just long enough to spoil it, if that is possible.
 */
export function against(design: Design): World {
  let w = world(design);
  for (let k = 0; k < AGAINST; k++) {
    if (design === "cas" && w.t[0].pc === 1) { const n = w.t[1].done; while (w.t[1].done === n) w = advance(w, 1).w; }
    if (design === "lock") { while (w.owner !== 1) w = advance(w, 1).w; if (k) { const n = w.t[1].done; while (w.t[1].done === n || w.owner !== 1) w = advance(w, 1).w; } }
    w = advance(w, 0).w;
  }
  return w;
}

/* ---------------- the playground ---------------- */

export type Guess = "no" | "yes";
export const ANSWER: Guess = "yes";
/** What the reader found out about a design. */
export interface Row { others?: number; a?: number; b?: number }
export interface State {
  w: World; guess: Guess | null; seq: number; last: { id: number; text: string; kind: Kind } | null; rows: Partial<Record<Design, Row>>;
}
export type Action =
  | { type: "guess"; guess: Guess } | { type: "design"; design: Design } | { type: "step"; i: number } | { type: "stop"; i: number }
  | { type: "run" } | { type: "against" } | { type: "again" } | { type: "reset" };

export const init = (): State => ({ w: world("lock"), guess: null, seq: 0, last: null, rows: {} });
export const revealed = (s: State) => s.rows.cas?.a !== undefined;
/** A thread that was stopped in the middle of its operation. One atomic add has no middle. */
export const halfway = (w: World) => w.t.findIndex((t) => t.stopped && (t.pc > 0 || w.design === "add"));
const count = (w: World, but: number) => w.t.reduce((n, t, i) => n + (i === but ? 0 : t.done), 0);
const put = (s: State, w: World, text: string, kind: Kind, row?: Row): State => ({
  ...s, w, seq: s.seq + 1, last: { id: s.seq + 1, text, kind }, rows: row ? { ...s.rows, [w.design]: { ...s.rows[w.design], ...row } } : s.rows,
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "design": return { ...s, w: world(a.design), last: null };
    case "again": return { ...s, w: world(s.w.design), last: null };
    case "step": {
      if (s.w.t[a.i].stopped) return s;
      const h = advance(s.w, a.i);
      return put(s, h.w, h.text, h.kind);
    }
    case "stop": {
      const t = s.w.t[a.i], w = { ...s.w, t: s.w.t.map((x, i) => (i === a.i ? { ...x, stopped: !x.stopped } : x)) };
      const where = s.w.owner === a.i ? "while it holds the lock" : t.pc > 0 ? "in the middle of its operation" : "between two operations";
      return put(s, w, t.stopped ? `${LETTERS[a.i]} runs again` : `${LETTERS[a.i]} is stopped ${where}`, "ok");
    }
    case "run": {
      const who = halfway(s.w), w = runOthers(s.w);
      if (w === s.w) return put(s, w, "Every thread is stopped", "fail");
      const n = count(w, -1) - count(s.w, -1), live = w.t.filter((t) => !t.stopped).length;
      const stuck = n === 0;
      const text = stuck ? `${live} threads used ${RUN_STEPS} steps and finished nothing. They all wait for ${LETTERS[w.owner ?? 0]}, which has the lock and does not run`
        : `${live} threads used ${RUN_STEPS} steps and finished ${n} operations`;
      return put(s, w, text, stuck ? "fail" : "done", who >= 0 ? { others: n } : undefined);
    }
    case "against": {
      const w = against(s.w.design), x = w.t[0].done, b = w.t[1].done;
      const text = x === 0 ? `A got ${AGAINST} steps and finished nothing. B finished ${b} operations in the meantime` : `A got ${AGAINST} steps and finished ${x} operations. The scheduler found no way to spoil a single step`;
      return put(s, w, text, x === 0 ? "fail" : "done", { a: x, b });
    }
    case "reset": return init();
  }
}
