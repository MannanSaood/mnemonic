// Shift-reduce playground: a stack, the tokens still to come, and two moves.
//
// Purpose. After this, the reader can answer: "What is a shift/reduce conflict?" A point where the
// parser may join what it has or read on first, with two different trees. A fixed habit is right
// for some formulas only. Comparing the two operators is right for all.
//
// The parser is real, for the grammar E = E op E | number. Each entry on the stack keeps its text
// with brackets, so the tree can be read off.

export type Op = "+" | "-" | "*";
export interface Item { op: Op | null; val: number; text: string }
export type Formula = "minus" | "plus" | "times";
export const FORMULAS: Record<Formula, { text: string; right: number }> = {
  minus: { text: "100 - 30 - 20", right: 50 },
  plus: { text: "100 + 30 + 20", right: 150 },
  times: { text: "100 - 2 * 30", right: 40 },
};
const isOp = (t: string): t is Op => t === "+" || t === "-" || t === "*";
export const tokens = (f: Formula): Item[] => FORMULAS[f].text.split(" ").map((t) => ({ op: isOp(t) ? t : null, val: isOp(t) ? 0 : Number(t), text: t }));

export type Move = "shift" | "reduce";
export interface Parse { stack: Item[]; rest: Item[]; log: { move: Move; choice: boolean; text: string }[] }
export const start = (f: Formula): Parse => ({ stack: [], rest: tokens(f), log: [] });
export const canShift = (p: Parse) => p.rest.length > 0;
export const canReduce = (p: Parse) => p.stack.length >= 3 && p.stack.at(-1)!.op === null;
export const conflict = (p: Parse) => canShift(p) && canReduce(p);
export const finished = (p: Parse) => p.rest.length === 0 && p.stack.length === 1;

const apply = (a: number, op: Op, b: number) => (op === "+" ? a + b : op === "-" ? a - b : a * b);
export function move(p: Parse, m: Move): Parse {
  const choice = conflict(p);
  if (m === "shift") {
    if (!canShift(p)) return p;
    return { stack: [...p.stack, p.rest[0]], rest: p.rest.slice(1), log: [...p.log, { move: m, choice, text: `read ${p.rest[0].text}` }] };
  }
  if (!canReduce(p)) return p;
  const [a, o, b] = p.stack.slice(-3), val = apply(a.val, o.op!, b.val);
  return { stack: [...p.stack.slice(0, -3), { op: null, val, text: `(${a.text} ${o.text} ${b.text})` }], rest: p.rest, log: [...p.log, { move: m, choice, text: `join ${a.text} ${o.text} ${b.text}` }] };
}

export type Driver = "shift" | "reduce" | "table";
export const DRIVERS: { id: Driver; name: string }[] = [
  { id: "shift", name: "Always shift" }, { id: "reduce", name: "Always reduce" }, { id: "table", name: "Compare the operators" },
];
const PREC: Record<Op, number> = { "+": 1, "-": 1, "*": 2 };
export function choose(p: Parse, d: Driver): Move {
  if (!conflict(p)) return canReduce(p) ? "reduce" : "shift";
  return d === "table" ? (PREC[p.stack.at(-2)!.op!] >= PREC[p.rest[0].op!] ? "reduce" : "shift") : d;
}
export function drive(f: Formula, d: Driver): Parse {
  let p = start(f);
  while (!finished(p)) p = move(p, choose(p, d));
  return p;
}

export type GoalId = "ninety" | "fifty" | "blind" | "all";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "ninety", text: "Let a fixed habit turn 100 - 30 - 20 into 90." },
  { id: "fifty", text: "Get 50 by hand." },
  { id: "blind", text: "Find the formula for which both habits give the same number." },
  { id: "all", text: "Find a driver that is right for all three formulas." },
];
export interface State { formula: Formula; p: Parse; by: "you" | Driver; seen: Partial<Record<string, number>>; goals: Record<GoalId, boolean> }
export type Action = { type: "formula"; formula: Formula } | { type: "move"; move: Move } | { type: "drive"; driver: Driver } | { type: "again" } | { type: "reset" };
export const init = (): State => ({ formula: "minus", p: start("minus"), by: "you", seen: {}, goals: { ninety: false, fifty: false, blind: false, all: false } });

function settle(s: State): State {
  if (!finished(s.p)) return s;
  const val = s.p.stack[0].val, seen = { ...s.seen, [`${s.by} ${s.formula}`]: val }, goals = { ...s.goals };
  if (s.by !== "you" && s.formula === "minus" && val === 90) goals.ninety = true;
  if (s.by === "you" && s.formula === "minus" && val === 50) goals.fifty = true;
  if (s.formula === "plus" && seen["shift plus"] !== undefined && seen["reduce plus"] !== undefined) goals.blind = true;
  if (DRIVERS.some((d) => (Object.keys(FORMULAS) as Formula[]).every((f) => seen[`${d.id} ${f}`] === FORMULAS[f].right))) goals.all = true;
  return { ...s, seen, goals };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "formula": return { ...s, formula: a.formula, p: start(a.formula), by: "you" };
    case "again": return { ...s, p: start(s.formula), by: "you" };
    case "move": return finished(s.p) ? s : settle({ ...s, p: move(s.p, a.move), by: "you" });
    case "drive": return settle({ ...s, p: drive(s.formula, a.driver), by: a.driver });
    case "reset": return init();
  }
}
