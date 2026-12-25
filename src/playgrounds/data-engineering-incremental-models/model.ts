// After this, the reader can answer: a job reads only new rows, so which rows does it lose, and how
// far back should it look? (Rows that arrive after their day was read for the last time. Look back as
// far as rows are late, or filter by arrival time, and rebuild everything now and then.)
//
// Thirty nights. Each day has 100 sales of €10. Some of them arrive days later, spread evenly over
// the delay the reader sets. The counts below are whole sales, not percentages of a formula.

export type Mode = "event" | "arrival";
export const NIGHTS = 30, PER_DAY = 100, EUROS = 10;

export interface State { late: number; delay: number; back: number; mode: Mode; weekly: boolean; ran: boolean; guess: string | null; tried: { back: number; missing: number }[] }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "late"; value: number } | { type: "delay"; value: number }
  | { type: "back"; value: number } | { type: "mode"; value: Mode } | { type: "weekly"; on: boolean } | { type: "reset" };
export const init = (): State => ({ late: 10, delay: 5, back: 0, mode: "event", weekly: false, ran: false, guess: null, tried: [] });

/** arrivals(s)[k] = how many of a day's sales arrive k days after it. */
export function arrivals(s: State): number[] {
  const out = [PER_DAY - s.late];
  for (let k = 1, given = 0; k <= s.delay; k++) { const upTo = Math.round((s.late * k) / s.delay); out.push(upTo - given); given = upTo; }
  return out;
}
const arrived = (a: number[], day: number, night: number) => a.reduce((n, x, k) => n + (day + k <= night ? x : 0), 0);

export interface Result { days: { loaded: number; there: number }[]; missing: number; read: number; full: number; late: number }
export function result(s: State): Result {
  const a = arrivals(s), loaded = new Array<number>(NIGHTS + 1).fill(0);
  let read = 0, full = 0;
  for (let night = 1; night <= NIGHTS; night++) {
    const rebuild = s.weekly && night % 7 === 0;
    for (let day = 1; day <= night; day++) {
      const there = arrived(a, day, night);
      full += there;
      if (rebuild) { loaded[day] = there; read += there; continue; }
      if (s.mode === "arrival") { read += there - arrived(a, day, night - 1); loaded[day] = there; continue; }
      if (day >= night - s.back) { loaded[day] = there; read += there; }
    }
  }
  const days = Array.from({ length: NIGHTS }, (_, i) => ({ loaded: loaded[i + 1], there: arrived(a, i + 1, NIGHTS) }));
  return {
    days, read, full,
    missing: days.reduce((n, d) => n + d.there - d.loaded, 0) * EUROS,
    late: days.reduce((n, d, i) => n + d.there - arrived(a, i + 1, i + 1), 0) * EUROS,
  };
}
const note = (s: State): State => {
  if (!s.ran || s.mode !== "event" || s.weekly) return s;
  return { ...s, tried: [...s.tried.filter((t) => t.back !== s.back), { back: s.back, missing: result(s).missing }].sort((x, y) => x.back - y.back) };
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return note({ ...s, ran: true });
    case "late": return note({ ...s, late: clamp(a.value, 0, 50), tried: [] });
    case "delay": return note({ ...s, delay: clamp(a.value, 1, 10), tried: [] });
    case "back": return note({ ...s, back: clamp(a.value, 0, 10) });
    case "mode": return note({ ...s, mode: a.value });
    case "weekly": return note({ ...s, weekly: a.on });
    case "reset": return init();
  }
}
export const euro = (n: number) => `€${n.toLocaleString("en")}`;
