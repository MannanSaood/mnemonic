// Loop-optimisation playground: a payout loop, three batches, and the choice of what to work out
// once in front of the loop.
//
// Purpose. After this, the reader can answer: "When may a step leave a loop?" It has to give the
// same value on every turn, and it has to be fine to run it where it runs now. A division that
// the loop would have skipped crashes when it is moved in front of the test that skipped it.
//
// The parts are real: the loop is run step by step for every batch with the reader's choices in
// place. One simplification: every kind of step has a fixed cost, and tests and jumps are free.

export type StepId = "amount" | "cents" | "extra" | "share";
export type Place = "loop" | "front" | "if"; // "if": moved together with the test around it
export interface Line { id: StepId | "pay"; text: string; guard?: string; cost: number }
export const LINES: Line[] = [
  { id: "amount", text: "amount = list[i]", cost: 4 },
  { id: "cents", text: "cents = cost * 100", cost: 3 },
  { id: "extra", text: "extra = bonus / rows", cost: 25 },
  { id: "share", text: "share = cents / payers", guard: "if payers > 0", cost: 25 },
  { id: "pay", text: "pay(amount + extra - share)", cost: 2 },
];
const COST = Object.fromEntries(LINES.map((l) => [l.id, l.cost])) as Record<Line["id"], number>;

export interface Batch { id: "usual" | "free" | "empty"; name: string; rows: number; payers: number }
export const BATCHES: Batch[] = [
  { id: "usual", name: "1,000 rows, 4 of them pay the fee", rows: 1000, payers: 4 },
  { id: "free", name: "1,000 rows, nobody pays the fee", rows: 1000, payers: 0 },
  { id: "empty", name: "No rows today", rows: 0, payers: 0 },
];
const FEE = 6, BONUS = 50_000; // the fee is in whole units, the bonus in cents
const amountAt = (i: number) => 1000 + (i % 7) * 250;

export type Moves = Record<StepId, Place>;
export interface Outcome { paid: number; work: number; crash: string | null; turns: number }

/** Runs one batch. Steps in front run once, either before the loop's first test or right after it. */
export function run(b: Batch, m: Moves, afterTest: boolean): Outcome {
  const v = { amount: 0, cents: 0, extra: 0, share: 0 };
  const out: Outcome = { paid: 0, work: 0, crash: null, turns: 0 };
  const divide = (x: number, y: number, what: string) => { if (y === 0) throw new Error(`${what} divides by 0`); return Math.trunc(x / y); };
  const doStep = (id: StepId, i: number) => {
    out.work += COST[id];
    if (id === "amount") { if (i >= b.rows) throw new Error("list[0] does not exist"); v.amount = amountAt(i); }
    if (id === "cents") v.cents = FEE * 100;
    if (id === "extra") v.extra = divide(BONUS, b.rows, "extra");
    if (id === "share") v.share = divide(v.cents, b.payers, "share");
  };
  const ids = LINES.map((l) => l.id).filter((id): id is StepId => id !== "pay");
  const front = () => { for (const id of ids) if (m[id] === "front" || (m[id] === "if" && b.payers > 0)) doStep(id, 0); };
  try {
    if (!afterTest) front();
    if (afterTest && b.rows > 0) front();
    for (let i = 0; i < b.rows; i++) {
      for (const id of ids) if (m[id] === "loop" && (id !== "share" || b.payers > 0)) doStep(id, i);
      out.paid += v.amount + v.extra - v.share;
      out.work += COST.pay;
      out.turns++;
    }
  } catch (e) { out.crash = (e as Error).message; }
  return out;
}

const STAY: Moves = { amount: "loop", cents: "loop", extra: "loop", share: "loop" };
export const WANT = BATCHES.map((b) => run(b, STAY, false));
export type Verdict = "right" | "wrong" | "crash";
export const verdict = (o: Outcome, k: number): Verdict => (o.crash ? "crash" : o.paid === WANT[k].paid ? "right" : "wrong");
export const runAll = (m: Moves, afterTest: boolean) => BATCHES.map((b) => run(b, m, afterTest));

/** What a compiler that checks both conditions does. The test around share cannot fail, so it moves too. */
export const COMPILER: { moves: Moves; afterTest: boolean } = { moves: { amount: "loop", cents: "front", extra: "front", share: "if" }, afterTest: true };

/* ---------------- playground state ---------------- */

export type GoalId = "wrong" | "guard" | "empty" | "best";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "guard", text: "Crash the batch in which nobody pays the fee." },
  { id: "empty", text: "Crash the batch with no rows and no other batch." },
  { id: "wrong", text: "Pay wrong amounts without any crash in the first batch." },
  { id: "best", text: "Get the first batch down to about 6,000 with all three right." },
];
export interface State { moves: Moves; afterTest: boolean; ran: Outcome[] | null; goals: Record<GoalId, boolean>; best: number | null; crashes: number }
export type Action = { type: "move"; id: StepId; to: Place } | { type: "test" } | { type: "run" } | { type: "compiler" } | { type: "reset" };
export const init = (): State => ({ moves: { ...STAY }, afterTest: false, ran: null, goals: { wrong: false, guard: false, empty: false, best: false }, best: null, crashes: 0 });

function show(s: State): State {
  const ran = runAll(s.moves, s.afterTest), v = ran.map(verdict), goals = { ...s.goals };
  if (v[1] === "crash") goals.guard = true;
  if (v[2] === "crash" && v[0] !== "crash" && v[1] !== "crash") goals.empty = true;
  if (v[0] === "wrong") goals.wrong = true;
  const ok = v.every((x) => x === "right");
  if (ok && ran[0].work < 7000) goals.best = true;
  return { ...s, ran, goals, best: ok ? Math.min(s.best ?? Infinity, ran[0].work) : s.best, crashes: s.crashes + (v.includes("crash") ? 1 : 0) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "move": {
      const moves = { ...s.moves, [a.id]: a.to };
      // share is worked out from cents, so it cannot leave before cents does
      if (a.id === "share" && a.to !== "loop") moves.cents = "front";
      if (a.id === "cents" && a.to === "loop") moves.share = "loop";
      return { ...s, moves, ran: null };
    }
    case "test": return { ...s, afterTest: !s.afterTest, ran: null };
    case "run": return show(s);
    case "compiler": return show({ ...s, moves: { ...COMPILER.moves }, afterTest: COMPILER.afterTest });
    case "reset": return init();
  }
}
