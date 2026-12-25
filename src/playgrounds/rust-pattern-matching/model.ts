// Pattern matching playground: a webhook sender decides what to do after each delivery attempt.
//
// Purpose. After this, the reader can answer: "When my enum gets a new variant, will the compiler
// show me the places to update, and what in my match decides that?" A match is a map of every
// possible value. The compiler demands that every cell of the map is claimed by an arm, and a
// catch-all claims cells that do not exist yet, so a new variant is taken without a word.
//
// The reader edits the arms and sees the map, the compiler's verdict, and what the match does to
// one delivery. tests/rust-pattern-matching.test.ts checks the rules below against the scenarios;
// the verdicts were also compared with rustc 1.90 for all 6,065 arm lists a reader can build.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type ArmId = "done" | "late" | "client" | "retry" | "limited" | "all";
export const ARMS: ArmId[] = ["done", "late", "client", "retry", "limited", "all"];
/** What the retry arm says about the number of tries. */
export type Cond = "any" | "range" | "guard";
export type Does = "done" | "giveUp" | "backoff" | "wait";
export type Row = "delivered" | "refused4" | "refusedOther" | "timedOut" | "unreachable" | "rateLimited";
/** Columns: 0 = "0..=4" tries so far, 1 = "5.." tries. */
export type Col = 0 | 1;
export const COLS: Col[] = [0, 1];
export const COL_NAME = ["0..=4", "5.."];
export const ROW_NAME: Record<Row, string> = {
  delivered: "Delivered", refused4: "Refused 4xx", refusedOther: "Refused, other", timedOut: "TimedOut", unreachable: "Unreachable", rateLimited: "RateLimited",
};
export const DOES: Record<ArmId, Does> = { done: "done", late: "giveUp", client: "giveUp", retry: "backoff", limited: "wait", all: "backoff" };
export const DOES_NAME: Record<Does, string> = { done: "done", giveUp: "give up", backoff: "back off", wait: "wait as told" };

const RETRY_TAIL: Record<Cond, string> = { any: "_)", range: "0..=4)", guard: "n) if n < 5" };
export function armText(id: ArmId, cond: Cond): string {
  switch (id) {
    case "done": return "(Delivered, _) => Done";
    case "late": return "(_, 5..) => GiveUp";
    case "client": return "(Refused { status: 400..=499 }, _) => GiveUp";
    case "retry": return `(Refused { .. } | TimedOut | Unreachable, ${RETRY_TAIL[cond]} => RetryIn(backoff)`;
    case "limited": return "(RateLimited { wait }, _) => RetryIn(wait)";
    case "all": return "_ => RetryIn(backoff)";
  }
}

export const rows = (variant: boolean): Row[] =>
  variant ? ["delivered", "refused4", "refusedOther", "timedOut", "unreachable", "rateLimited"] : ["delivered", "refused4", "refusedOther", "timedOut", "unreachable"];

/** Does the arm take this cell when the program runs? */
export function takes(id: ArmId, cond: Cond, row: Row, col: Col): boolean {
  switch (id) {
    case "done": return row === "delivered";
    case "late": return col === 1;
    case "client": return row === "refused4";
    case "retry": return row !== "delivered" && row !== "rateLimited" && (cond === "any" || col === 0);
    case "limited": return row === "rateLimited";
    case "all": return true;
  }
}
/** The compiler does not count an arm with a guard: it never works out what the condition means. */
export const counts = (id: ArmId, cond: Cond) => !(id === "retry" && cond === "guard");

export interface Cell { row: Row; col: Col; /** index of the first arm that takes it at run time, or -1 */ arm: number; /** is the cell covered as far as the compiler can tell? */ covered: boolean }
export interface Verdict { cells: Cell[]; missing: string[]; unreachable: number[]; compiles: boolean }

export function check(arms: ArmId[], cond: Cond, variant: boolean): Verdict {
  const cells: Cell[] = rows(variant).flatMap((row) => COLS.map((col) => ({
    row, col, arm: arms.findIndex((a) => takes(a, cond, row, col)), covered: arms.some((a) => counts(a, cond) && takes(a, cond, row, col)),
  })));
  const missing = rows(variant).flatMap((row) => {
    const open = cells.filter((c) => c.row === row && !c.covered);
    if (open.length === 2) return [`(${ROW_NAME[row]}, _)`];
    return open.map((c) => `(${ROW_NAME[row]}, ${COL_NAME[c.col]})`);
  });
  const unreachable = arms.flatMap((a, i) => {
    const mine = cells.filter((c) => takes(a, cond, c.row, c.col));
    return mine.every((c) => arms.slice(0, i).some((b) => counts(b, cond) && takes(b, cond, c.row, c.col))) ? [i] : [];
  });
  return { cells, missing, unreachable, compiles: missing.length === 0 };
}

/* ---------------- one delivery to a receiver that is over its limit ---------------- */

export const LIMIT_SECONDS = 60;
export const backoff = (tries: number) => 2 ** tries;
export interface Try { at: number; got: Row; does: Does; next: number | null }
export interface Run { tries: Try[]; delivered: boolean }

/** The receiver answers 429 with "wait 60 s" until the minute is over. */
export function deliver(arms: ArmId[], cond: Cond, variant: boolean): Run | null {
  const v = check(arms, cond, variant);
  if (!v.compiles) return null;
  const out: Try[] = [];
  let at = 0;
  for (let tries = 1; tries <= 12; tries++) {
    // before the variant existed, the client reported a 429 as Refused { status: 429 }
    const got: Row = at >= LIMIT_SECONDS ? "delivered" : variant ? "rateLimited" : "refused4";
    const cell = v.cells.find((c) => c.row === got && c.col === (tries >= 5 ? 1 : 0))!;
    const does = DOES[arms[cell.arm]];
    const next = does === "backoff" ? at + backoff(tries) : does === "wait" ? LIMIT_SECONDS : null;
    out.push({ at, got, does, next });
    if (next === null) break;
    at = next;
  }
  return { tries: out, delivered: out[out.length - 1].got === "delivered" && out[out.length - 1].does === "done" };
}

/* ---------------- the playground ---------------- */

export type Guess = "error" | "warning" | "nothing";
export const ANSWER: Guess = "nothing";

export interface State {
  arms: ArmId[];
  cond: Cond;
  variant: boolean;
  guess: Guess | null;
  /** the variant was added, or stood, while a catch-all was in the match */
  sawSilence: boolean;
  /** the compiler named RateLimited as missing */
  sawError: boolean;
  /** latest results with the catch-all taking RateLimited, and with an arm of its own */
  swallowed: Run | null;
  handled: Run | null;
  run: Run | null;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "variant" }
  | { type: "add"; id: ArmId }
  | { type: "remove"; i: number }
  | { type: "up"; i: number }
  | { type: "cond"; cond: Cond }
  | { type: "deliver" }
  | { type: "reset" };

export const init = (): State => ({
  arms: ["done", "late", "client", "all"], cond: "any", variant: false, guess: null, sawSilence: false, sawError: false, swallowed: null, handled: null, run: null,
});

function look(s: State): State {
  if (!s.variant) return { ...s, run: null };
  const v = check(s.arms, s.cond, true);
  const early = v.cells.find((c) => c.row === "rateLimited" && c.col === 0)!;
  return { ...s, run: null, sawSilence: s.sawSilence || (v.compiles && s.arms[early.arm] === "all"), sawError: s.sawError || !early.covered };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.sawSilence ? s : { ...s, guess: a.guess };
    case "variant": return s.variant ? s : look({ ...s, variant: true });
    case "add": return s.arms.includes(a.id) || (a.id === "limited" && !s.variant) ? s : look({ ...s, arms: [...s.arms, a.id] });
    case "remove": return look({ ...s, arms: s.arms.filter((_, i) => i !== a.i) });
    case "up": {
      if (a.i < 1 || a.i >= s.arms.length) return s;
      const arms = [...s.arms];
      [arms[a.i - 1], arms[a.i]] = [arms[a.i], arms[a.i - 1]];
      return look({ ...s, arms });
    }
    case "cond": return look({ ...s, cond: a.cond });
    case "deliver": {
      const run = deliver(s.arms, s.cond, s.variant);
      if (!run) return s;
      if (!s.variant) return { ...s, run };
      return run.tries[0].does === "wait" ? { ...s, run, handled: run } : run.tries[0].does === "backoff" ? { ...s, run, swallowed: run } : { ...s, run };
    }
    case "reset": return init();
  }
}
