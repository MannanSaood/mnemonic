// After this, the reader can answer: why can a decision be fair in one sense and unfair in another?
// (If groups repay at different rates, an honest score cannot give the same line, the same share of
// approvals and the same chance for good customers all at once. Somebody has to choose.)
//
// Two invented groups of 1,000 people. The score is honest in both: of those with 70%, 70% repay.

export const GROUPS = ["north", "south"] as const;
export type Group = (typeof GROUPS)[number];
export const SIZE = 1000, GAIN = 300, LOSS = 1000, NEAR = 0.03;
/** Scores in steps of 5%. A person with score i has a chance of (i + 0.5) × 5% of repaying. */
export const STEPS = 20;
export const chance = (i: number) => (i + 0.5) / STEPS;
const bell = (a: number, b: number): number[] => {
  const w = Array.from({ length: STEPS }, (_, i) => chance(i) ** (a - 1) * (1 - chance(i)) ** (b - 1)), all = w.reduce((s, v) => s + v, 0);
  return w.map((v) => (SIZE * v) / all);
};
const NORTH = bell(6.4, 1.8), SOUTH = bell(4.6, 2.6);
export const people = (g: Group, same: boolean) => (g === "north" || same ? NORTH : SOUTH);

export interface Result { approved: number; good: number; lost: number; money: number; base: number }
/** Everyone with a score at or above the line gets the loan. */
export function outcome(g: Group, line: number, same: boolean): Result {
  const n = people(g, same), sum = (f: (v: number, i: number) => number) => n.reduce((s, v, i) => s + f(v, i), 0), on = (i: number) => i >= line;
  const repay = sum((v, i) => v * chance(i)), paid = sum((v, i) => (on(i) ? v * chance(i) : 0)), all = sum((v, i) => (on(i) ? v : 0));
  return { approved: all / SIZE, good: paid / repay, lost: all - paid, money: paid * GAIN - (all - paid) * LOSS, base: repay / SIZE };
}
export const RULES = ["line", "approved", "good"] as const;
export type Rule = (typeof RULES)[number];
export interface Lines { north: number; south: number }
export function fair(l: Lines, same: boolean): Record<Rule, boolean> & { money: number } {
  const a = outcome("north", l.north, same), b = outcome("south", l.south, same);
  return { line: l.north === l.south, approved: Math.abs(a.approved - b.approved) <= NEAR, good: Math.abs(a.good - b.good) <= NEAR, money: a.money + b.money };
}
/** All pairs of lines at which every rule holds and the bank does not lose money, leaving out "nobody". */
export function solutions(same: boolean): Lines[] {
  const out: Lines[] = [];
  for (let north = 0; north < STEPS; north++) for (let south = 0; south < STEPS; south++) {
    const f = fair({ north, south }, same);
    if (f.line && f.approved && f.good && f.money > 0) out.push({ north, south });
  }
  return out;
}

export interface State { lines: Lines; same: boolean; guess: string | null; met: Rule[]; moved: boolean }
export type Action = { type: "guess"; value: string } | { type: "line"; group: Group; value: number } | { type: "both"; value: number } | { type: "same" } | { type: "reset" };
export const START = 14;
export const init = (): State => ({ lines: { north: START, south: START }, same: false, guess: null, met: [], moved: false });
const note = (s: State): State => {
  const f = fair(s.lines, s.same);
  return { ...s, met: s.same ? s.met : RULES.filter((r) => s.met.includes(r) || (f[r] && f.money > 0)) };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.moved ? s : { ...s, guess: a.value };
    case "line": return note({ ...s, moved: true, lines: { ...s.lines, [a.group]: a.value } });
    case "both": return note({ ...s, moved: true, lines: { north: a.value, south: a.value } });
    case "same": return note({ ...s, moved: true, same: !s.same });
    case "reset": return init();
  }
}
