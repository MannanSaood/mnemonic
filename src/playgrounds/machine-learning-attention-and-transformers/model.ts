// After this, the reader can answer: what does attention compute, and why does a long text cost so
// much? (A soft lookup: compare one query with every key, turn the matches into shares, and blend the
// values. Every position asks every other, so twice the length means four times the comparisons.)
//
// A small simulation. The two traits of each word are set by hand; a real model learns hundreds.

export interface Word { text: string; runs: number; size: number }
const START: Word[] = [
  { text: "The", runs: 0, size: 0 }, { text: "job", runs: 2, size: 0.3 }, { text: "filled", runs: 0.6, size: 0 },
  { text: "the", runs: 0, size: 0 }, { text: "disk", runs: 0.2, size: 2 }, { text: "because", runs: 0, size: 0 }, { text: "it", runs: 0.3, size: 0.3 },
];
export const ENDINGS = {
  small: [{ text: "was", runs: 0, size: 0 }, { text: "tiny", runs: 0, size: 0.8 }],
  night: [{ text: "ran", runs: 0.8, size: 0 }, { text: "late", runs: 0.1, size: 0 }],
} satisfies Record<string, Word[]>;
export type Ending = keyof typeof ENDINGS;
export const MEANT: Record<Ending, number> = { small: 4, night: 1 };
export const IT = 6;
export const words = (e: Ending): Word[] => [...START, ...ENDINGS[e]];

export function softmax(z: number[]): number[] {
  const top = Math.max(...z), e = z.map((v) => Math.exp(v - top)), all = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / all);
}
export interface Query { runs: number; size: number }
/** Shares of attention for one query. With `back`, words after the asking one are left out. */
export function shares(list: Word[], q: Query, asker: number, back: boolean): number[] {
  return softmax(list.map((w, i) => (back && i > asker ? -Infinity : (q.runs * w.runs + q.size * w.size) / Math.SQRT2)));
}
export const blend = (list: Word[], s: number[]): Query => ({
  runs: list.reduce((a, w, i) => a + s[i] * w.runs, 0), size: list.reduce((a, w, i) => a + s[i] * w.size, 0),
});

export const LENGTHS = [9, 18, 36, 1000, 2000, 100_000] as const;
export const pairs = (n: number) => n * n;

export interface State { ending: Ending; asker: number; q: Query; back: boolean; length: number; guess: string | null; lengths: number[]; solved: Ending[] }
export type Action =
  | { type: "guess"; value: string } | { type: "ending"; value: Ending } | { type: "ask"; value: number } | { type: "runs" | "size"; value: number }
  | { type: "back" } | { type: "length"; value: number } | { type: "reset" };
export const init = (): State => ({ ending: "small", asker: IT, q: { runs: 0, size: 0 }, back: false, length: 0, guess: null, lengths: [0], solved: [] });
export const now = (s: State) => shares(words(s.ending), s.q, s.asker, s.back);
/** Solved: "it" gives at least 80% of its attention to the word that is meant. */
const check = (s: State): State => (s.asker === IT && now(s)[MEANT[s.ending]] >= 0.8 && !s.solved.includes(s.ending) ? { ...s, solved: [...s.solved, s.ending] } : s);
export const revealed = (s: State) => s.lengths.length > 1;
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "ending": return { ...s, ending: a.value, q: { runs: 0, size: 0 }, asker: IT };
    case "ask": return check({ ...s, asker: a.value });
    case "runs": return check({ ...s, q: { ...s.q, runs: a.value } });
    case "size": return check({ ...s, q: { ...s.q, size: a.value } });
    case "back": return { ...s, back: !s.back };
    case "length": return { ...s, length: a.value, lengths: s.lengths.includes(a.value) ? s.lengths : [...s.lengths, a.value] };
    case "reset": return init();
  }
}
