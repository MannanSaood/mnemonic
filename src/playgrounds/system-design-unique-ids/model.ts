// Unique IDs playground: three order servers, four ways to number an order.
//
// After this, the reader can answer: "Which ID scheme can repeat an ID, which can put orders in
// the wrong order, and what makes each of them do it?"
// Core insight: uniqueness needs something no other machine has. A shared counter gets it by
// asking someone else every time. A random ID gets it from chance and gives up order. A
// time-ordered ID gets it from (clock, machine number, sequence), so it is cheap and sortable
// but only as good as the clock and the machine number.
//
// Every order gets an ID from all four schemes at once. True time moves 1 ms per action.
// The packed layout is tiny here: time, 2 machine bits, 2 sequence bits (4 IDs per ms).

export const MACHINES = ["A", "B", "C"] as const;
export type Machine = (typeof MACHINES)[number];
export const PER_MS = 4;
export const TRIP_MS = 40; // round trip to the shared counter, in this model

export const SCHEMES = ["shared", "local", "random", "time"] as const;
export type Scheme = (typeof SCHEMES)[number];
export const SCHEME_NAME: Record<Scheme, string> = {
  shared: "One shared counter", local: "A counter on each machine", random: "Random", time: "Time + machine + sequence",
};

export interface Order {
  n: number;
  at: number; // true time, ms
  machine: Machine;
  ids: Record<Scheme, number>;
  parts: { t: number; m: number; s: number };
  waited: number; // ms the time scheme had to wait
}

interface Gen { offset: number; last: number; seq: number; count: number }

export interface State {
  now: number;
  orders: Order[];
  gens: Record<Machine, Gen>;
  shared: number;
  /** Refuse to go back: wait until the clock passes the last time used. */
  guard: boolean;
  /** C was started with B's machine number. */
  sameNumber: boolean;
  prediction: string | null;
  /** An order was numbered by a machine whose clock was set back. */
  sawBack: boolean;
}

export type Action =
  | { type: "order"; machine: Machine }
  | { type: "all" }
  | { type: "burst"; machine: Machine }
  | { type: "clock"; machine: Machine; by: number }
  | { type: "guard" }
  | { type: "sameNumber" }
  | { type: "predict"; value: string }
  | { type: "reset" };

/** A fixed scramble stands in for random bits, so runs repeat. 24 bits, distinct for each input. */
export function scramble(n: number): number {
  let x = Math.imul(n, 0x9e3779b1) & 0xffffff;
  x ^= x >>> 12;
  x = Math.imul(x, 0x85ebcb) & 0xffffff;
  return x ^ (x >>> 11);
}

export const pack = (p: { t: number; m: number; s: number }) => (p.t << 4) | (p.m << 2) | p.s;

export const machineNumber = (s: Pick<State, "sameNumber">, m: Machine) =>
  m === "C" && s.sameNumber ? 1 : MACHINES.indexOf(m);

function place(s: State, machine: Machine): State {
  let g = { ...s.gens[machine] }, now = s.now, t = now + g.offset, waited = 0;
  const waitUntil = (target: number) => { const d = target - t; now += d; t += d; waited += d; };

  if (s.guard && t < g.last) waitUntil(g.last);
  if (t === g.last) {
    if (g.seq + 1 === PER_MS) { waitUntil(g.last + 1); g.seq = 0; } else g.seq += 1;
  } else g.seq = 0;
  g = { ...g, last: t, count: g.count + 1 };

  const parts = { t, m: machineNumber(s, machine), s: g.seq };
  const n = s.orders.length + 1;
  const order: Order = {
    n, at: now, machine, parts, waited,
    ids: { shared: s.shared + 1, local: g.count, random: scramble(n), time: pack(parts) },
  };
  return {
    ...s, now, shared: s.shared + 1, orders: [...s.orders, order], gens: { ...s.gens, [machine]: g },
    sawBack: s.sawBack || g.offset < 0,
  };
}

const START = 100;
export function init(): State {
  const gen = (): Gen => ({ offset: 0, last: -1, seq: 0, count: 0 });
  let s: State = {
    now: START, orders: [], gens: { A: gen(), B: gen(), C: gen() }, shared: 0,
    guard: false, sameNumber: false, prediction: null, sawBack: false,
  };
  for (const m of ["A", "B", "C", "A"] as const) s = tick(place(s, m));
  return s;
}
const tick = (s: State): State => ({ ...s, now: s.now + 1 });

export const MAX_ORDERS = 40;

export function step(s: State, a: Action): State {
  const full = s.orders.length >= MAX_ORDERS;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction || s.sawBack ? s : { ...s, prediction: a.value };
    case "guard": return { ...s, guard: !s.guard };
    case "sameNumber": return { ...s, sameNumber: !s.sameNumber };
    case "clock": {
      const g = s.gens[a.machine];
      const offset = Math.max(-12, Math.min(12, g.offset + a.by));
      return { ...s, gens: { ...s.gens, [a.machine]: { ...g, offset } } };
    }
    case "order": return full ? s : tick(place(s, a.machine));
    case "all": return full ? s : tick(MACHINES.reduce(place, s));
    case "burst": {
      if (full) return s;
      let x = s;
      for (let i = 0; i < 6; i++) x = place(x, a.machine);
      return tick(x);
    }
  }
}

/** Orders whose ID was already used by an earlier order. */
export function duplicates(orders: Order[], k: Scheme): Set<number> {
  const seen = new Set<number>(), out = new Set<number>();
  for (const o of orders) { if (seen.has(o.ids[k])) out.add(o.n); seen.add(o.ids[k]); }
  return out;
}

/** Orders whose ID sorts before the ID of an order that was placed at an earlier millisecond. */
export function misplaced(orders: Order[], k: Scheme): Set<number> {
  const out = new Set<number>();
  for (const o of orders) if (orders.some((p) => p.at < o.at && p.ids[k] > o.ids[k])) out.add(o.n);
  return out;
}

export const waited = (orders: Order[]) => orders.reduce((n, o) => n + o.waited, 0);
