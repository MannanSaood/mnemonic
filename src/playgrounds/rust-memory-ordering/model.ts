// Ordering bench: three small jobs from a payout service. The reader picks an Ordering for each
// operation and lets the model try every execution, once by the rules that Rust promises and once
// on an x86 processor that runs the lines as written.
//
// Purpose. After this, the reader can answer: "Which Ordering does this line need, and what goes
// wrong with a weaker one?" A flag that announces data needs Release and Acquire, both of them.
// A counter that announces nothing needs neither. Two threads that each write and then look at the
// other need SeqCst. On x86, the first mistake never shows.
//
// By the rules: every variable has a list of all values written so far, and each thread remembers
// how far along each list it has got ("view"). A load may return any value from there on. A Release
// store attaches the writer's view to the value, and an Acquire load that reads it takes that view
// over. SeqCst operations also share one list of how far each variable has got. This covers the outcomes of these three jobs.
// It leaves out executions in which a store takes effect before an earlier load of the same thread,
// which Relaxed also allows.
//
// x86: each core has a store buffer. Its stores reach memory in order and later than its own next
// loads. A SeqCst store and a fetch_add empty the buffer first.

export type Ord = "Relaxed" | "Release" | "Acquire" | "AcqRel" | "SeqCst";
export type Job = "hand" | "count" | "both";
export type Guess = "no" | "yes" | "both";
export const ANSWER: Guess = "yes";
export const JOBS: Job[] = ["hand", "count", "both"];
export const STORE_ORDS: Ord[] = ["Relaxed", "Release", "SeqCst"];
export const LOAD_ORDS: Ord[] = ["Relaxed", "Acquire", "SeqCst"];
export const ADD_ORDS: Ord[] = ["Relaxed", "AcqRel", "SeqCst"];
export const NEW_CENTS = 250;
export const OLD_CENTS = 100;

export interface Pick { store: Ord; load: Ord; add: Ord }
type Op =
  | { k: "store"; loc: string; val: number; ord: Ord }
  | { k: "load"; loc: string; reg: string; ord: Ord }
  | { k: "add"; loc: string; ord: Ord }
  /** Stop the thread unless the register holds this value. */
  | { k: "need"; reg: string; is: number };
interface Program { init: Record<string, number>; threads: [Op[], Op[]]; names: [string, string] }

export function program(job: Job, p: Pick): Program {
  if (job === "hand") return {
    init: { cents: OLD_CENTS, ready: 0 }, names: ["producer", "worker"],
    threads: [
      [{ k: "store", loc: "cents", val: NEW_CENTS, ord: "Relaxed" }, { k: "store", loc: "ready", val: 1, ord: p.store }],
      [{ k: "load", loc: "ready", reg: "r", ord: p.load }, { k: "need", reg: "r", is: 1 }, { k: "load", loc: "cents", reg: "c", ord: "Relaxed" }],
    ],
  };
  if (job === "count") return { init: { paid: 0 }, names: ["worker A", "worker B"], threads: [[{ k: "add", loc: "paid", ord: p.add }], [{ k: "add", loc: "paid", ord: p.add }]] };
  const side = (mine: string, other: string): Op[] => [{ k: "store", loc: mine, val: 1, ord: p.store }, { k: "load", loc: other, reg: "o", ord: p.load }];
  return { init: { busy_a: 0, busy_b: 0 }, names: ["worker A", "worker B"], threads: [side("busy_a", "busy_b"), side("busy_b", "busy_a")] };
}

type View = Record<string, number>;
const join = (a: View, b: View): View => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
};
const acquires = (o: Ord) => o === "Acquire" || o === "AcqRel" || o === "SeqCst";
const releases = (o: Ord) => o === "Release" || o === "AcqRel" || o === "SeqCst";

export interface Line { t: 0 | 1; text: string; stale: boolean }
export interface Outcome { key: string; text: string; bad: boolean; trace: Line[] }
const show = (loc: string, v: number) => (loc === "ready" || loc.startsWith("busy") ? (v ? "true" : "false") : String(v));

function judge(job: Job, regs: [Record<string, number>, Record<string, number>], last: Record<string, number>): Omit<Outcome, "trace"> {
  if (job === "hand") {
    if (regs[1].r !== 1) return { key: "wait", text: "Not ready yet. The worker tries again later.", bad: false };
    const c = regs[1].c;
    return { key: `pay${c}`, text: c === NEW_CENTS ? `Ready, and the worker pays ${c}.` : `Ready, and the worker pays ${c}, the amount of the last payout.`, bad: c !== NEW_CENTS };
  }
  if (job === "count") return { key: `n${last.paid}`, text: `Two payouts, and the counter says ${last.paid}.`, bad: last.paid !== 2 };
  const pays = [regs[0].o === 0, regs[1].o === 0];
  const n = pays.filter(Boolean).length;
  return n === 2 ? { key: "two", text: "Both see the other as idle, and the customer is paid twice.", bad: true }
    : n === 1 ? { key: pays[0] ? "a" : "b", text: `Only worker ${pays[0] ? "A" : "B"} pays.`, bad: false }
      : { key: "none", text: "Each sees the other, and neither pays. They try again.", bad: false };
}

const collect = () => {
  const found = new Map<string, Outcome>();
  return { found, add: (o: Omit<Outcome, "trace">, trace: Line[]) => {
    const old = found.get(o.key);
    // Of several executions with the same result, keep the one with the fewest switches.
    const turns = (x: Line[]) => x.filter((l, i) => i > 0 && x[i - 1].t !== l.t).length;
    if (!old || turns(trace) < turns(old.trace)) found.set(o.key, { ...o, trace });
  } };
};
const sorted = (m: Map<string, Outcome>) => [...m.values()].sort((a, b) => Number(a.bad) - Number(b.bad) || a.key.localeCompare(b.key));

/** Every outcome that the language allows. */
export function byTheRules(job: Job, p: Pick): Outcome[] {
  const prog = program(job, p);
  const { found, add } = collect();
  interface M { val: number; view: View }
  interface S { mem: Record<string, M[]>; pc: [number, number]; regs: [Record<string, number>, Record<string, number>]; view: [View, View]; sc: View; trace: Line[] }
  const put = <T,>(pair: [T, T], t: 0 | 1, v: T): [T, T] => (t === 0 ? [v, pair[1]] : [pair[0], v]);
  const go = (s: S) => {
    let moved = false;
    for (const t of [0, 1] as const) {
      const op = prog.threads[t][s.pc[t]];
      if (!op) continue;
      moved = true;
      const next = (pc: number): S => ({ ...s, pc: put(s.pc, t, pc) });
      if (op.k === "need") { go(next(s.regs[t][op.reg] === op.is ? s.pc[t] + 1 : prog.threads[t].length)); continue; }
      const list = s.mem[op.loc];
      const start = op.ord === "SeqCst" ? join(s.view[t], { [op.loc]: s.sc[op.loc] ?? 0 }) : s.view[t];
      const commit = (view: View, line: Line, extra: Partial<S>) => go({ ...next(s.pc[t] + 1), view: put(s.view, t, view), sc: op.ord === "SeqCst" ? join(s.sc, { [op.loc]: view[op.loc] }) : s.sc, trace: [...s.trace, line], ...extra });
      if (op.k === "load") {
        for (let ts = start[op.loc] ?? 0; ts < list.length; ts++) {
          const view = join(join(start, { [op.loc]: ts }), acquires(op.ord) ? list[ts].view : {});
          const stale = ts < list.length - 1;
          commit(view, { t, stale, text: `${op.loc}.load(${op.ord}) gives ${show(op.loc, list[ts].val)}${stale ? `, although ${show(op.loc, list[list.length - 1].val)} is written` : ""}` }, { regs: put(s.regs, t, { ...s.regs[t], [op.reg]: list[ts].val }) });
        }
        continue;
      }
      const ts = list.length;
      const prev = list[ts - 1];
      const own: View = { [op.loc]: ts };
      const seen = op.k === "add" && acquires(op.ord) ? join(start, prev.view) : start;
      const view = join(seen, own);
      const val = op.k === "add" ? prev.val + 1 : op.val;
      // A fetch_add passes on what the value it changed was carrying.
      const carried = join(releases(op.ord) ? view : own, op.k === "add" ? prev.view : {});
      const text = op.k === "add" ? `${op.loc}.fetch_add(1, ${op.ord}) makes it ${val}` : `${op.loc}.store(${show(op.loc, val)}, ${op.ord})`;
      commit(view, { t, stale: false, text }, { mem: { ...s.mem, [op.loc]: [...list, { val, view: carried }] } });
    }
    if (!moved) add(judge(job, s.regs, Object.fromEntries(Object.entries(s.mem).map(([k, l]) => [k, l[l.length - 1].val]))), s.trace);
  };
  go({ mem: Object.fromEntries(Object.entries(prog.init).map(([k, val]) => [k, [{ val, view: {} }]])), pc: [0, 0], regs: [{}, {}], view: [{}, {}], sc: {}, trace: [] });
  return sorted(found);
}

/** Every outcome on an x86 processor, if the compiler leaves the lines in order. */
export function onX86(job: Job, p: Pick): Outcome[] {
  const prog = program(job, p);
  const { found, add } = collect();
  interface B { loc: string; val: number }
  interface S { mem: Record<string, number>; buf: [B[], B[]]; pc: [number, number]; regs: [Record<string, number>, Record<string, number>] }
  const go = (s: S) => {
    let moved = false;
    for (const t of [0, 1] as const) {
      const copy = (): S => structuredClone(s);
      if (s.buf[t].length) { moved = true; const n = copy(); const b = n.buf[t].shift()!; n.mem[b.loc] = b.val; go(n); }
      const op = prog.threads[t][s.pc[t]];
      if (!op) continue;
      const n = copy();
      if (op.k === "need") { n.pc[t] = s.regs[t][op.reg] === op.is ? s.pc[t] + 1 : prog.threads[t].length; moved = true; go(n); continue; }
      const drains = op.k === "add" || (op.k === "store" && op.ord === "SeqCst");
      if (drains && s.buf[t].length) continue;
      moved = true;
      n.pc[t]++;
      if (op.k === "load") n.regs[t][op.reg] = s.buf[t].findLast((b) => b.loc === op.loc)?.val ?? s.mem[op.loc];
      else if (op.k === "add") n.mem[op.loc]++;
      else if (drains) n.mem[op.loc] = op.val;
      else n.buf[t].push({ loc: op.loc, val: op.val });
      go(n);
    }
    if (!moved) add(judge(job, s.regs, s.mem), []);
  };
  go({ mem: { ...prog.init }, buf: [[], []], pc: [0, 0], regs: [{}, {}] });
  return sorted(found);
}

const ladder = (which: keyof Pick) => (which === "store" ? STORE_ORDS : which === "load" ? LOAD_ORDS : ADD_ORDS);
export const knobs = (job: Job): (keyof Pick)[] => (job === "count" ? ["add"] : ["store", "load"]);
const wrong = (os: Outcome[]) => os.some((o) => o.bad);
export type Verdict = "wrong" | "right" | "more";
/** wrong: a bad outcome is allowed. more: right, and one of the orderings could be weaker. */
export function verdict(job: Job, p: Pick): Verdict {
  if (wrong(byTheRules(job, p))) return "wrong";
  const weaker = knobs(job).some((k) => { const i = ladder(k).indexOf(p[k]); return i > 0 && !wrong(byTheRules(job, { ...p, [k]: ladder(k)[i - 1] })); });
  return weaker ? "more" : "right";
}

/** The instructions that rustc 1.90 with -O made of these operations, for a bool flag and a u64 counter. */
export const instructions = (job: Job, p: Pick): { arm: string; x86: string } =>
  job === "count"
    ? { arm: p.add === "Relaxed" ? "ldxr, stxr" : "ldaxr, stlxr", x86: "lock inc" }
    : { arm: `${p.store === "Relaxed" ? "strb" : "stlrb"}, ${p.load === "Relaxed" ? "ldrb" : "ldarb"}`, x86: `${p.store === "SeqCst" ? "xchgb" : "movb"}, movzbl` };

export interface Row { id: string; job: Job; pick: Pick; verdict: Verdict; x86Bad: boolean }
export interface State { job: Job; picks: Record<Job, Pick>; ran: boolean; rows: Row[]; runs: number; guess: Guess | null; revealed: boolean; done: string[] }
export type Action = { type: "guess"; guess: Guess } | { type: "job"; job: Job } | { type: "set"; knob: keyof Pick; ord: Ord } | { type: "run" } | { type: "reset" };

export const CHALLENGES = [
  { id: "half", text: "Hand over with only one of Release and Acquire, and see a wrong amount." },
  { id: "pair", text: "Find the weakest hand-over that is always right." },
  { id: "free", text: "Show that the counter is right with Relaxed." },
  { id: "twice", text: "Pay a customer twice in spite of Release and Acquire." },
  { id: "one", text: "Make sure that two workers never both pay." },
];

const start = (): Pick => ({ store: "Relaxed", load: "Relaxed", add: "Relaxed" });
export const init = (): State => ({
  job: "hand", picks: { hand: { ...start(), store: "Release" }, count: { ...start(), add: "SeqCst" }, both: { ...start(), store: "Release", load: "Acquire" } },
  ran: false, rows: [], runs: 0, guess: null, revealed: false, done: [],
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "job": return { ...s, job: a.job, ran: false };
    case "set": return { ...s, picks: { ...s.picks, [s.job]: { ...s.picks[s.job], [a.knob]: a.ord } }, ran: false };
    case "run": {
      const pick = s.picks[s.job];
      const id = [s.job, ...knobs(s.job).map((k) => pick[k])].join(" ");
      const v = verdict(s.job, pick);
      const row: Row = { id, job: s.job, pick, verdict: v, x86Bad: wrong(onX86(s.job, pick)) };
      const half = s.job === "hand" && releases(pick.store) !== acquires(pick.load);
      const won = [
        half && v === "wrong" && "half",
        s.job === "hand" && v === "right" && "pair",
        s.job === "count" && v === "right" && "free",
        s.job === "both" && v === "wrong" && releases(pick.store) && acquires(pick.load) && "twice",
        s.job === "both" && v !== "wrong" && "one",
      ].filter((x): x is string => !!x);
      return { ...s, ran: true, runs: s.runs + 1, rows: [...s.rows.filter((r) => r.id !== id), row], revealed: s.revealed || half, done: [...new Set([...s.done, ...won])] };
    }
    case "reset": return init();
  }
}
