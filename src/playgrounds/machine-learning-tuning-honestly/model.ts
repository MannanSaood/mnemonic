// After this, the reader can answer: why does the best of many settings do worse on new data?
// (Every score is skill plus luck. Picking the highest score also picks the most luck.)
//
// Each "setting" is a model that guesses whether a customer will renew. By default all of them toss
// a coin, so the true share of right answers is 50% for each. A score is a count of simulated tosses.

export const TRIES = [1, 10, 100, 1000] as const;
export type Tries = (typeof TRIES)[number];
export const CASES = [50, 200, 2000] as const;
export type Cases = (typeof CASES)[number];
export const SEALED = 2000;
export const GUESS = 0.5, GOOD = 0.6;

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function score(r: () => number, cases: number, skill: number): number {
  let right = 0;
  for (let i = 0; i < cases; i++) if (r() < skill) right++;
  return right / cases;
}

export interface Round { scores: number[]; winner: number; sealed: number; real: number }
/** Score every setting on the validation cases, take the best, and score that one on the sealed cases. */
export function play(tries: Tries, cases: Cases, oneIsGood: boolean, seed: number): Round {
  const real = oneIsGood ? Math.floor(tries * 0.37) : -1;
  const scores = Array.from({ length: tries }, (_, i) => score(random(seed * 7919 + i * 104729 + cases), cases, i === real ? GOOD : GUESS));
  const winner = scores.reduce((best, v, i) => (v > scores[best] ? i : best), 0);
  return { scores, winner, real, sealed: score(random(seed * 31337 + winner * 17 + 5), SEALED, winner === real ? GOOD : GUESS) };
}

export interface State { tries: Tries; cases: Cases; oneIsGood: boolean; seed: number; opened: boolean; guess: string | null; revealed: boolean; looks: number; wins: { tries: number; best: number; sealed: number }[] }
export type Action =
  | { type: "guess"; value: string } | { type: "tries"; value: Tries } | { type: "cases"; value: Cases }
  | { type: "good" } | { type: "open" } | { type: "again" } | { type: "reset" };
export const init = (): State => ({ tries: 1, cases: 200, oneIsGood: false, seed: 2, opened: false, guess: null, revealed: false, looks: 0, wins: [] });
export const now = (s: State) => play(s.tries, s.cases, s.oneIsGood, s.seed);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "tries": return { ...s, tries: a.value, opened: false };
    case "cases": return { ...s, cases: a.value, opened: false };
    case "good": return { ...s, oneIsGood: !s.oneIsGood, opened: false };
    case "again": return { ...s, seed: s.seed + 1, opened: false };
    case "open": {
      if (s.opened) return s;
      const r = now(s);
      return { ...s, opened: true, looks: s.looks + 1, revealed: s.revealed || s.tries >= 100, wins: [...s.wins, { tries: s.tries, best: r.scores[r.winner], sealed: r.sealed }].slice(-5) };
    }
    case "reset": return init();
  }
}
export const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
