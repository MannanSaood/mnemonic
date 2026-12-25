// Local-optimisation playground: nine steps of a receipt rule, and the choice for some of them to
// use a result that is already there instead of working it out.
//
// Purpose. After this, the reader can answer: "When may a compiler skip a calculation?" When an
// earlier one has the same operation on the same values. Equal text is no proof, since a name can
// be given a new value in between, and different text can still be the same calculation.
//
// The parts are real: the block is run by a small interpreter for two orders, with the reader's
// choices in place, and the value numbers are handed out by the method compilers use. One
// simplification: the cost of a step is a fixed number, 3 for a multiplication and 1 for + and -.

export type Arg = string | number;
export type Op = "+" | "-" | "*" | "copy";
export interface Ins { line: number; dst: string; op: Op; a: Arg; b?: Arg; offer?: Arg }
export const BLOCK: Ins[] = [
  { line: 1, dst: "full", op: "*", a: "price", b: "qty" },
  { line: 2, dst: "price", op: "-", a: "price", b: "coupon" },
  { line: 3, dst: "net", op: "*", a: "price", b: "qty", offer: "full" },
  { line: 4, dst: "saved", op: "-", a: "full", b: "net" },
  { line: 5, dst: "unit", op: "copy", a: "price" },
  { line: 6, dst: "line", op: "*", a: "qty", b: "unit", offer: "net" },
  { line: 7, dst: "rate", op: "+", a: 4, b: 1, offer: 5 },
  { line: 8, dst: "points", op: "*", a: "line", b: "rate" },
  { line: 9, dst: "undo", op: "*", a: "net", b: 5, offer: "points" },
];
export const OFFERS = BLOCK.filter((i) => i.offer !== undefined).map((i) => i.line);
export const RESULTS = ["net", "saved", "points", "undo"] as const;
export type Result = (typeof RESULTS)[number];
export const ORDERS = [
  { name: "Order without a coupon", inputs: { price: 1000, qty: 3, coupon: 0 } },
  { name: "Order with a coupon of 200", inputs: { price: 1000, qty: 3, coupon: 200 } },
];

export const block = (coupon: boolean) => BLOCK.filter((i) => coupon || i.line !== 2);
export const text = (i: Ins) => (i.op === "copy" ? `${i.a}` : `${i.a} ${i.op} ${i.b}`);
const COST: Record<Op, number> = { "*": 3, "+": 1, "-": 1, copy: 0 };
const calc = (op: Op, a: number, b: number) => (op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : a);

/** Runs the block. The lines in `skip` take the result on offer instead of computing. */
export function run(code: Ins[], inputs: Record<string, number>, skip: number[]): Record<Result, number> {
  const env: Record<string, number> = { ...inputs };
  const read = (x: Arg) => (typeof x === "number" ? x : env[x]);
  for (const i of code) env[i.dst] = skip.includes(i.line) ? read(i.offer!) : calc(i.op, read(i.a), read(i.b ?? 0));
  return Object.fromEntries(RESULTS.map((r) => [r, env[r]])) as Record<Result, number>;
}
export const work = (code: Ins[], skip: number[]) => code.reduce((n, i) => n + (skip.includes(i.line) ? 0 : COST[i.op]), 0);

/** Same text as an earlier line: the tempting rule. */
export function byText(code: Ins[]): number[] {
  const seen = new Set<string>(), skip: number[] = [];
  for (const i of code) { if (i.op !== "copy" && seen.has(text(i))) skip.push(i.line); seen.add(text(i)); }
  return skip;
}

export interface Numbered { line: number; a: number; b: number | null; dst: number }
/** Value numbering: a number per value. A name has the number of the value it holds right now. */
export function byValue(code: Ins[]): { rows: Numbered[]; skip: number[] } {
  let last = 0;
  const holds = new Map<Arg, number>(), constant = new Map<number, number>(), seen = new Map<string, { n: number; name: string }>();
  const num = (x: Arg) => {
    if (!holds.has(x)) { holds.set(x, ++last); if (typeof x === "number") constant.set(last, x); }
    return holds.get(x)!;
  };
  const rows: Numbered[] = [], skip: number[] = [];
  for (const i of code) {
    const a = num(i.a);
    if (i.op === "copy") { holds.set(i.dst, a); rows.push({ line: i.line, a, b: null, dst: a }); continue; }
    const b = num(i.b!), ca = constant.get(a), cb = constant.get(b);
    let n: number;
    if (ca !== undefined && cb !== undefined) { n = num(calc(i.op, ca, cb)); skip.push(i.line); }
    else {
      const key = `${i.op} ${(i.op === "-" ? [a, b] : [a, b].sort((x, y) => x - y)).join(" ")}`, old = seen.get(key);
      n = old ? old.n : ++last;
      if (old && holds.get(old.name) === n) skip.push(i.line); else seen.set(key, { n, name: i.dst });
    }
    holds.set(i.dst, n);
    rows.push({ line: i.line, a, b, dst: n });
  }
  return { rows, skip };
}

export interface Outcome { orders: { got: Record<Result, number>; want: Record<Result, number>; ok: boolean }[]; work: number; before: number }
export function outcome(coupon: boolean, skip: number[]): Outcome {
  const code = block(coupon);
  const orders = ORDERS.map(({ inputs }) => {
    const got = run(code, inputs, skip), want = run(code, inputs, []);
    return { got, want, ok: RESULTS.every((r) => got[r] === want[r]) };
  });
  return { orders, work: work(code, skip), before: work(code, []) };
}

/* ---------------- playground state ---------------- */

export type GoalId = "hidden" | "best" | "text" | "moved";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "hidden", text: "Find a choice that is right for one order and wrong for the other." },
  { id: "best", text: "Get the work down to 11 with both orders right." },
  { id: "text", text: "Let the compiler compare the text and see what it picks." },
  { id: "moved", text: "Take line 2 out and find out what may be skipped now." },
];
export interface State { coupon: boolean; skip: number[]; numbers: boolean; ran: Outcome | null; by: "you" | "text" | "value"; goals: Record<GoalId, boolean>; best: number | null }
export type Action = { type: "toggle"; line: number } | { type: "coupon" } | { type: "run" } | { type: "text" } | { type: "value" } | { type: "reset" };
export const init = (): State => ({ coupon: true, skip: [], numbers: false, ran: null, by: "you", goals: { hidden: false, best: false, text: false, moved: false }, best: null });

function show(s: State, skip: number[], by: State["by"]): State {
  const ran = outcome(s.coupon, skip), oks = ran.orders.filter((o) => o.ok).length, goals = { ...s.goals };
  if (oks === 1) goals.hidden = true;
  if (s.coupon && oks === 2 && ran.work === 11) goals.best = true;
  if (by === "text") goals.text = true;
  if (!s.coupon && oks === 2 && skip.includes(3)) goals.moved = true;
  const best = oks === 2 && s.coupon ? Math.min(s.best ?? Infinity, ran.work) : s.best;
  return { ...s, skip, by, ran, goals, best, numbers: s.numbers || by === "value" };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "toggle": return { ...s, by: "you", ran: null, skip: OFFERS.filter((l) => (l === a.line) !== s.skip.includes(l)) };
    case "coupon": return { ...s, coupon: !s.coupon, by: "you", ran: null };
    case "run": return show(s, s.skip, "you");
    case "text": return show(s, byText(block(s.coupon)), "text");
    case "value": return show(s, byValue(block(s.coupon)).skip, "value");
    case "reset": return init();
  }
}
