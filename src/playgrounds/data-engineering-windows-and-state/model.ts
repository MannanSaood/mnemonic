// After this, the reader can answer: how much must a job remember that matches clicks to purchases?
// (Everything, if nobody sets a limit. With one: clicks a day times the wait, and it stays level.)
//
// A small simulation. A click takes 200 bytes. The share of purchases that come within a given time
// after the click is an assumption, written in FOUND.

export const BYTES = 200, MEMORY_GB = 16, DAYS = 365;
/** Hours a click counts, and the share of purchases found within them. 0 stands for no limit. */
export const FOUND: { hours: number; label: string; share: number }[] = [
  { hours: 1, label: "1 hour", share: 55 }, { hours: 6, label: "6 hours", share: 68 }, { hours: 24, label: "1 day", share: 80 },
  { hours: 72, label: "3 days", share: 88 }, { hours: 168, label: "7 days", share: 94 }, { hours: 720, label: "30 days", share: 99 },
  { hours: 0, label: "no limit", share: 100 },
];
export interface State { clicks: number; wait: number; ran: boolean; guess: string | null; tried: number[] }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "clicks"; value: number } | { type: "wait"; value: number } | { type: "reset" };
/** `clicks` is in millions a day, `wait` is an index into FOUND. */
export const init = (): State => ({ clicks: 1, wait: FOUND.length - 1, ran: false, guess: null, tried: [] });

/** Gigabytes held at the end of a day. */
export function memory(clicks: number, wait: number, day: number): number {
  const { hours } = FOUND[wait], days = hours ? Math.min(day, hours / 24) : day;
  return (clicks * 1e6 * BYTES * days) / 1e9;
}
/** The first day on which the state is larger than the machine, or null if that never happens. */
export function fullOn(clicks: number, wait: number): number | null {
  const perDay = (clicks * 1e6 * BYTES) / 1e9, { hours } = FOUND[wait];
  if (hours && perDay * (hours / 24) <= MEMORY_GB) return null;
  return Math.floor(MEMORY_GB / perDay) + 1;
}
const note = (s: State): State => (s.ran && !s.tried.includes(s.wait) ? { ...s, tried: [...s.tried, s.wait].sort((a, b) => a - b) } : s);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return note({ ...s, ran: true });
    case "clicks": return { ...s, clicks: Math.min(20, Math.max(0.5, Math.round(a.value * 2) / 2)) };
    case "wait": return note({ ...s, wait: Math.min(FOUND.length - 1, Math.max(0, Math.round(a.value))) });
    case "reset": return init();
  }
}
export const size = (gb: number) => (gb < 1 ? `${Math.round(gb * 1000)} MB` : `${gb < 10 ? gb.toFixed(1) : Math.round(gb)} GB`);
