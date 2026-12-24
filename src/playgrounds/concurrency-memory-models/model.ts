// Reorder lab: a loader thread writes `fee = 290`, then `ready = true`. A checkout thread reads
// ready, and if it is true charges the fee. The reader picks the order in which the four accesses
// take effect, within what the machine and the code allow, and looks for the order that charges 0.
//
// Purpose. After this, the reader can answer: "How can another thread see the flag set and still
// read old data, and what exactly do release and acquire forbid?" Release keeps earlier accesses
// before the flag's write. Acquire keeps later accesses after the flag's read. Each one alone
// leaves one bad order; the pair leaves none.
//
// The model is an order of four accesses to one shared memory. Two accesses of one thread may swap
// unless the machine, the compiler or an ordering forbids it. All 24 orders are enumerated.

export type Op = "1" | "2" | "a" | "b";
export const OPS: Op[] = ["1", "2", "a", "b"];
export const FEE = 290;
export type Machine = "arm" | "x86" | "x86swap";
export type Side = "plain" | "sync";
export interface Setup { machine: Machine; writer: Side; reader: Side }
export type Outcome = "wait" | "right" | "zero";

export const opText = (op: Op, s: Setup): string =>
  op === "1" ? "fee = 290"
    : op === "2" ? (s.writer === "sync" ? "ready.store(true, release)" : "ready = true")
      : op === "a" ? (s.reader === "sync" ? "r = ready.load(acquire)" : "r = ready")
        : "if r: charge(fee)";

export interface Rule { first: Op; then: Op; why: string }

/** The pairs that must take effect in a fixed order under this setup. */
export function rules(s: Setup): Rule[] {
  const out: Rule[] = [];
  if (s.writer === "sync") out.push({ first: "1", then: "2", why: "Release: every write before the flag must be visible before the flag is." });
  else if (s.machine === "x86swap") out.push({ first: "2", then: "1", why: "The compiler emitted the flag's write first, and x86 keeps the order it is given." });
  else if (s.machine === "x86") out.push({ first: "1", then: "2", why: "x86 makes one core's writes visible in the order the instructions ran." });
  if (s.reader === "sync") out.push({ first: "a", then: "b", why: "Acquire: nothing after the flag's read may happen before it." });
  else if (s.machine !== "arm") out.push({ first: "a", then: "b", why: "x86 does not reorder one core's reads with each other." });
  return out;
}

/** Why op cannot take effect yet, or null when it can. */
export function blocked(s: Setup, done: string, op: Op): string | null {
  if (done.includes(op)) return "Already done.";
  return rules(s).find((r) => r.then === op && !done.includes(r.first))?.why ?? null;
}

export const ORDERS: string[] = (() => {
  const out: string[] = [];
  const go = (cur: string) => {
    if (cur.length === OPS.length) { out.push(cur); return; }
    for (const op of OPS) if (!cur.includes(op)) go(cur + op);
  };
  go("");
  return out;
})();

export const allowed = (s: Setup, order: string) => [...order].every((op, i) => blocked(s, order.slice(0, i), op as Op) === null);

export interface Mem { fee: number; ready: boolean; sawReady: boolean | null; sawFee: number | null }

export function memory(order: string): Mem {
  const m: Mem = { fee: 0, ready: false, sawReady: null, sawFee: null };
  for (const op of order) {
    if (op === "1") m.fee = FEE;
    else if (op === "2") m.ready = true;
    else if (op === "a") m.sawReady = m.ready;
    else m.sawFee = m.fee;
  }
  return m;
}

export function outcome(order: string): Outcome {
  const m = memory(order);
  if (!m.sawReady) return "wait";
  return m.sawFee === FEE ? "right" : "zero";
}

export interface Count { possible: number; zero: number }
export function count(s: Setup): Count {
  const possible = ORDERS.filter((o) => allowed(s, o));
  return { possible: possible.length, zero: possible.filter((o) => outcome(o) === "zero").length };
}

/* ---------------- many checkouts ---------------- */

export const RUNS = 100_000;
/** Chance in the model that a pair which may swap does swap. Not a measurement. */
export const P_SWAP = 1 / 200;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Batch extends Setup, Record<Outcome, number> { id: number }

export function simulate(s: Setup, seed: number): Record<Outcome, number> {
  const next = rng(seed);
  const rs = rules(s);
  const pair = (x: Op, y: Op): string => {
    const r = rs.find((q) => (q.first === x && q.then === y) || (q.first === y && q.then === x));
    if (r) return r.first + r.then;
    return next() < P_SWAP ? y + x : x + y;
  };
  const tally: Record<Outcome, number> = { wait: 0, right: 0, zero: 0 };
  for (let i = 0; i < RUNS; i++) {
    let w = pair("1", "2");
    let r = pair("a", "b");
    let order = "";
    while (w || r) {
      // every merge of the two threads is equally likely
      if (next() * (w.length + r.length) < w.length) { order += w[0]; w = w.slice(1); }
      else { order += r[0]; r = r.slice(1); }
    }
    tally[outcome(order)]++;
  }
  return tally;
}

/* ---------------- the playground ---------------- */

export type Guess = "no" | "yes" | "crash";
export const ANSWER: Guess = "yes";

export interface State extends Setup {
  order: string;
  tally: Record<Outcome, number>;
  /** orders the reader has played that charged 0 */
  zeros: string[];
  showAll: boolean;
  batches: Batch[];
  seq: number;
  guess: Guess | null;
  note: string;
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; machine?: Machine; writer?: Side; reader?: Side }
  | { type: "do"; op: Op }
  | { type: "replay"; order: string }
  | { type: "again" }
  | { type: "showAll" }
  | { type: "batch" }
  | { type: "reset" };

const START = "Pick which access takes effect next. The numbers and letters are the order in the source; you are the hardware.";

export function init(): State {
  return {
    machine: "arm", writer: "plain", reader: "plain", order: "", tally: { wait: 0, right: 0, zero: 0 }, zeros: [],
    showAll: false, batches: [], seq: 0, guess: null, note: START,
  };
}

export const revealed = (s: State) => s.zeros.length > 0 || s.showAll || s.batches.some((b) => b.zero > 0);
export const setup = ({ machine, writer, reader }: Setup): Setup => ({ machine, writer, reader });

const SAID: Record<Op, string> = {
  1: "fee = 290 reached shared memory.",
  2: "ready = true reached shared memory.",
  a: "", b: "",
};

const FINAL: Record<Outcome, string> = {
  wait: "The checkout saw ready = false and answered “try again”. Safe.",
  right: "The checkout saw ready = true and charged 290. Right.",
  zero: "The checkout saw ready = true and charged a fee of 0. The flag got there before the data.",
};

function apply(s: State, op: Op): State {
  if (s.order.length === OPS.length) return s;
  const why = blocked(s, s.order, op);
  if (why) return s.order.includes(op) ? s : { ...s, note: why };
  const order = s.order + op;
  const m = memory(order);
  let note = SAID[op];
  if (op === "a") note = `The checkout read ready = ${m.sawReady}.`;
  if (op === "b") note = order.includes("a") ? `The checkout read fee = ${m.sawFee}.` : `The checkout read fee = ${m.sawFee} early, before it looked at ready.`;
  if (order.length < OPS.length) return { ...s, order, note };
  const end = outcome(order);
  return {
    ...s, order, note: FINAL[end], tally: { ...s.tally, [end]: s.tally[end] + 1 },
    zeros: end === "zero" && !s.zeros.includes(order) ? [...s.zeros, order] : s.zeros,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "set": {
      const n = { ...s, machine: a.machine ?? s.machine, writer: a.writer ?? s.writer, reader: a.reader ?? s.reader };
      const rs = rules(n);
      return { ...n, order: "", note: rs.length ? rs.map((r) => r.why).join(" ") : "Nothing holds either thread's two accesses in order." };
    }
    case "do": return apply(s, a.op);
    case "replay": {
      if (!allowed(s, a.order)) {
        const i = [...a.order].findIndex((op, j) => blocked(s, a.order.slice(0, j), op as Op) !== null);
        return { ...s, order: "", note: `${a.order.split("").join(" ")} cannot happen here. ${blocked(s, a.order.slice(0, i), a.order[i] as Op)}` };
      }
      return [...a.order].reduce((n, op) => apply(n, op as Op), { ...s, order: "" });
    }
    case "again": return { ...s, order: "", note: START };
    case "showAll": return { ...s, showAll: true };
    case "batch": {
      const seq = s.seq + 1;
      return { ...s, seq, batches: [...s.batches, { id: seq, ...setup(s), ...simulate(s, seq * 7919) }].slice(-6) };
    }
    case "reset": return init();
  }
}
