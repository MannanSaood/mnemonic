// After this, the reader can answer: how do you notice that a model no longer fits, when the true
// answers come months later? (Watch what goes in and what comes out at once, and the answers when
// they arrive. Each alarm sees another kind of change; retrain on evidence.)
//
// A small simulation of 18 months. A model guesses which invoices will be paid late, and the office
// phones those customers. Whether an invoice was late is known 2 months afterwards.

export const MONTHS = 18, PER_MONTH = 600, DELAY = 2, WINDOW = 3;
export const CALL = 5, LATE = 20;
/** Two things that can happen: prices rise from month 5 to 12, or from month 6 on customers pay later. */
export const CHANGES = ["prices", "habits"] as const;
export type Change = (typeof CHANGES)[number];
export const RISE = [5, 12] as const, TURN = 6;
export const ALARMS = ["inputs", "outputs", "answers"] as const;
export type Alarm = (typeof ALARMS)[number];
export type Watch = Record<Alarm, boolean>;

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const squash = (z: number) => 1 / (1 + Math.exp(-z));
export const price = (m: number) => 1.09 ** Math.max(0, Math.min(m, RISE[1]) - RISE[0] + 1);
interface Invoice { x: number; p: number; late: boolean }
/** Months −5 to 0 are the past the first model learned from. */
const FIRST = -5;
const make = (change: Change): Invoice[][] => {
  const r = random(17);
  return Array.from({ length: MONTHS - FIRST + 1 }, (_, i) => {
    const m = i + FIRST, level = change === "prices" ? Math.log(price(m)) : 0;
    return Array.from({ length: PER_MONTH }, () => {
      const size = 0.6 * Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
      const p = squash(-1.9 + 2.4 * size + (change === "habits" && m >= TURN ? 1.4 : 0));
      return { x: size + level, p, late: r() < p };
    });
  });
};
const WORLDS = { prices: make("prices"), habits: make("habits") };
const month = (c: Change, m: number) => WORLDS[c][m - FIRST];

export interface Model { a: number; b: number; meanX: number; sdX: number; said: number; learnedAt: number }
/** Logistic regression on the last months whose answers are known (Newton's method). */
export function learn(c: Change, at: number): Model {
  const rows: Invoice[] = [];
  for (let m = at - DELAY - WINDOW + 1; m <= at - DELAY; m++) rows.push(...month(c, Math.max(FIRST, m)));
  let a = 0, b = 0;
  for (let i = 0; i < 12; i++) {
    let g0 = 0, g1 = 0, h0 = 0, h1 = 0, h2 = 0;
    for (const v of rows) { const p = squash(a + b * v.x), d = p - +v.late, w = p * (1 - p); g0 += d; g1 += d * v.x; h0 += w; h1 += w * v.x; h2 += w * v.x * v.x; }
    const det = h0 * h2 - h1 * h1;
    a -= (h2 * g0 - h1 * g1) / det; b -= (h0 * g1 - h1 * g0) / det;
  }
  const meanX = rows.reduce((s, v) => s + v.x, 0) / rows.length;
  return { a, b, meanX, sdX: Math.sqrt(rows.reduce((s, v) => s + (v.x - meanX) ** 2, 0) / rows.length), said: rows.reduce((s, v) => s + squash(a + b * v.x), 0) / rows.length, learnedAt: at };
}
const cost = (rows: Invoice[], chance: (v: Invoice) => number) => rows.reduce((s, v) => s + (chance(v) * LATE > CALL ? CALL : v.p * LATE), 0);

export interface Month { m: number; extra: number; said: number; late: number; x: number; rang: Alarm[]; retrained: boolean }
/** Run the 18 months. An alarm that is switched on leads to retraining before the next month. */
const memo = new Map<string, Month[]>();
export function run(c: Change, watch: Watch): Month[] {
  const key = c + ALARMS.map((a) => +watch[a]).join("");
  let r = memo.get(key);
  if (!r) memo.set(key, (r = simulate(c, watch)));
  return r;
}
function simulate(c: Change, watch: Watch): Month[] {
  let model = learn(c, 1);
  const out: Month[] = [], saidBy: Model[] = [];
  for (let m = 1; m <= MONTHS; m++) {
    const rows = month(c, m), used = model, say = (v: Invoice, w = used) => squash(w.a + w.b * v.x);
    saidBy[m] = used;
    const x = rows.reduce((s, v) => s + v.x, 0) / PER_MONTH, said = rows.reduce((s, v) => s + say(v), 0) / PER_MONTH;
    const rang: Alarm[] = [];
    if (Math.abs(x - used.meanX) > 0.15 * used.sdX) rang.push("inputs");
    if (Math.abs(said - used.said) > 0.04) rang.push("outputs");
    const known = m - DELAY;
    if (known >= 1 && known >= used.learnedAt - DELAY) {
      const old = month(c, known), w = saidBy[known];
      if (Math.abs(old.reduce((s, v) => s + +v.late - say(v, w), 0) / PER_MONTH) > 0.05) rang.push("answers");
    }
    const retrained = rang.some((a) => watch[a]);
    out.push({ m, x: Math.exp(x), said, late: rows.filter((v) => v.late).length / PER_MONTH, extra: cost(rows, (v) => say(v)) - cost(rows, (v) => v.p), rang, retrained });
    if (retrained) model = learn(c, m + 1);
  }
  return out;
}
export const total = (r: Month[]) => Math.round(r.reduce((s, d) => s + d.extra, 0));
export const NOTHING: Watch = { inputs: false, outputs: false, answers: false };
/** First month in which this alarm rings if nobody ever retrains. */
export const first = (c: Change, a: Alarm) => run(c, NOTHING).find((d) => d.rang.includes(a))?.m ?? null;

export interface State { change: Change; watch: Watch; shown: number; guess: string | null; revealed: boolean }
export type Action = { type: "guess"; value: string } | { type: "change"; value: Change } | { type: "watch"; value: Alarm } | { type: "next"; by: number } | { type: "restart" } | { type: "reset" };
export const init = (): State => ({ change: "habits", watch: NOTHING, shown: 5, guess: null, revealed: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.value };
    case "change": return { ...s, change: a.value, shown: 5 };
    case "watch": return { ...s, watch: { ...s.watch, [a.value]: !s.watch[a.value] } };
    case "next": { const shown = Math.min(MONTHS, s.shown + a.by); return { ...s, shown, revealed: s.revealed || (s.change === "habits" && shown >= TURN + DELAY) }; }
    case "restart": return { ...s, shown: 5 };
    case "reset": return init();
  }
}
