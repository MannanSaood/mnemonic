// After this, the reader can answer: one key has 40% of the rows, so what do twice as many machines
// bring? (Almost nothing. A hash never splits one key. Copy the small table or split the large key.)
//
// A small simulation. 1000 million orders, and each machine handles one million a minute. All sellers
// but the largest are small and spread evenly.

export type How = "hash" | "copy" | "split";
export const ROWS = 1000, MACHINES = [5, 10, 20, 40];
/** Gigabytes: what one machine can hold, and the two sizes of the seller table. */
export const MEMORY = 16, TABLE = { small: 0.01, large: 60 } as const;
export type Size = keyof typeof TABLE;

export interface Tried { machines: number; how: How; share: number; minutes: number }
export interface State { share: number; machines: number; how: How; size: Size; ran: boolean; guess: string | null; tried: Tried[] }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "share"; value: number } | { type: "machines"; value: number }
  | { type: "how"; value: How } | { type: "size"; value: Size } | { type: "reset" };
export const init = (): State => ({ share: 40, machines: 10, how: "hash", size: "small", ran: false, guess: null, tried: [] });

export interface Result { bars: { large: number; rest: number }[]; minutes: number; even: number; idle: number; moved: number; fails: boolean }
export function result(s: State): Result {
  const n = s.machines, large = (ROWS * s.share) / 100, rest = ROWS - large;
  const fails = s.how === "copy" && TABLE[s.size] > MEMORY;
  const bars = Array.from({ length: n }, (_, i) => ({ large: s.how === "hash" ? (i === 0 ? large : 0) : large / n, rest: rest / n }));
  const minutes = Math.max(...bars.map((b) => b.large + b.rest));
  return {
    bars, minutes, even: ROWS / n, fails,
    idle: Math.round((1 - ROWS / (n * minutes)) * 100),
    // With a copy of the sellers everywhere, orders stay on the machine that read them.
    moved: s.how === "copy" ? 0 : Math.round(ROWS * (1 - 1 / n)),
  };
}
const note = (s: State): State => {
  const r = result(s);
  if (!s.ran || r.fails) return s;
  const row = { machines: s.machines, how: s.how, share: s.share, minutes: Math.round(r.minutes) };
  const others = s.tried.filter((t) => t.share === s.share && !(t.machines === s.machines && t.how === s.how));
  return { ...s, tried: [...others, row].slice(-6) };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return note({ ...s, ran: true });
    case "share": return note({ ...s, share: Math.min(80, Math.max(1, Math.round(a.value))) });
    case "machines": return MACHINES.includes(a.value) ? note({ ...s, machines: a.value }) : s;
    case "how": return note({ ...s, how: a.value });
    case "size": return note({ ...s, size: a.value });
    case "reset": return init();
  }
}
export const time = (m: number) => { const t = Math.round(m), h = Math.floor(t / 60); return h ? `${h} h ${String(t % 60).padStart(2, "0")} min` : `${t} min`; };
