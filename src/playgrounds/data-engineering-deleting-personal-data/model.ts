// After this, the reader can answer: a customer asks to be deleted, so where is her name, how long
// does it take until the last copy is gone, and which design makes this small? (In eight places, as
// long as the oldest backup, and one home for names or one key for each person.)
//
// A small simulation. The eight places are typical for a shop. Minutes of work are assumptions.

export type Place = "app" | "log" | "raw" | "clean" | "old" | "search" | "news" | "backup";
export type Design = "copies" | "home" | "key";
export const PLACES: { id: Place; name: string; how: string; minutes: number }[] = [
  { id: "app", name: "Customers table", how: "delete one row", minutes: 5 },
  { id: "log", name: "Log of events", how: "rewrite it without her", minutes: 60 },
  { id: "raw", name: "Raw files", how: "rewrite 900 files", minutes: 90 },
  { id: "clean", name: "Clean table", how: "delete, and build again", minutes: 20 },
  { id: "old", name: "Old snapshots", how: "let them expire", minutes: 5 },
  { id: "search", name: "Search index", how: "one call", minutes: 5 },
  { id: "news", name: "Newsletter list", how: "one call", minutes: 5 },
  { id: "backup", name: "Backups", how: "wait until they are too old", minutes: 0 },
];
/** Where her name can be read, for each design. With a key, the customers table and its key are one place. */
const HOLDS: Record<Design, Place[]> = {
  copies: PLACES.map((p) => p.id),
  home: ["app", "search", "news", "backup"],
  key: ["app", "search", "news"],
};
export const PROMISE = 30;

export interface State { design: Design; done: Place[]; backupDays: number; snapshotDays: number; people: number; ran: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "clear"; place: Place } | { type: "all" } | { type: "design"; value: Design }
  | { type: "backupDays"; value: number } | { type: "snapshotDays"; value: number } | { type: "people"; value: number } | { type: "reset" };
export const init = (): State => ({ design: "copies", done: [], backupDays: 30, snapshotDays: 7, people: 10, ran: false, guess: null });

export const holds = (d: Design, p: Place) => HOLDS[d].includes(p);
/** Day on which her name leaves a place: 0 when it was never there, null when nobody has dealt with it. */
export function gone(s: State, p: Place): number | null {
  if (!holds(s.design, p)) return 0;
  if (!s.done.includes(p)) return null;
  return p === "old" ? 1 + s.snapshotDays : p === "backup" ? 1 + s.backupDays : 1;
}
export interface Result { left: Place[]; last: number | null; inTime: boolean; minutes: number; hours: number; places: number }
export function result(s: State): Result {
  const left = HOLDS[s.design].filter((p) => !s.done.includes(p));
  const last = left.length ? null : Math.max(...HOLDS[s.design].map((p) => gone(s, p)!));
  const minutes = PLACES.filter((p) => holds(s.design, p.id)).reduce((n, p) => n + p.minutes, 0);
  return { left, last, inTime: last !== null && last <= PROMISE + 1, minutes, hours: Math.round((minutes * s.people) / 6) / 10, places: HOLDS[s.design].length };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true, done: ["app"] };
    case "clear": return !s.ran || s.done.includes(a.place) || !holds(s.design, a.place) ? s : { ...s, done: [...s.done, a.place] };
    case "all": return s.ran ? { ...s, done: [...HOLDS[s.design]] } : s;
    case "design": return a.value === s.design ? s : { ...s, design: a.value, done: ["app"] };
    case "backupDays": return { ...s, backupDays: clamp(a.value, 5, 120) };
    case "snapshotDays": return { ...s, snapshotDays: clamp(a.value, 1, 60) };
    case "people": return { ...s, people: clamp(a.value, 1, 100) };
    case "reset": return init();
  }
}
