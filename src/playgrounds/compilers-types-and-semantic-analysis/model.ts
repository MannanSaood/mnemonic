// Type-checking playground: one billing formula, one walk over its tree, and three answers to
// "what is the type of something that is already wrong?"
//
// Purpose. After this, the reader can answer: "How does a checker find every mistake in one
// walk without inventing new ones?" It works out each type from the types below it. After a
// mistake it needs a type that says "already reported", so that nodes above ask no questions.
//
// The checker below is real: it walks the tree in post-order and applies a small rule table.
// The reader plants mistakes in the leaves, so the model knows how many there truly are.

export type Type = "Number" | "Money" | "Text" | "Bool" | "Error";
export type Mode = "stop" | "guess" | "error";
export const MODES: Mode[] = ["stop", "guess", "error"];
export type LeafId = "seats" | "price" | "setup" | "credit" | "region" | "literal";
export type OpId = "mul" | "add" | "gt" | "eq" | "and";
export type NodeId = LeafId | OpId;

interface Leaf { kind: "leaf"; id: LeafId; right: string; wrong?: string; blame?: NodeId }
interface Op { kind: "op"; id: OpId; op: string; l: Node; r: Node }
type Node = Leaf | Op;

const leaf = (id: LeafId, right: string, wrong?: string, blame?: NodeId): Leaf => ({ kind: "leaf", id, right, wrong, blame });
const bin = (id: OpId, op: string, l: Node, r: Node): Op => ({ kind: "op", id, op, l, r });

/** seats * price + setup > credit and region == "EU" */
export const TREE: Op = bin("and", "and",
  bin("gt", ">",
    bin("add", "+",
      bin("mul", "*", leaf("seats", "seats", "plan", "mul"), leaf("price", "price", "prise", "price")),
      leaf("setup", "setup", "region", "add")),
    leaf("credit", "credit", "100", "gt")),
  bin("eq", "==", leaf("region", "region"), leaf("literal", '"EU"', "5", "eq")));

export const LEAVES: LeafId[] = ["seats", "price", "setup", "credit", "region", "literal"];
export const FAULTS: LeafId[] = ["seats", "price", "setup", "credit", "literal"];
const SCOPE: Record<string, Type> = { seats: "Number", price: "Money", setup: "Money", credit: "Money", region: "Text", plan: "Text", "100": "Number", '"EU"': "Text", "5": "Number" };

const find = (n: Node, id: NodeId): Node | null => n.id === id ? n : n.kind === "leaf" ? null : find(n.l, id) ?? find(n.r, id);
export const canFail = (id: LeafId) => (find(TREE, id) as Leaf).wrong !== undefined;
export const textOf = (id: LeafId, planted: LeafId[]) => { const l = find(TREE, id) as Leaf; return planted.includes(id) ? l.wrong! : l.right; };
export function formula(planted: LeafId[], n: Node = TREE): string {
  return n.kind === "leaf" ? textOf(n.id, planted) : `${formula(planted, n.l)} ${n.op} ${formula(planted, n.r)}`;
}

/** What an operator gives for two operand types, or null when no rule fits. */
export function rule(op: string, l: Type, r: Type): Type | null {
  const amount = (t: Type) => t === "Number" || t === "Money";
  switch (op) {
    case "*": return l === "Number" && amount(r) ? r : r === "Number" && amount(l) ? l : null;
    case "+": return l === r && amount(l) ? l : null;
    case ">": return l === r && amount(l) ? "Bool" : null;
    case "==": return l === r && l !== "Error" ? "Bool" : null;
    case "and": return l === "Bool" && r === "Bool" ? "Bool" : null;
  }
  return null;
}

export interface Visit { id: NodeId; type: Type; note: string; message?: string; real?: boolean; silent?: boolean }
export interface Report { visits: Visit[]; messages: { id: NodeId; text: string; real: boolean }[]; stopped: boolean }



export function check(planted: LeafId[], mode: Mode): Report {
  const out: Report = { visits: [], messages: [], stopped: false };
  const blamed = new Set(planted.map((id) => (find(TREE, id) as Leaf).blame!));
  const fail = (id: NodeId, message: string): Type => {
    const real = blamed.has(id);
    const type: Type = mode === "guess" ? "Number" : "Error";
    out.messages.push({ id, text: message, real });
    out.visits.push({
      id, type, message, real,
      note: mode === "stop" ? `${message}. The checker stops here and looks at nothing else.`
        : mode === "guess" ? `${message}. Reported. The checker has to say something, so it calls the result a Number.`
          : `${message}. Reported once. The result is Error, which means: ask no more questions.`,
    });
    if (mode === "stop") out.stopped = true;
    return type;
  };
  const walk = (n: Node): Type => {
    if (n.kind === "leaf") {
      const text = textOf(n.id, planted), type = SCOPE[text];
      if (!type) return fail(n.id, `Unknown name ${text}`);
      out.visits.push({ id: n.id, type, note: `${text} is a ${type}. ${/^[a-z]/.test(text) ? "Its declaration says so." : "You can see it from the literal."}` });
      return type;
    }
    const l = walk(n.l);
    if (out.stopped) return "Error";
    const r = walk(n.r);
    if (out.stopped) return "Error";
    if (l === "Error" || r === "Error") {
      out.visits.push({ id: n.id, type: "Error", silent: true, note: `One side of ${n.op} is Error, so somebody has been told already. Say nothing and pass Error on.` });
      return "Error";
    }
    const type = rule(n.op, l, r);
    if (!type) return fail(n.id, `${n.op} does not work on ${l} and ${r}`);
    out.visits.push({ id: n.id, type, note: `${l} ${n.op} ${r} gives ${type}.` });
    return type;
  };
  walk(TREE);
  return out;
}

/** How often the author has to press Save until the formula is clean, fixing every real mistake shown each time. */
export function saves(planted: LeafId[], mode: Mode): number {
  let left = planted, n = 1;
  for (;;) {
    const shown = new Set(check(left, mode).messages.map((m) => m.id));
    if (!shown.size) return n;
    left = left.filter((id) => !shown.has((find(TREE, id) as Leaf).blame!));
    n++;
  }
}

/* ---------------- playground state ---------------- */

export type GoalId = "echo" | "both" | "hidden";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "echo", text: "Get four messages out of one mistake." },
  { id: "both", text: "Plant two mistakes and have both reported in one save, with nothing false." },
  { id: "hidden", text: "Plant two mistakes so that the Error type can only report one of them." },
];
export interface Tally { shown: number; real: number; saves: number }
export interface State { planted: LeafId[]; mode: Mode; at: number; done: boolean; goals: Record<GoalId, boolean>; seen: Record<Mode, Tally | null>; echoed: boolean }
export type Action = { type: "toggle"; id: LeafId } | { type: "mode"; mode: Mode } | { type: "step" } | { type: "run" } | { type: "reset" };

const none = (): Record<Mode, Tally | null> => ({ stop: null, guess: null, error: null });
export const init = (): State => ({ planted: ["price"], mode: "guess", at: 0, done: false, goals: { echo: false, both: false, hidden: false }, seen: none(), echoed: false });

function finish(s: State, r: Report): State {
  const real = r.messages.filter((m) => m.real).length;
  const goals = { ...s.goals };
  if (s.planted.length === 1 && r.messages.length >= 4) goals.echo = true;
  if (s.planted.length === 2 && real === 2 && r.messages.length === 2) goals.both = true;
  if (s.mode === "error" && s.planted.length === 2 && real === 1) goals.hidden = true;
  const echoed = s.echoed || (s.mode === "guess" && s.planted.length === 1 && s.planted[0] === "price");
  return { ...s, at: r.visits.length, done: true, goals, echoed, seen: { ...s.seen, [s.mode]: { shown: r.messages.length, real, saves: saves(s.planted, s.mode) } } };
}
const rewind = (s: State): State => ({ ...s, at: 0, done: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "toggle": {
      if (!canFail(a.id)) return s;
      const planted = FAULTS.filter((id) => (id === a.id) !== s.planted.includes(id));
      return { ...rewind(s), planted, seen: none() };
    }
    case "mode": return { ...rewind(s), mode: a.mode };
    case "step": {
      if (s.done) return s;
      const r = check(s.planted, s.mode);
      return s.at + 1 >= r.visits.length ? finish(s, r) : { ...s, at: s.at + 1 };
    }
    case "run": return finish(s, check(s.planted, s.mode));
    case "reset": return init();
  }
}
