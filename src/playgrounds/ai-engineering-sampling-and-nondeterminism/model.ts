// After this, the reader can answer: why does one prompt give different answers, what does
// temperature change, and why can temperature 0 still differ from run to run?
// The "model" is a small table of scores written by hand. The softmax, the sampling and the
// 32-bit additions are real.

/** Next-token scores after "Your refund will arrive in". */
export const SCORES = [
  { token: "5", z: 3.0 }, { token: "five", z: 2.5 }, { token: "3", z: 1.7 }, { token: "a", z: 1.2 },
  { token: "about", z: 0.6 }, { token: "10", z: 0.2 }, { token: "time", z: -0.8 }, { token: "Berlin", z: -2.5 },
] as const;

export interface Odds { token: string; p: number; kept: boolean }
/** Softmax with temperature, then nucleus (top-p) filtering. Temperature 0 means: take the largest. */
export function odds(temperature: number, topP: number): Odds[] {
  if (temperature === 0) return SCORES.map((s, i) => ({ token: s.token, p: i === 0 ? 1 : 0, kept: i === 0 }));
  const e = SCORES.map((s) => Math.exp(s.z / temperature)), sum = e.reduce((a, b) => a + b, 0);
  let before = 0;
  const raw = e.map((v, i) => { const p = v / sum, kept = i === 0 || before < topP - 1e-12; before += p; return { token: SCORES[i].token as string, p, kept }; });
  const left = raw.reduce((a, r) => a + (r.kept ? r.p : 0), 0);
  return raw.map((r) => ({ ...r, p: r.kept ? r.p / left : 0 }));
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function draw(o: Odds[], times: number, seed: number): number[] {
  const r = rng(seed), hits = o.map(() => 0);
  for (let i = 0; i < times; i++) {
    let x = r(), k = 0;
    while (k < o.length - 1 && x >= o[k].p) { x -= o[k].p; k++; }
    while (!o[k].kept) k--;
    hits[k]++;
  }
  return hits;
}

// ---- Temperature 0: a near tie decided by the order of 32-bit additions ----
const PIECES = 96;
const f = Math.fround;
/** Adds the pieces in groups, the way a server splits work when it handles `batch` requests together. */
export function score32(pieces: number[], batch: number): number {
  let total = f(0);
  for (let i = 0; i < pieces.length; i += batch) {
    let part = f(0);
    for (const p of pieces.slice(i, i + batch)) part = f(part + f(p));
    total = f(total + part);
  }
  return total;
}
function pieces(seed: number) { const r = rng(seed); return Array.from({ length: PIECES }, () => f((r() - 0.45) * 3)); }
/** The same numbers in another order: with exact arithmetic the two scores would be equal. */
const shuffled = (a: number[], seed: number) => { const r = rng(seed), b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const TIE1 = pieces(11), TIE1B = shuffled(TIE1, 5), TIE2 = pieces(23), TIE2B = shuffled(TIE2, 9);
export const near = (batch: number, which: 1 | 2 = 1) => { const a = which === 1 ? TIE1 : TIE2, b = which === 1 ? TIE1B : TIE2B; return { a: score32(a, batch), b: score32(b, batch) }; };

const START = ["Your", "refund", "will", "arrive", "in"];
export function answerAt0(batch: number): string[] {
  const one = near(batch, 1), two = near(batch, 2);
  const days = one.a >= one.b ? ["5", "business", "days."] : ["five", "business", "days."];
  const end = two.a >= two.b ? ["We", "will", "email", "you", "when", "it", "is", "sent."] : ["We", "will", "send", "you", "an", "email."];
  return [...START, ...days, ...end];
}
export const BATCHES = [1, 2, 3, 5, 8, 13, 21, 32] as const;
export interface Answer { text: string; runs: number; batches: number[] }
export function runAt0(times: number, alone: boolean, seed: number): Answer[] {
  const r = rng(seed), out = new Map<string, Answer>();
  for (let i = 0; i < times; i++) {
    const batch = alone ? 1 : BATCHES[Math.floor(r() * BATCHES.length)];
    const text = answerAt0(batch).join(" "), a = out.get(text) ?? { text, runs: 0, batches: [] };
    a.runs++; if (!a.batches.includes(batch)) a.batches.push(batch);
    out.set(text, a);
  }
  return [...out.values()].sort((a, b) => b.runs - a.runs);
}
export function firstSplit(answers: Answer[]): number {
  if (answers.length < 2) return -1;
  const w = answers.map((a) => a.text.split(" "));
  for (let i = 0; ; i++) if (new Set(w.map((x) => x[i])).size > 1) return i + 1;
}
export const EXACT = answerAt0(1).join(" ");
export const exactOk = (t: string) => t === EXACT;
export const factOk = (t: string) => /\b(5|five) business days\b/.test(t);

export const RUNS = 20;
export interface State { tab: "warm" | "zero"; temperature: number; topP: number; hits: number[] | null; seed: number; alone: boolean; answers: Answer[] | null; prediction: string | null; revealed: boolean }
export type Action =
  | { type: "predict"; value: string } | { type: "tab"; tab: State["tab"] } | { type: "temperature"; value: number } | { type: "topP"; value: number }
  | { type: "draw" } | { type: "send" } | { type: "alone"; alone: boolean } | { type: "reset" };
export const init = (): State => ({ tab: "zero", temperature: 1, topP: 1, hits: null, seed: 1, alone: false, answers: null, prediction: null, revealed: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "tab": return { ...s, tab: a.tab };
    case "temperature": return { ...s, temperature: a.value, hits: null };
    case "topP": return { ...s, topP: a.value, hits: null };
    case "draw": return { ...s, seed: s.seed + 1, hits: draw(odds(s.temperature, s.topP), 100, s.seed + 1) };
    case "send": return { ...s, revealed: true, seed: s.seed + 1, answers: runAt0(RUNS, s.alone, s.seed + 1) };
    case "alone": return { ...s, alone: a.alone, answers: s.answers ? runAt0(RUNS, a.alone, s.seed) : null };
    case "reset": return init();
  }
}
