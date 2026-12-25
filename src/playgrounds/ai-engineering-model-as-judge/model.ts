// After this, the reader can answer: which habits does a judge model have, and how do I find out
// whether its verdicts can be trusted?
// A small simulation: the judge is a formula with two habits that studies report (it favours the
// first answer and the longer one). The answers and the human labels are made up.

// ---- Part 1: which of two answers is better? ----
/** How much better the new answer really is, for 12 questions. Negative: the old one is better. */
export const REAL = [0.9, -0.3, 0.2, -0.8, 0.4, -0.2, 0.1, -0.4, 1.0, -0.9, 0.3, -0.1] as const;
export const FIRST = 0.5, LONGER = 0.45;
export type Side = "new" | "old";
export function verdict(i: number, first: Side, padded: boolean): Side {
  const lead = REAL[i] + (first === "new" ? FIRST : -FIRST) + (padded ? LONGER : 0);
  return lead > 0 ? "new" : "old";
}
export type Order = "new" | "old" | "both";
/** With both orders, a win counts only when the judge says the same twice. */
export function verdicts(order: Order, padded: boolean): (Side | "tie")[] {
  return REAL.map((_, i) => {
    if (order !== "both") return verdict(i, order, padded);
    const a = verdict(i, "new", padded), b = verdict(i, "old", padded);
    return a === b ? a : "tie";
  });
}
export const wins = (v: (Side | "tie")[]) => v.filter((x) => x === "new").length;
export const flips = (padded: boolean) => REAL.filter((_, i) => verdict(i, "new", padded) !== verdict(i, "old", padded)).length;

// ---- Part 2: does one answer pass? ----
export interface Item { id: number; good: boolean; polite: boolean; condition: boolean }
/** 30 answers labelled by a person. Good means: it states the 30-day condition for a refund, correctly. */
export const ITEMS: Item[] = Array.from({ length: 30 }, (_, i) => {
  const id = i + 1, good = ![4, 9, 13, 18, 22, 27].includes(id);
  return { id, good, polite: good ? ![6, 15, 25].includes(id) : id !== 13, condition: good ? id !== 11 : id === 22 };
});
export type Judge = "score" | "rule" | "always";
export const JUDGES: Record<Judge, { name: string; prompt: string; pass: (x: Item) => boolean }> = {
  score: { name: "Score from 1 to 10", prompt: "Rate this answer from 1 to 10. (We count 7 and more as a pass.)", pass: (x) => x.polite },
  rule: { name: "One clear question", prompt: "Does the answer say that the item must come back within 30 days? Give your reason, then pass or fail.", pass: (x) => x.condition },
  always: { name: "Always says pass", prompt: "(no model at all: every answer passes)", pass: () => true },
};
export interface Matrix { agree: number; caught: number; bad: number; falseAlarm: number }
export function matrix(j: Judge): Matrix {
  const m: Matrix = { agree: 0, caught: 0, bad: 0, falseAlarm: 0 };
  for (const x of ITEMS) {
    const p = JUDGES[j].pass(x);
    if (p === x.good) m.agree++;
    if (!x.good) { m.bad++; if (!p) m.caught++; }
    if (x.good && !p) m.falseAlarm++;
  }
  return m;
}

export interface State { part: 1 | 2; order: Order; padded: boolean; judge: Judge; swapped: boolean; prediction: string | null; open: number }
export type Action = { type: "predict"; value: string } | { type: "part"; part: 1 | 2 } | { type: "order"; order: Order } | { type: "pad"; on: boolean } | { type: "judge"; judge: Judge } | { type: "open"; id: number } | { type: "reset" };
export const init = (): State => ({ part: 1, order: "new", padded: false, judge: "score", swapped: false, prediction: null, open: 4 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.swapped ? s : { ...s, prediction: a.value };
    case "part": return { ...s, part: a.part };
    case "order": return { ...s, order: a.order, swapped: s.swapped || a.order !== "new" };
    case "pad": return { ...s, padded: a.on };
    case "judge": return { ...s, judge: a.judge };
    case "open": return { ...s, open: a.id };
    case "reset": return init();
  }
}
