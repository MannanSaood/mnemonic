// After this, the reader can answer: why must the end of an A/B test be fixed before it starts?
// (The difference between two equal sides wanders. Look every day and stop at the first good result,
// and chance gets many tries to fool you.)
//
// Simulated shop visitors. Side A buys with a chance of 4%. Side B is the same, or really better.

export const DAYS = 28, PER_DAY = 1400, BASE = 0.04, LINE = 1.96, RUNS = 200;
export const LIFTS = [0, 0.004] as const;
export type Lift = (typeof LIFTS)[number];

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Buyers of one day: a normal draw with the spread of a count, rounded. */
const buyers = (r: () => number, p: number) =>
  Math.max(0, Math.round(PER_DAY * p + Math.sqrt(PER_DAY * p * (1 - p)) * Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r())));

export interface Day { a: number; b: number; n: number; z: number }
/** Totals after each day, with the difference measured in standard errors. */
export function test(seed: number, lift: Lift): Day[] {
  const r = random(seed * 2654435761), days: Day[] = [];
  let a = 0, b = 0;
  for (let d = 1; d <= DAYS; d++) {
    a += buyers(r, BASE); b += buyers(r, BASE + lift);
    const n = d * PER_DAY, both = (a + b) / (2 * n);
    days.push({ a, b, n, z: (b - a) / n / Math.sqrt((2 * both * (1 - both)) / n) });
  }
  return days;
}
/** The day on which a daily look would first call a winner, or null. */
export const firstStop = (days: Day[]) => { const i = days.findIndex((d) => Math.abs(d.z) > LINE); return i < 0 ? null : i + 1; };
export type Verdict = "win" | "loss" | "none";
export const verdict = (z: number): Verdict => (z > LINE ? "win" : z < -LINE ? "loss" : "none");
export type Rule = "daily" | "end";
export function many(lift: Lift, rule: Rule): Verdict[] {
  return Array.from({ length: RUNS }, (_, i) => {
    const days = test(i + 1000, lift), stop = rule === "daily" ? firstStop(days) : DAYS;
    return verdict(days[(stop ?? DAYS) - 1].z);
  });
}
/** Visitors for each side to find a difference: 16 p (1 − p) / difference². */
export const needed = (p: number, diff: number) => Math.ceil((16 * p * (1 - p)) / diff ** 2);

export interface State { seed: number; day: number; stopped: boolean; lift: Lift; ran: Rule[]; guess: string | null }
export type Action = { type: "guess"; value: string } | { type: "day"; by: number } | { type: "stop" } | { type: "new" } | { type: "lift"; value: Lift } | { type: "run"; rule: Rule } | { type: "reset" };
export const init = (): State => ({ seed: 12, day: 1, stopped: false, lift: 0, ran: [], guess: null });
export const revealed = (s: State) => s.ran.includes("daily");
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "day": { if (s.stopped) return s; const day = Math.min(DAYS, s.day + a.by); return { ...s, day, stopped: day === DAYS }; }
    case "stop": return { ...s, stopped: true };
    case "new": return { ...s, seed: s.seed + 1, day: 1, stopped: false };
    case "lift": return { ...s, lift: a.value, day: 1, stopped: false };
    case "run": return s.ran.includes(a.rule) ? s : { ...s, ran: [...s.ran, a.rule] };
    case "reset": return init();
  }
}
/** Chance of a gap at least this large, in either direction, if both sides are equal (normal tail). */
export function chance(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.min(1, 2 * tail);
}
