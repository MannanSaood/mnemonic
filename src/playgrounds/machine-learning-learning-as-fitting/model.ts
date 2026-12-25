// After this, the reader can answer: what does it mean that a model learns, and why does the choice
// of loss change the answer? (Two numbers are turned until the total error is smallest. Squared
// error lets one very wrong delivery pull the whole line. Absolute error hardly moves.)
//
// Ten invented deliveries. The best line is found by trying every position of the two knobs.

export interface Point { km: number; min: number }
export const DELIVERIES: Point[] = [
  { km: 0.8, min: 20 }, { km: 1.4, min: 16 }, { km: 2.1, min: 26 }, { km: 2.8, min: 23 }, { km: 3.5, min: 33 },
  { km: 4.4, min: 31 }, { km: 5.2, min: 42 }, { km: 6.0, min: 39 }, { km: 7.1, min: 51 }, { km: 8.2, min: 50 },
];
/** The courier had a flat tyre. */
export const ODD: Point = { km: 7.5, min: 140 };

export type Loss = "squared" | "absolute" | "late";
export const LATE_WEIGHT = 4;
/** `miss` is real minutes minus promised minutes: above zero means the parcel came late. */
export const LOSSES: Record<Loss, { label: string; note: string; of: (miss: number) => number }> = {
  squared: { label: "squared", note: "10 minutes off counts 100, 20 minutes off counts 400", of: (m) => m * m },
  absolute: { label: "absolute", note: "10 minutes off counts 10, 20 minutes off counts 20", of: (m) => Math.abs(m) },
  late: { label: "late costs more", note: `a minute late counts ${LATE_WEIGHT}, a minute early counts 1`, of: (m) => (m > 0 ? LATE_WEIGHT * m : -m) },
};
export const BASE = { min: 0, max: 40, step: 1 }, PER_KM = { min: 0, max: 15, step: 0.5 };
export interface Line { base: number; perKm: number }

export const points = (odd: boolean) => (odd ? [...DELIVERIES, ODD] : DELIVERIES);
export const predict = (l: Line, km: number) => l.base + l.perKm * km;
export const error = (l: Line, pts: Point[], loss: Loss) => pts.reduce((n, p) => n + LOSSES[loss].of(p.min - predict(l, p.km)), 0) / pts.length;

/** Learning in its plainest form: try every setting of the knobs and keep the best. */
export function best(pts: Point[], loss: Loss): Line {
  let win: Line = { base: 0, perKm: 0 }, low = Infinity;
  for (let base = BASE.min; base <= BASE.max; base += BASE.step)
    for (let perKm = PER_KM.min; perKm <= PER_KM.max; perKm += PER_KM.step) {
      const e = error({ base, perKm }, pts, loss);
      if (e < low - 1e-9) { low = e; win = { base, perKm }; }
    }
  return win;
}
/** Average minutes between forecast and truth for the ten normal deliveries. */
export const normalMiss = (l: Line) => error(l, DELIVERIES, "absolute");

export interface State { line: Line; odd: boolean; loss: Loss; guess: string | null; fitted: string[]; moves: number }
export type Action =
  | { type: "guess"; value: string } | { type: "base"; value: number } | { type: "perKm"; value: number }
  | { type: "odd" } | { type: "loss"; value: Loss } | { type: "fit" } | { type: "reset" };
export const START: Line = { base: 30, perKm: 1 };
export const init = (): State => ({ line: START, odd: false, loss: "squared", guess: null, fitted: [], moves: 0 });
export const key = (s: State) => `${s.loss}${s.odd ? "+odd" : ""}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.fitted.includes("squared+odd") ? s : { ...s, guess: a.value };
    case "base": return { ...s, line: { ...s.line, base: a.value }, moves: s.moves + 1 };
    case "perKm": return { ...s, line: { ...s.line, perKm: a.value }, moves: s.moves + 1 };
    case "odd": return { ...s, odd: !s.odd };
    case "loss": return { ...s, loss: a.value };
    case "fit": return { ...s, line: best(points(s.odd), s.loss), fitted: s.fitted.includes(key(s)) ? s.fitted : [...s.fitted, key(s)] };
    case "reset": return init();
  }
}
