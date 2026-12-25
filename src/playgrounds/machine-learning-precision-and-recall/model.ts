// After this, the reader can answer: why can a model be 99.9% right and useless, and why are most
// alarms false when the event is rare? (Accuracy is made of the easy cases. Look at the few that
// matter: how many were caught, and how many alarms were true.)
//
// 10,000 invented disks. The scores of healthy and failing disks follow two bell-like (logistic)
// curves, so the counts can be worked out directly, without chance.

export const N = 10_000;
export const RATES = [2, 10, 100, 1000] as const;
export type Rate = (typeof RATES)[number];
/** Distance between the two curves: with the line in the middle, 99% of both groups are judged right. */
const GAP = 2 * Math.log(99);
export const LINES = 100;
const at = (line: number) => -3 + (line / LINES) * (GAP + 6);
export const MIDDLE = 50, NEVER = 101;

export interface Boxes { caught: number; missed: number; alarms: number; quiet: number }
/** Warn for every disk whose score lies above the line. */
export function boxes(rate: Rate, line: number): Boxes {
  const bad = N / rate, good = N - bad;
  if (line >= NEVER) return { caught: 0, missed: bad, alarms: 0, quiet: good };
  const caught = Math.round(bad / (1 + Math.exp(at(line) - GAP))), alarms = Math.round(good / (1 + Math.exp(at(line))));
  return { caught, missed: bad - caught, alarms, quiet: good - alarms };
}
export const accuracy = (b: Boxes) => (b.caught + b.quiet) / N;
/** Of the alarms, how many were true? No alarms, no answer. */
export const precision = (b: Boxes) => (b.caught + b.alarms ? b.caught / (b.caught + b.alarms) : null);
/** Of the failing disks, how many were caught? */
export const recall = (b: Boxes) => b.caught / (b.caught + b.missed);

/** A fixed shuffle of the 10,000 places in the picture. Failing disks take the first places. */
export const PLACES: number[] = (() => {
  const v = Array.from({ length: N }, (_, i) => i);
  let a = 12345;
  for (let i = N - 1; i > 0; i--) {
    a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff;
    const j = Math.floor((a / 0x80000000) * (i + 1));
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v;
})();
export function places(b: Boxes): { caught: number[]; missed: number[]; alarms: number[] } {
  const bad = b.caught + b.missed;
  return { caught: PLACES.slice(0, b.caught), missed: PLACES.slice(b.caught, bad), alarms: PLACES.slice(bad, bad + b.alarms) };
}

export interface State { rate: Rate; line: number; guess: string | null; seen: string[] }
export type Action = { type: "guess"; value: string } | { type: "rate"; value: Rate } | { type: "line"; value: number } | { type: "never" } | { type: "reset" };
export const init = (): State => ({ rate: 2, line: MIDDLE, guess: null, seen: [] });
const saw = (s: State): State => {
  const key = s.line >= NEVER ? `never/${s.rate}` : s.line === MIDDLE ? `${s.rate}` : "moved";
  return s.seen.includes(key) ? s : { ...s, seen: [...s.seen, key] };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.seen.includes("1000") ? s : { ...s, guess: a.value };
    case "rate": return saw({ ...s, rate: a.value });
    case "line": return saw({ ...s, line: a.value });
    case "never": return saw({ ...s, line: NEVER });
    case "reset": return init();
  }
}
export const pct = (v: number | null, digits = 0) => (v === null ? "none" : `${(v * 100).toFixed(digits)}%`);
