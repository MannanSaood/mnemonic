// The table of impls: a phone call is billed with four types and the operators * and +.
//
// Purpose. After this, the reader can answer: "Why does this line compile or not, and what is its
// type?" The types on both sides pick the impl. The impl alone fixes the Output. So one left side
// may have many right sides, and one pair can never have two outputs. A bare u64 has a row for
// everything, which is how a 10-minute call gets billed for 600 minutes.
//
// The error codes are what rustc 1.90 reports for these programs: E0369 if the left type has no
// impl of the operator, E0308 if it has exactly one, for another right side, E0277 if it has several,
// and E0119 for a second impl with the same inputs.

export type Ty = "PerMinute" | "Minutes" | "Seconds" | "Cents";
export type Op = "*" | "+";
export const TYPES: Ty[] = ["PerMinute", "Minutes", "Seconds", "Cents"];
export const RATE = 3;
export const FEE = 25;
export interface Impl { left: Ty; op: Op; right: Ty; out: Ty }
export interface Expr { left: Ty; op: Op; right: Ty }
export type Guess = "first" | "second" | "both" | "neither";
export const ANSWER: Guess = "first";

export const START: Impl[] = [
  { left: "PerMinute", op: "*", right: "Minutes", out: "Cents" },
  { left: "Cents", op: "+", right: "Cents", out: "Cents" },
];

export const valueOf = (t: Ty, minutes: number): number =>
  t === "PerMinute" ? RATE : t === "Minutes" ? minutes : t === "Seconds" ? minutes * 60 : FEE;

export const same = (a: Expr, b: Expr) => a.left === b.left && a.op === b.op && a.right === b.right;
export const find = (rows: Impl[], e: Expr) => rows.find((r) => same(r, e));
/** Is the expression a rate times a length? Only that has an amount that we can call right. */
export const isCharge = (e: Expr) => e.op === "*" && e.left === "PerMinute" && (e.right === "Minutes" || e.right === "Seconds");

export type Compiled =
  | { ok: true; out: Ty; value: number }
  | { ok: false; code: "E0369" | "E0308" | "E0277"; text: string };

export function compile(rows: Impl[], e: Expr, minutes: number): Compiled {
  const row = find(rows, e);
  if (row) {
    const l = valueOf(e.left, minutes), r = valueOf(e.right, minutes);
    // A sensible body: whoever writes PerMinute * Seconds → Cents divides by 60, rounding up.
    const value = e.op === "+" ? l + r : isCharge(e) && e.right === "Seconds" && row.out === "Cents" ? Math.ceil((l * r) / 60) : l * r;
    return { ok: true, out: row.out, value };
  }
  const others = rows.filter((r) => r.left === e.left && r.op === e.op);
  const verb = e.op === "*" ? `cannot multiply \`${e.left}\` by \`${e.right}\`` : `cannot add \`${e.right}\` to \`${e.left}\``;
  if (others.length === 0) return { ok: false, code: "E0369", text: verb };
  if (others.length === 1) return { ok: false, code: "E0308", text: `expected \`${others[0].right}\`, found \`${e.right}\`` };
  return { ok: false, code: "E0277", text: verb };
}

/** The same line when all four are a u64. */
export const plain = (e: Expr, minutes: number): number => {
  const l = valueOf(e.left, minutes), r = valueOf(e.right, minutes);
  return e.op === "+" ? l + r : l * r;
};
export const rightCharge = (minutes: number) => RATE * minutes;
export const dollars = (cents: number) => `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

export interface Try { id: string; e: Expr; ok: boolean; note: string; plain: number }
export interface State {
  rows: Impl[]; e: Expr; minutes: number;
  /** What the last button press led to. */
  last: null | { kind: "compile"; result: Compiled } | { kind: "written"; row: Impl } | { kind: "conflict"; have: Impl; want: Impl };
  tries: Try[]; conflicts: number; guess: Guess | null; revealed: boolean; done: string[];
}
export type Action =
  | { type: "guess"; guess: Guess } | { type: "left"; ty: Ty } | { type: "right"; ty: Ty } | { type: "op"; op: Op }
  | { type: "minutes"; n: number } | { type: "compile" } | { type: "write"; out: Ty } | { type: "remove"; i: number } | { type: "reset" };

export const CHALLENGES = [
  { id: "over", text: "Compile PerMinute * Seconds and see what the u64 version bills." },
  { id: "row", text: "Write the row that makes it compile, with the right amount." },
  { id: "twice", text: "Try to give one pair of types two different outputs." },
  { id: "none", text: "Find a line that u64 accepts and that should never get a row." },
];

export const init = (): State => ({
  rows: START, e: { left: "PerMinute", op: "*", right: "Seconds" }, minutes: 10, last: null, tries: [], conflicts: 0, guess: null, revealed: false, done: [],
});

const win = (s: State, id: string | false): string[] => (id && !s.done.includes(id) ? [...s.done, id] : s.done);
/** Pairs whose result means nothing in a billing program. */
export const senseless = (e: Expr) => (e.op === "+" ? e.left !== e.right : !isCharge(e) && !isCharge({ ...e, left: e.right, right: e.left }));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "left": return { ...s, e: { ...s.e, left: a.ty }, last: null };
    case "right": return { ...s, e: { ...s.e, right: a.ty }, last: null };
    case "op": return { ...s, e: { ...s.e, op: a.op }, last: null };
    case "minutes": return { ...s, minutes: Math.min(120, Math.max(1, Math.round(a.n) || 1)), last: null, tries: [] };
    case "remove": return { ...s, rows: s.rows.filter((_, i) => i !== a.i), last: null };
    case "compile": {
      const r = compile(s.rows, s.e, s.minutes);
      const id = `${s.e.left} ${s.e.op} ${s.e.right}`;
      const t: Try = { id, e: s.e, ok: r.ok, note: r.ok ? r.out : r.code, plain: plain(s.e, s.minutes) };
      let done = win(s, !r.ok && isCharge(s.e) && s.e.right === "Seconds" && "over");
      done = win({ ...s, done }, r.ok && isCharge(s.e) && s.e.right === "Seconds" && r.out === "Cents" && "row");
      done = win({ ...s, done }, !r.ok && senseless(s.e) && "none");
      return { ...s, last: { kind: "compile", result: r }, tries: [...s.tries.filter((x) => x.id !== id), t], done };
    }
    case "write": {
      const want: Impl = { ...s.e, out: a.out };
      const have = find(s.rows, s.e);
      if (have) return { ...s, last: { kind: "conflict", have, want }, conflicts: s.conflicts + 1, revealed: true, done: win(s, have.out !== a.out && "twice") };
      return { ...s, rows: [...s.rows, want], last: { kind: "written", row: want } };
    }
    case "reset": return init();
  }
}
