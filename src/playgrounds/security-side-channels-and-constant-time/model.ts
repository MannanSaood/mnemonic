// Side-channel playground: a made-up token check that only ever answers yes or no, and a clock.
//
// After this, the reader can answer: the check gives nothing away except yes or no, so how can an
// outsider find the token in under a hundred guesses? (The time it takes is part of the answer. A
// comparison that stops at the first wrong character takes longer the more of the start is right.
// Random delay only means asking more often. Doing the same work every time ends it.)
//
// Everything is simulated: the "server" is a function here and its time is a number, in
// nanoseconds. Plain state + a pure step function.

export type Compare = "early" | "constant";
export type Delay = "none" | "random";

export const SYMBOLS = "0123456789abcdef";
const SECRET = "b7e04d";
export const LEN = SECRET.length;
/** Every token there is, which is what a guesser faces without a clock. */
export const ALL = SYMBOLS.length ** LEN;
const BASE = 2000;
/** Time to look at one more character. */
export const EACH = 100;
/** The random delay is anywhere from nothing to this. */
export const SPREAD = 2000;

/** How many characters the comparison looks at before it answers. */
export function looked(guess: string, compare: Compare): number {
  if (compare === "constant") return LEN;
  for (let i = 0; i < LEN; i++) if (guess[i] !== SECRET[i]) return i + 1;
  return LEN;
}

/** A small seeded generator (mulberry32), so that runs can be repeated. */
function draw(seed: number): [number, number] {
  const next = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, next];
}

export interface Bar { symbol: string; ns: number; yes: boolean }
/** A finished attempt: six characters picked, and what the server said about them. */
export interface Attempt { compare: Compare; delay: Delay; repeat: number; guess: string; yes: boolean; requests: number }

export interface State {
  compare: Compare;
  delay: Delay;
  /** How many times each guess is sent. The times are averaged. */
  repeat: number;
  picked: string;
  bars: Bar[] | null;
  /** Requests sent in this attempt. */
  requests: number;
  seed: number;
  done: Attempt[];
}
export type Action =
  | { type: "compare"; value: Compare }
  | { type: "delay"; value: Delay }
  | { type: "repeat"; value: number }
  | { type: "measure" }
  | { type: "pick"; symbol: string }
  | { type: "back" }
  | { type: "finish" }
  | { type: "restart" }
  | { type: "reset" };

export const init = (): State => ({ compare: "early", delay: "none", repeat: 1, picked: "", bars: null, requests: 0, seed: 7, done: [] });
const fresh = (s: State): State => ({ ...s, picked: "", bars: null, requests: 0 });

/** Send all 16 characters at the next position, each `repeat` times, and average the times. */
function measure(s: State): State {
  if (s.picked.length >= LEN) return s;
  let seed = s.seed;
  const bars = Array.from(SYMBOLS, (symbol) => {
    const guess = (s.picked + symbol).padEnd(LEN, "0");
    let sum = 0;
    for (let i = 0; i < s.repeat; i++) {
      let wait = 0;
      if (s.delay === "random") { const [x, n] = draw(seed); seed = n; wait = x * SPREAD; }
      sum += BASE + EACH * looked(guess, s.compare) + wait;
    }
    return { symbol, ns: sum / s.repeat, yes: guess === SECRET };
  });
  return { ...s, bars, seed, requests: s.requests + SYMBOLS.length * s.repeat };
}

/** The slowest answer, or the one that said yes. Null when all took the same time. */
export function best(bars: Bar[]): string | null {
  const yes = bars.find((b) => b.yes);
  if (yes) return yes.symbol;
  const top = bars.reduce((a, b) => (b.ns > a.ns ? b : a));
  return bars.every((b) => b.ns === top.ns) ? null : top.symbol;
}

function pick(s: State, symbol: string): State {
  if (!s.bars) return s;
  const picked = s.picked + symbol;
  if (picked.length < LEN) return { ...s, picked, bars: null };
  const attempt: Attempt = { compare: s.compare, delay: s.delay, repeat: s.repeat, guess: picked, yes: picked === SECRET, requests: s.requests };
  return { ...s, picked, bars: null, done: [...s.done, attempt] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "compare": return { ...fresh(s), compare: a.value };
    case "delay": return { ...fresh(s), delay: a.value };
    case "repeat": return { ...fresh(s), repeat: a.value };
    case "measure": return measure(s);
    case "pick": return pick(s, a.symbol);
    case "back": return s.picked.length === 0 || s.picked.length === LEN ? s : { ...s, picked: s.picked.slice(0, -1), bars: null };
    case "finish": {
      let t = s.picked.length === LEN ? fresh(s) : s;
      while (t.picked.length < LEN) {
        t = t.bars ? t : measure(t);
        t = pick(t, best(t.bars!) ?? SYMBOLS[0]);
      }
      return t;
    }
    case "restart": return fresh(s);
    case "reset": return init();
  }
}

export const goals = (s: State) => ({
  found: s.done.some((d) => d.yes && d.compare === "early" && d.delay === "none"),
  hidden: s.done.some((d) => !d.yes && d.compare === "early" && d.delay === "random"),
  averaged: s.done.some((d) => d.yes && d.compare === "early" && d.delay === "random"),
  constant: s.done.some((d) => !d.yes && d.compare === "constant"),
});
