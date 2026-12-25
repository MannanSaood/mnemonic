// After this, the reader can answer: 400 old days have to be made again, so how many at a time, and
// where do they go? (As many as the source has room for, and into a table next to the live one.)
//
// A small simulation. The database has 100 units of capacity. The shop needs some of them, and each
// day that is being rebuilt asks for 5. When more is asked than there is, everybody gets the same
// share of what they asked for, so everything takes longer by the same factor.

export type Place = "live" | "side";
export const DAYS = 400, UNITS = 5, MINUTES = 10, CHECKOUT = 200, CELLS = 40;

export interface State { atOnce: number; shop: number; place: Place; at: number; ran: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "atOnce"; value: number } | { type: "shop"; value: number }
  | { type: "place"; value: Place } | { type: "at"; value: number } | { type: "reset" };
/** The choices for "days at a time". A plain slider to 400 would hide the interesting part. */
export const STEPS = [1, 2, 5, 8, 10, 12, 15, 20, 40, 100, 200, 400];
export const init = (): State => ({ atOnce: 400, shop: 50, place: "live", at: 50, ran: false, guess: null });

export interface Result { asked: number; slow: number; checkout: number; minutes: number; done: number; mixed: boolean; mixedMinutes: number; room: number }
export function result(s: State): Result {
  const asked = s.shop + s.atOnce * UNITS;
  const slow = Math.max(1, asked / 100);
  const batches = Math.ceil(DAYS / s.atOnce);
  const minutes = batches * MINUTES * slow;
  // Days end in batches. `at` is the share of the whole backfill that has passed.
  const done = Math.min(DAYS, Math.floor((s.at / 100) * batches + 1e-9) * s.atOnce);
  // With a single batch all days end together, but not in the same instant.
  const mixedMinutes = s.place === "side" ? 0 : batches === 1 ? 0 : (batches - 1) * MINUTES * slow;
  return { asked, slow, checkout: Math.round(CHECKOUT * slow), minutes, done, mixed: s.place === "live" && done > 0 && done < DAYS, mixedMinutes, room: Math.floor((100 - s.shop) / UNITS) };
}
/** What the report shows in each of 40 bars of ten days: the new rule or the old one. */
export const bars = (s: State): boolean[] => {
  const { done } = result(s), seen = s.place === "live" || done === DAYS ? done : 0;
  return Array.from({ length: CELLS }, (_, i) => (i + 1) * (DAYS / CELLS) <= seen);
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true };
    case "atOnce": return STEPS.includes(a.value) ? { ...s, atOnce: a.value } : s;
    case "shop": return { ...s, shop: Math.min(90, Math.max(10, Math.round(a.value / 5) * 5)) };
    case "place": return { ...s, place: a.value };
    case "at": return { ...s, at: Math.min(100, Math.max(0, Math.round(a.value))) };
    case "reset": return init();
  }
}
export const hours = (m: number) => { const t = Math.round(m), h = Math.floor(t / 60); return h ? `${h} h ${String(t % 60).padStart(2, "0")} min` : `${t} min`; };
export const wait = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
