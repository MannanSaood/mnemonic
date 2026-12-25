// After this, the reader can answer: why can a good model fail in production without any error?
// (Its inputs are worked out twice, in two programs, and differ a little. Compare the logged values
// of the same request, or better, train on the values the service has logged.)
//
// 4,000 invented payments, half for training and half after the launch; 1 in 20 is false. The model
// is a logistic regression that is really trained here.

export const FEATURES = ["night", "ratio", "age"] as const;
export type Feature = (typeof FEATURES)[number];
export interface Payment { utc: number; amount: number; avg30: number; avg28: number; age: number | null; fraud: boolean }
export const ZONE = 8, TYPICAL_AGE = 400, HALF = 2000, REVIEW = 100;

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const make = (seed: number): Payment[] => {
  const r = random(seed), bell = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
  return Array.from({ length: HALF }, (_, i) => {
    const fraud = i % 20 === 0, local = r() < (fraud ? 0.6 : 0.06) ? Math.floor(r() * 6) : 6 + Math.floor(r() * 18);
    const avg30 = 20 + 60 * r(), drift = 1 + 0.03 * bell();
    return {
      fraud, utc: (local - ZONE + 24) % 24, avg30, avg28: avg30 * drift,
      amount: avg30 * Math.exp((fraud ? 1.0 : 0) + 0.55 * bell()),
      age: r() < 0.2 ? null : Math.max(1, Math.round((fraud ? 60 : 400) * -Math.log(r() || 1e-9))),
    };
  });
};
export const TRAIN = make(21), LIVE = make(22);

/** Where a feature is worked out like in the training job (true) or like in the service (false). */
export type Same = Record<Feature, boolean>;
export const ALL: Same = { night: true, ratio: true, age: true }, NONE: Same = { night: false, ratio: false, age: false };
export const hour = (p: Payment, same: boolean) => (same ? (p.utc + ZONE) % 24 : p.utc);
export const average = (p: Payment, same: boolean) => (same ? p.avg30 : p.avg28);
export const cardAge = (p: Payment, same: boolean) => p.age ?? (same ? TYPICAL_AGE : 0);
/** What the table shows for one feature. */
export const shown = (p: Payment, f: Feature, same: boolean) => (f === "night" ? hour(p, same) : f === "ratio" ? average(p, same) : cardAge(p, same));
const inputs = (p: Payment, s: Same) => [1, hour(p, s.night) < 6 ? 1 : 0, Math.log(p.amount / average(p, s.ratio)), Math.log1p(cardAge(p, s.age)) - 5];

function fit(s: Same): number[] {
  const rows = TRAIN.map((p) => inputs(p, s)), w = [0, 0, 0, 0];
  for (let t = 0; t < 400; t++) {
    const g = [0, 0, 0, 0];
    rows.forEach((x, i) => {
      const miss = 1 / (1 + Math.exp(-x.reduce((a, v, d) => a + v * w[d], 0))) - (TRAIN[i].fraud ? 1 : 0);
      for (let d = 0; d < 4; d++) g[d] += miss * x[d];
    });
    for (let d = 0; d < 4; d++) w[d] -= (2 * g[d]) / HALF;
  }
  return w;
}
const memo = new Map<string, number[]>();
const weights = (s: Same) => { const k = FEATURES.map((f) => +s[f]).join(""); let w = memo.get(k); if (!w) memo.set(k, (w = fit(s))); return w; };
/** Of the 100 false payments, how many are among the 100 with the highest score? */
export function caught(trainedOn: Same, usedWith: Same): number {
  const w = weights(trainedOn);
  return LIVE.map((p) => ({ z: inputs(p, usedWith).reduce((a, v, d) => a + v * w[d], 0), fraud: p.fraud })).sort((a, b) => b.z - a.z).slice(0, REVIEW).filter((p) => p.fraud).length;
}
export const differs = (f: Feature) => LIVE.filter((p) => Math.abs(shown(p, f, true) - shown(p, f, false)) > 1e-9).length / HALF;

/** Six logged payments for the table; two of them have no card date. */
export const SAMPLE: Payment[] = [...LIVE.filter((p) => p.age === null).slice(0, 2), ...LIVE.filter((p) => p.age !== null).slice(3, 7)].sort((a, b) => a.utc - b.utc);

export const CAUSES: Record<Feature, { value: string; label: string; ok: boolean; why: string }[]> = {
  night: [
    { value: "zone", label: "another time zone", ok: true, why: "Every hour is off by the same 8. The service uses UTC, the training job the time of the shop." },
    { value: "late", label: "requests arrive late", ok: false, why: "Then the gaps would vary. Here every one is 8 hours." },
    { value: "round", label: "rounding", ok: false, why: "Rounding moves an hour by at most one." },
  ],
  ratio: [
    { value: "window", label: "28 days in one, 30 in the other", ok: true, why: "All values are a little off, up and down. That is typical of a slightly different window." },
    { value: "unit", label: "cents and euros", ok: false, why: "Then one side would be 100 times the other." },
    { value: "empty", label: "empty values", ok: false, why: "Then most rows would agree. Here nearly all differ." },
  ],
  age: [
    { value: "empty", label: "empty becomes 0 in one, 400 in the other", ok: true, why: "Only some rows differ, and always 400 against 0. The service turns an unknown age into a brand-new card." },
    { value: "days", label: "days and weeks", ok: false, why: "Then every row would differ by a factor of 7." },
    { value: "old", label: "old data", ok: false, why: "A stale copy would be off by a few days and not by 400." },
  ],
};

export interface State { open: Feature; fixed: Same; logged: boolean; tried: string[]; guess: string | null; looked: boolean }
export type Action = { type: "guess"; value: string } | { type: "open"; value: Feature } | { type: "cause"; value: string } | { type: "logged" } | { type: "reset" };
export const init = (): State => ({ open: "night", fixed: NONE, logged: false, tried: [], guess: null, looked: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.looked ? s : { ...s, guess: a.value };
    case "open": return { ...s, open: a.value };
    case "cause": {
      const c = CAUSES[s.open].find((x) => x.value === a.value);
      if (!c) return s;
      return { ...s, looked: true, tried: [...s.tried.filter((t) => !t.startsWith(s.open)), `${s.open}/${c.value}`], fixed: c.ok ? { ...s.fixed, [s.open]: true } : s.fixed };
    }
    case "logged": return { ...s, looked: true, logged: !s.logged };
    case "reset": return init();
  }
}
/** What the test promises and what the service delivers. */
export const result = (s: State) => (s.logged ? { test: caught(NONE, NONE), live: caught(NONE, NONE) } : { test: caught(ALL, ALL), live: caught(ALL, s.fixed) });
