// After this, the reader can answer: what should "80%" mean, and what goes wrong when it does not?
// (Of the cases marked 80%, about 80% should come true. Otherwise every sum built on it is wrong,
// even though the order of the cases may be perfect.)
//
// 4,000 invented loans. Each has a true chance of failing, and its fate is drawn once from that chance.
// The model orders them perfectly, but it reports a bent version of the chance.

export const LOANS = 4000, AMOUNT = 5000, BINS = 10;
export const FAULTS = ["balanced", "sure"] as const;
export type Fault = (typeof FAULTS)[number];

export const logit = (p: number) => Math.log(p / (1 - p));
export const squash = (z: number) => 1 / (1 + Math.exp(-z));
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface Loan { z: number; failed: boolean }
const draw = (seed: number): Loan[] => {
  const r = random(seed);
  return Array.from({ length: LOANS }, () => {
    const z = -2.95 + 1.15 * Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
    return { z, failed: r() < squash(z) };
  });
};
/** This year's loans, and last year's, which are only used to fit the correction. */
export const NOW = draw(11), PAST = draw(12);
export const RATE = PAST.filter((l) => l.failed).length / LOANS;
/** Training on a half-and-half mix multiplies the odds by this factor. */
export const LIFT = (1 - RATE) / RATE;
export const raw = (l: Loan, f: Fault) => (f === "balanced" ? l.z + Math.log(LIFT) : 2.2 * l.z + 2.6);

/** Correction on the odds: shift moves all forecasts, stretch pulls them towards or away from the middle. */
export interface Fix { shift: number; stretch: number }
export const NONE: Fix = { shift: 0, stretch: 1 };
export const chance = (l: Loan, f: Fault, x: Fix) => squash(raw(l, f) * x.stretch + x.shift);

export interface Bin { n: number; said: number; came: number }
export function bins(f: Fault, x: Fix, loans = NOW): Bin[] {
  const b = Array.from({ length: BINS }, () => ({ n: 0, said: 0, came: 0 }));
  for (const l of loans) {
    const p = chance(l, f, x), i = Math.min(BINS - 1, Math.floor(p * BINS));
    b[i].n++; b[i].said += p; if (l.failed) b[i].came++;
  }
  return b.map((v) => (v.n ? { n: v.n, said: v.said / v.n, came: v.came / v.n } : v));
}
export const budget = (f: Fault, x: Fix) => NOW.reduce((s, l) => s + chance(l, f, x), 0) * AMOUNT;
export const LOST = NOW.filter((l) => l.failed).length * AMOUNT;
/** Of the 400 loans with the highest forecast, how many failed? No correction on the odds can change it. */
export function topHits(f: Fault, x: Fix): number {
  return NOW.map((l) => ({ p: chance(l, f, x), failed: l.failed })).sort((a, b) => b.p - a.p).slice(0, 400).filter((l) => l.failed).length;
}
/** Logistic regression with one input, by Newton's method, on last year's loans. */
export function learn(f: Fault): Fix {
  let shift = 0, stretch = 1;
  for (let i = 0; i < 25; i++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    for (const l of PAST) {
      const z = raw(l, f), p = squash(z * stretch + shift), d = p - (l.failed ? 1 : 0), w = p * (1 - p);
      g0 += d; g1 += d * z; h00 += w; h01 += w * z; h11 += w * z * z;
    }
    const det = h00 * h11 - h01 * h01;
    shift -= (h11 * g0 - h01 * g1) / det; stretch -= (h00 * g1 - h01 * g0) / det;
  }
  return { shift: Math.round(shift * 10) / 10, stretch: Math.round(stretch * 20) / 20 };
}

export interface State { fault: Fault; fix: Fix; guess: string | null; moved: boolean }
export type Action = { type: "guess"; value: string } | { type: "fault"; value: Fault } | { type: "shift" | "stretch"; value: number } | { type: "learn" } | { type: "clear" } | { type: "reset" };
export const init = (): State => ({ fault: "balanced", fix: NONE, guess: null, moved: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.moved ? s : { ...s, guess: a.value };
    case "fault": return { ...s, fault: a.value, fix: NONE };
    case "shift": return { ...s, moved: true, fix: { ...s.fix, shift: a.value } };
    case "stretch": return { ...s, moved: true, fix: { ...s.fix, stretch: a.value } };
    case "learn": return { ...s, moved: true, fix: learn(s.fault) };
    case "clear": return { ...s, fix: NONE };
    case "reset": return init();
  }
}
export const euro = (v: number) => `€${(v / 1e6).toFixed(2)} m`;
