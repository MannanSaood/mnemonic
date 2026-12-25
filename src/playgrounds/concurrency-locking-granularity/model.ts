// A stock service with eight warehouses in one list. The reader puts cuts between them. Everything
// between two cuts shares one lock. Orders come in at random moments, and each holds the lock of
// its warehouse while it writes its journal line.
//
// Purpose. After this, the reader can answer: "Which locks are worth splitting, and what does each
// split cost?" One cut beside the busiest warehouse takes most of the waiting away. The other cuts
// take hardly any, and each one adds an operation that needs several locks in an agreed order.
//
// Plain state + a pure step function, so it can be tested without a browser.

export const N = 8;
export type Traffic = "normal" | "flash";
/** Share of the orders per warehouse, in percent. */
export const SHARE: Record<Traffic, number[]> = {
  normal: [35, 25, 10, 8, 7, 6, 5, 4],
  flash: [80, 5, 4, 3, 2, 2, 2, 2],
};
export const ORDERS_PER_S = 850;
/** Moves of stock between warehouses 2 and 3, half of them in each direction. */
export const MOVES_PER_S = 50;
export const MOVE: [number, number] = [1, 2];
export const RUN_MS = 10_000;
export const HOLDS = [1, 0.2] as const;
export type Hold = (typeof HOLDS)[number];
export type Order = "named" | "agreed";
export type Guess = "two" | "four" | "eight";
export const ANSWER: Guess = "two";
/** "Most of the waiting is gone": less than this part of the one-lock wait is left. */
export const TARGET = 0.2;

/** cuts[i] is a cut between warehouse i and i + 1. Returns the lock number of each warehouse. */
export function lockOf(cuts: boolean[]): number[] {
  const out = [0];
  for (let i = 0; i < N - 1; i++) out.push(out[i] + (cuts[i] ? 1 : 0));
  return out;
}

export interface LockStat { from: number; to: number; busy: number; wait: number }
export interface Run {
  locks: LockStat[];
  /** average wait in ms, over the operations that got in */ wait: number;
  /** operations per second that take two locks */ twoLocks: number;
  /** ms at which two moves blocked each other for good, or null */ stuckAt: number | null;
  /** operations that never got in */ lost: number;
}

interface Op { t: number; need: number[]; got: number; asked: number }

/** Small seeded generator, so that every run of the same settings sees the same traffic. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

interface Arrival { t: number; w: number; to: number | null }
const cache = new Map<Traffic, Arrival[]>();
function arrivals(traffic: Traffic): Arrival[] {
  const hit = cache.get(traffic);
  if (hit) return hit;
  const r = rng(7), out: Arrival[] = [], total = ORDERS_PER_S + MOVES_PER_S;
  let t = 0, back = false;
  for (;;) {
    t += (-Math.log(1 - r()) * 1000) / total;
    const kind = r(), pick = r() * 100;
    if (t >= RUN_MS) break;
    if (kind < MOVES_PER_S / total) {
      out.push({ t, w: MOVE[back ? 1 : 0], to: MOVE[back ? 0 : 1] });
      back = r() < 0.5;
    } else {
      let w = 0, sum = SHARE[traffic][0];
      while (pick >= sum && w < N - 1) sum += SHARE[traffic][++w];
      out.push({ t, w, to: null });
    }
  }
  cache.set(traffic, out);
  return out;
}

const played = new Map<string, Run>();
/** Play 10 seconds. Each lock serves its line in the order of arrival. Runs are remembered, since the same settings always give the same result. */
export function simulate(cuts: boolean[], traffic: Traffic, hold: Hold, order: Order): Run {
  const key = `${cuts.map(Number).join("")}/${traffic}/${hold}/${order}`;
  const known = played.get(key) ?? play(cuts, traffic, hold, order);
  played.set(key, known);
  return known;
}

function play(cuts: boolean[], traffic: Traffic, hold: Hold, order: Order): Run {
  const of = lockOf(cuts), count = of[N - 1] + 1;
  const holder: (Op | null)[] = Array(count).fill(null);
  const queue: Op[][] = Array.from({ length: count }, () => []);
  const since = Array<number>(count).fill(0), busy = Array<number>(count).fill(0);
  const waitSum = Array<number>(count).fill(0), served = Array<number>(count).fill(0);
  const running: { end: number; op: Op }[] = [];
  let sum = 0, done = 0, moves = 0;

  const grant = (l: number, op: Op, t: number) => {
    holder[l] = op;
    since[l] = t;
    waitSum[l] += t - op.asked;
    served[l]++;
    op.got++;
    if (op.got < op.need.length) ask(op, t);
    else { running.push({ end: t + hold, op }); sum += t - op.t; done++; }
  };
  const ask = (op: Op, t: number) => {
    const l = op.need[op.got];
    op.asked = t;
    if (holder[l] === null) grant(l, op, t); else queue[l].push(op);
  };
  const finish = (until: number) => {
    for (;;) {
      let k = -1;
      for (let i = 0; i < running.length; i++) if (k < 0 || running[i].end < running[k].end) k = i;
      if (k < 0 || running[k].end > until) return;
      const { end, op } = running.splice(k, 1)[0];
      for (const l of op.need) { holder[l] = null; busy[l] += end - since[l]; }
      for (const l of op.need) { const next = holder[l] === null ? queue[l].shift() : undefined; if (next) grant(l, next, end); }
    }
  };

  let stuckAt: number | null = null;
  const all = arrivals(traffic);
  for (const a of all) {
    finish(a.t);
    let need = [of[a.w]];
    if (a.to !== null && of[a.to] !== of[a.w]) {
      need = [of[a.w], of[a.to]];
      if (order === "agreed") need.sort((x, y) => x - y);
      moves++;
    }
    ask({ t: a.t, need, got: 0, asked: a.t }, a.t);
    if (stuckAt === null) {
      // Two holders that each wait for the other's lock.
      for (let l = 0; l < count; l++) {
        const h = holder[l];
        if (!h || h.got === h.need.length) continue;
        const other = holder[h.need[h.got]];
        if (other && other !== h && other.got < other.need.length && other.need[other.got] === l) stuckAt = a.t;
      }
    }
  }
  finish(Infinity);
  for (let l = 0; l < count; l++) if (holder[l]) busy[l] += RUN_MS - since[l];
  return {
    locks: Array.from({ length: count }, (_, l) => ({
      from: of.indexOf(l), to: of.lastIndexOf(l), busy: Math.min(1, busy[l] / RUN_MS), wait: served[l] ? waitSum[l] / served[l] : 0,
    })),
    wait: done ? sum / done : 0,
    twoLocks: moves / (RUN_MS / 1000),
    stuckAt,
    lost: all.length - done,
  };
}

/* ---------------- the playground ---------------- */

export interface Settings { cuts: boolean[]; traffic: Traffic; hold: Hold; order: Order }
export interface State extends Settings { guess: Guess | null; touched: boolean; tried: Settings[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "cut"; at: number }
  | { type: "all"; on: boolean }
  | { type: "traffic"; traffic: Traffic }
  | { type: "hold"; hold: Hold }
  | { type: "order"; order: Order }
  | { type: "reset" };

export const NO_CUTS = Array<boolean>(N - 1).fill(false);
export const ALL_CUTS = Array<boolean>(N - 1).fill(true);
export const init = (): State => ({ cuts: NO_CUTS, traffic: "normal", hold: 1, order: "named", guess: null, touched: false, tried: [] });

const same = (a: Settings, b: Settings) => a.traffic === b.traffic && a.hold === b.hold && a.order === b.order && a.cuts.every((c, i) => c === b.cuts[i]);
export const MAX_TRIED = 6;
function note(s: State): State {
  const now: Settings = { cuts: s.cuts, traffic: s.traffic, hold: s.hold, order: s.order };
  return { ...s, touched: true, tried: [now, ...s.tried.filter((t) => !same(t, now))].slice(0, MAX_TRIED) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "cut": return note({ ...s, cuts: s.cuts.map((c, i) => (i === a.at ? !c : c)) });
    case "all": return note({ ...s, cuts: a.on ? ALL_CUTS : NO_CUTS });
    case "traffic": return note({ ...s, traffic: a.traffic });
    case "hold": return note({ ...s, hold: a.hold });
    case "order": return note({ ...s, order: a.order });
    case "reset": return init();
  }
}

export const run = (s: Settings) => simulate(s.cuts, s.traffic, s.hold, s.order);
/** The same traffic with one lock and the slow critical section: what every split is measured against. */
export const oneLock = (t: Traffic) => simulate(NO_CUTS, t, 1, "agreed");
export const count = (cuts: boolean[]) => cuts.filter(Boolean).length + 1;

/** Part of the one-lock wait that is still there. */
export const left = (s: Settings) => run(s).wait / oneLock(s.traffic).wait;
const reached = (s: Settings) => s.traffic === "normal" && s.hold === 1 && run(s).stuckAt === null && left(s) < TARGET;

/** The answer shows once the reader has reached the target, or has tried every lock. */
export const revealed = (s: State) => s.tried.some((t) => reached(t) || count(t.cuts) === N);

export function verdict(s: State): { good: boolean; text: string } {
  const r = run(s), n = r.locks.length, base = oneLock(s.traffic).wait;
  const hot = r.locks.reduce((a, b) => (b.busy > a.busy ? b : a));
  const name = hot.from === hot.to ? `warehouse ${hot.from + 1}` : `warehouses ${hot.from + 1} to ${hot.to + 1}`;
  if (r.stuckAt !== null) {
    return { good: false, text: `Stuck after ${(r.stuckAt / 1000).toFixed(1)} s. A move from 2 to 3 holds lock 2 and wants 3, and a move from 3 to 2 holds 3 and wants 2. ${r.lost.toLocaleString("en-US")} operations never got in.` };
  }
  if (n === 1 && s.hold === 1) return { good: false, text: `Everybody waits for one lock, which is busy ${Math.round(hot.busy * 100)}% of the time. An operation waits ${r.wait.toFixed(1)} ms on average for 1 ms of work.` };
  if (n === 1) return { good: true, text: `Still one lock. Each operation holds it for 0.2 ms, so it is busy ${Math.round(hot.busy * 100)}% of the time and the average wait is ${r.wait.toFixed(2)} ms.` };
  const gone = Math.round((1 - r.wait / base) * 100);
  const good = r.wait / base < TARGET;
  return {
    good,
    text: `${n} locks took away ${gone}% of the waiting. ${good ? "The busiest lock now" : "The busiest lock still"} covers ${name}, busy ${Math.round(hot.busy * 100)}% of the time.${good ? "" : hot.from === hot.to ? " No cut can split one warehouse. Hold its lock for less time." : " Cut where the waiting is."}`,
  };
}
