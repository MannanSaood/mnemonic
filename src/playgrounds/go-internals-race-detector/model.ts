// Clock keeper: a request handler and a flusher share two counters and a mutex. The reader decides
// which goroutine moves next and whether the request fails. A small race detector watches.
//
// Purpose. After this, the reader can answer: "The race job is green. What do I know?" Only that
// the accesses of that run were ordered. One bug here shows in some orders and not in others, the
// other only when the failing path runs, and both are reported even when the values are right.
//
// The detector is the happens-before one: a clock per goroutine, a clock on the mutex that Unlock
// writes and Lock reads, and the last accesses to each variable stamped with the clock of the
// goroutine that made them. An access races with an older one if its goroutine's clock has not
// caught up with that stamp and one of the two is a write.

export type Who = 0 | 1;
export const NAMES = ["handler", "flusher"] as const;
export type Var = "hits" | "lastErr";
export type Op = "lock" | "unlock" | "write" | "read";
export interface Line { op: Op; v?: Var; text: string }
export interface Setup {
  /** the request fails, so the error path runs */
  fail: boolean;
  /** hits is touched only under the lock */
  fixHits: boolean;
  /** lastErr is touched only under the lock */
  fixErr: boolean;
}

export function program(s: Setup): [Line[], Line[]] {
  const w = (v: Var): Line => ({ op: "write", v, text: v === "hits" ? "hits++" : "lastErr = err" });
  const r = (v: Var): Line => ({ op: "read", v, text: v === "hits" ? "n := hits" : "e := lastErr" });
  const lock: Line = { op: "lock", text: "mu.Lock()" }, unlock: Line = { op: "unlock", text: "mu.Unlock()" };
  const on = (c: boolean, l: Line) => (c ? [l] : []);
  return [
    [...on(!s.fixHits, w("hits")), lock, ...on(s.fixHits, w("hits")), ...on(s.fail && s.fixErr, w("lastErr")), unlock, ...on(s.fail && !s.fixErr, w("lastErr"))],
    [lock, ...on(s.fixHits, r("hits")), ...on(s.fixErr, r("lastErr")), unlock, ...on(!s.fixHits, r("hits")), ...on(!s.fixErr, r("lastErr"))],
  ];
}

export type Clock = [number, number];
export interface Stamp { who: Who; at: number; write: boolean }
export interface Report { v: Var; second: Who; first: Who; text: string }
export interface Exec {
  pos: [number, number];
  clocks: [Clock, Clock];
  mutex: Clock;
  held: Who | null;
  shadow: Record<Var, Stamp[]>;
  hits: number;
  lastErr: boolean;
  /** what the flusher read */
  read: { hits: number | null; lastErr: boolean | null };
  reports: Report[];
  /** the last thing the detector did */
  note: string;
}

export const start = (): Exec => ({
  pos: [0, 0], clocks: [[1, 0], [0, 1]], mutex: [0, 0], held: null, shadow: { hits: [], lastErr: [] },
  hits: 0, lastErr: false, read: { hits: null, lastErr: null }, reports: [], note: "Nothing has run yet. Each goroutine starts knowing only its own clock.",
});

export const canRun = (s: Setup, e: Exec, who: Who): boolean => {
  const line = program(s)[who][e.pos[who]];
  return line !== undefined && !(line.op === "lock" && e.held !== null);
};
export const done = (s: Setup, e: Exec) => program(s).every((p, i) => e.pos[i] >= p.length);
const max = (a: Clock, b: Clock): Clock => [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const show = (c: Clock) => `${c[0]},${c[1]}`;

/** Runs the next line of one goroutine under the detector. */
export function exec(s: Setup, e: Exec, who: Who): Exec {
  if (!canRun(s, e, who)) return e;
  const line = program(s)[who][e.pos[who]];
  const other = (1 - who) as Who;
  const n: Exec = { ...e, pos: [...e.pos], clocks: [[...e.clocks[0]], [...e.clocks[1]]], shadow: { ...e.shadow }, read: { ...e.read }, reports: [...e.reports] };
  n.pos[who]++;
  const me = n.clocks[who];
  if (line.op === "lock") {
    n.held = who;
    const before = show(me);
    n.clocks[who] = max(me, e.mutex);
    n.note = show(n.clocks[who]) === before ? `The ${NAMES[who]} locked. The mutex had nothing new to tell it.` : `The ${NAMES[who]} locked and copied the mutex's clock. It is now ordered after everything the ${NAMES[other]} did before unlocking.`;
  } else if (line.op === "unlock") {
    n.held = null;
    n.mutex = max(e.mutex, me);
    n.clocks[who][who]++;
    n.note = `The ${NAMES[who]} left its clock on the mutex for whoever locks next, and moved on to ${n.clocks[who][who]}.`;
  } else {
    const v = line.v!;
    const write = line.op === "write";
    const clash = e.shadow[v].find((x) => x.who !== who && (x.write || write) && x.at > me[x.who]);
    if (write) { if (v === "hits") n.hits++; else n.lastErr = true; }
    else if (v === "hits") n.read.hits = e.hits;
    else n.read.lastErr = e.lastErr;
    n.shadow[v] = [...e.shadow[v].filter((x) => x.who !== who), { who, at: me[who], write }];
    if (clash) {
      const verb = (w: boolean, i: Who) => `${w ? "write" : "read"} by the ${NAMES[i]}`;
      n.reports.push({ v, second: who, first: clash.who, text: `DATA RACE on ${v}: ${verb(write, who)}, previous ${verb(clash.write, clash.who)}` });
      n.note = `The ${NAMES[clash.who]} touched ${v} at its time ${clash.at}. The ${NAMES[who]} knows the ${NAMES[clash.who]} only up to ${me[clash.who]}. Unordered, so it is reported.`;
    } else {
      const old = e.shadow[v].find((x) => x.who !== who);
      n.note = old
        ? `The ${NAMES[old.who]} touched ${v} at its time ${old.at}, and the ${NAMES[who]} already knows it up to ${me[old.who]}. Ordered, so nothing is reported.`
        : `First access to ${v} that the detector has seen from either side. It is remembered with the stamp ${me[who]}.`;
    }
  }
  return n;
}

/** Runs one goroutine as far as it can go, then the other. */
export function finish(s: Setup, e: Exec, first: Who): Exec {
  let cur = e;
  while (!done(s, cur)) cur = exec(s, cur, canRun(s, cur, first) ? first : ((1 - first) as Who));
  return cur;
}

export interface Tally { orders: number; reported: number }
/** Every order in which the two goroutines can run. */
export function every(s: Setup): Tally {
  const t: Tally = { orders: 0, reported: 0 };
  const go = (e: Exec) => {
    if (done(s, e)) { t.orders++; if (e.reports.length) t.reported++; return; }
    for (const who of [0, 1] as Who[]) if (canRun(s, e, who)) go(exec(s, e, who));
  };
  go(start());
  return t;
}

/* ---------------- the playground ---------------- */

export type Guess = "none" | "run" | "values";
export const ANSWER: Guess = "run";

export interface Past extends Setup { id: number; order: string; vars: Var[]; hits: number | null }
export interface State extends Setup { exec: Exec; order: string; past: Past[]; tallies: Record<string, Tally>; guess: Guess | null; seq: number }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "step"; who: Who }
  | { type: "finish"; first: Who }
  | { type: "again" }
  | { type: "every" }
  | { type: "set"; fail?: boolean; fixHits?: boolean; fixErr?: boolean }
  | { type: "reset" };

export const init = (): State => ({ fail: false, fixHits: false, fixErr: false, exec: start(), order: "", past: [], tallies: {}, guess: null, seq: 0 });
export const keyOf = (s: Setup) => [s.fail, s.fixHits, s.fixErr].map(Number).join("");
export const setup = ({ fail, fixHits, fixErr }: Setup): Setup => ({ fail, fixHits, fixErr });
export const buggy = (p: Setup) => !p.fixHits || !p.fixErr;
/** A clean run of a program that still has a bug, and a run that was reported. */
export const revealed = (s: State) => s.past.some((p) => p.vars.length === 0 && buggy(p)) && s.past.some((p) => p.vars.length > 0);
export const caught = (s: State): Var[] => (["hits", "lastErr"] as Var[]).filter((v) => s.past.some((p) => p.vars.includes(v)));

function advance(s: State, next: Exec, order: string): State {
  if (!done(s, next)) return { ...s, exec: next, order };
  const seq = s.seq + 1;
  const vars = (["hits", "lastErr"] as Var[]).filter((v) => next.reports.some((r) => r.v === v));
  return { ...s, exec: next, order, seq, past: [...s.past, { id: seq, ...setup(s), order, vars, hits: next.read.hits }].slice(-8) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "step": return canRun(s, s.exec, a.who) ? advance(s, exec(s, s.exec, a.who), s.order + "HF"[a.who]) : s;
    case "finish": {
      const from = done(s, s.exec) ? start() : s.exec;
      let cur = from, order = done(s, s.exec) ? "" : s.order;
      while (!done(s, cur)) {
        const who = canRun(s, cur, a.first) ? a.first : ((1 - a.first) as Who);
        cur = exec(s, cur, who);
        order += "HF"[who];
      }
      return advance(s, cur, order);
    }
    case "again": return { ...s, exec: start(), order: "" };
    case "every": return { ...s, tallies: { ...s.tallies, [keyOf(s)]: every(s) } };
    case "set": return { ...s, fail: a.fail ?? s.fail, fixHits: a.fixHits ?? s.fixHits, fixErr: a.fixErr ?? s.fixErr, exec: start(), order: "" };
    case "reset": return init();
  }
}
