// After this, the reader can answer: why does the way a value is written as a number change the
// error, with the same model and the same data? (A number says "more" and "less". Cities have no
// order, and an empty size is not a size of zero. Write what is true, and a simple model can use it.)
//
// 800 invented flats from a fixed seed. The model is always the same: a weighted sum, fitted with
// least squares on 400 flats and tested on the other 400.

export const CITIES = [
  { name: "Aberg", extra: 210 }, { name: "Brenn", extra: -160 }, { name: "Corvo", extra: 330 }, { name: "Dorn", extra: -60 },
  { name: "Elmar", extra: 120 }, { name: "Fels", extra: -230 }, { name: "Garda", extra: 270 }, { name: "Holm", extra: -120 },
];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Students look for flats in late summer. */
const SEASON = [-50, -45, -25, -10, 5, 30, 75, 120, 110, 20, -60, -80];

export interface Flat { size: number | null; city: number; month: number; rent: number }
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const FLATS: Flat[] = (() => {
  const next = rng(17);
  return Array.from({ length: 800 }, () => {
    const size = Math.round(25 + 85 * next()), city = Math.floor(next() * CITIES.length), month = Math.floor(next() * 12);
    const rent = Math.round(260 + 9 * size + CITIES[city].extra + SEASON[month] + (next() + next() - 1) * 90);
    return { size: next() < 0.12 ? null : size, city, month, rent };
  });
})();
export const TRAIN = FLATS.slice(0, 400), TEST = FLATS.slice(400);
export const EMPTY = FLATS.filter((f) => f.size === null).length;

export type City = "none" | "number" | "columns";
export type Month = "none" | "number" | "columns";
export type Size = "zero" | "average";
export interface Recipe { size: Size; city: City; month: Month }
const known = TRAIN.filter((f) => f.size !== null);
export const AVERAGE = known.reduce((s, f) => s + f.size!, 0) / known.length;

/** One flat as a row of numbers, with the names of the columns. */
export function encode(f: Flat, r: Recipe): { name: string; value: number }[] {
  const out = [{ name: "base", value: 1 }];
  if (r.size === "zero") out.push({ name: "size", value: f.size ?? 0 });
  else out.push({ name: "size", value: f.size ?? Math.round(AVERAGE) }, { name: "size unknown", value: f.size === null ? 1 : 0 });
  if (r.city === "number") out.push({ name: "city", value: f.city + 1 });
  if (r.city === "columns") CITIES.forEach((c, i) => out.push({ name: c.name, value: i === f.city ? 1 : 0 }));
  if (r.month === "number") out.push({ name: "month", value: f.month + 1 });
  if (r.month === "columns") MONTHS.forEach((m, i) => out.push({ name: m, value: i === f.month ? 1 : 0 }));
  return out;
}

/** Least squares by the normal equations. A tiny penalty keeps them solvable when columns overlap. */
export function fit(rows: number[][], y: number[]): number[] {
  const n = rows[0].length;
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) =>
    j === n ? rows.reduce((s, r, k) => s + r[i] * y[k], 0) : rows.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? 1e-3 : 0)));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = a[r][c] / a[c][c]; for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k]; }
  }
  return a.map((r, i) => r[n] / r[i]);
}
export interface Result { miss: number; columns: number; cities: number[] }
const memo = new Map<string, Result>();
/** Average miss in euros on flats the model has not seen, and the average miss for each city. */
export function evaluate(r: Recipe): Result {
  const key = `${r.size}/${r.city}/${r.month}`;
  if (!memo.has(key)) {
    const values = (f: Flat) => encode(f, r).map((c) => c.value);
    const w = fit(TRAIN.map(values), TRAIN.map((f) => f.rent));
    const off = TEST.map((f) => f.rent - values(f).reduce((s, v, i) => s + v * w[i], 0));
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    memo.set(key, { miss: mean(off.map(Math.abs)), columns: w.length, cities: CITIES.map((_, i) => mean(off.filter((_, k) => TEST[k].city === i))) });
  }
  return memo.get(key)!;
}

export const START: Recipe = { size: "zero", city: "number", month: "number" };
export interface State { recipe: Recipe; guess: string | null; tried: { recipe: Recipe; miss: number }[] }
export type Action = { type: "guess"; value: string } | { type: "size"; value: Size } | { type: "city"; value: City } | { type: "month"; value: Month } | { type: "reset" };
export const init = (): State => ({ recipe: START, guess: null, tried: [{ recipe: START, miss: evaluate(START).miss }] });
const same = (a: Recipe, b: Recipe) => a.size === b.size && a.city === b.city && a.month === b.month;
function use(s: State, recipe: Recipe): State {
  return { ...s, recipe, tried: s.tried.some((t) => same(t.recipe, recipe)) ? s.tried : [...s.tried, { recipe, miss: evaluate(recipe).miss }] };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.tried.some((t) => t.recipe.city === "columns") ? s : { ...s, guess: a.value };
    case "size": return use(s, { ...s.recipe, size: a.value });
    case "city": return use(s, { ...s.recipe, city: a.value });
    case "month": return use(s, { ...s.recipe, month: a.value });
    case "reset": return init();
  }
}
