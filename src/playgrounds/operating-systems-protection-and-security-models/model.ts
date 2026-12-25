// Purpose: after this, the reader can answer "How can a program with its own rights be tricked by
// someone who lacks them, and what is the difference between a list on the file and a key in hand?"
// Insight: with a name, the system asks whether the helper may open the file. It never learns who
// wanted it. With an open handle, the caller's right was checked before the helper got it, and the
// handle is the right. A list answers "who can open this?" in one look, a key ring "what can this do?".

export type Who = "ana" | "raj" | "render" | "payrolljob";
export type Thing = "q3" | "plan" | "usage" | "payroll" | "templates";
export type Right = "" | "r" | "w" | "rw";
export const WHO: Who[] = ["ana", "raj", "render", "payrolljob"];
export const THINGS: Thing[] = ["q3", "plan", "usage", "payroll", "templates"];
export const NAME: Record<Who | Thing, string> = {
  ana: "ana", raj: "raj", render: "render", payrolljob: "payroll-job",
  q3: "q3.pdf", plan: "plan.pdf", usage: "usage.log", payroll: "payroll.csv", templates: "templates",
};
/** The access matrix. Render saves reports for everyone, so it may write into both report files. */
export const MATRIX: Record<Who, Record<Thing, Right>> = {
  ana: { q3: "rw", plan: "", usage: "", payroll: "", templates: "r" },
  raj: { q3: "", plan: "rw", usage: "", payroll: "r", templates: "r" },
  render: { q3: "w", plan: "w", usage: "w", payroll: "", templates: "r" },
  payrolljob: { q3: "", plan: "", usage: "", payroll: "rw", templates: "" },
};
export const mayWrite = (who: Who, what: Thing) => MATRIX[who][what].includes("w");

// ------------------------------------------------------------------ part 1: ana asks render to save

export type Way = "name" | "handle";
export type Target = Exclude<Thing, "templates">;
export const TARGETS: Target[] = ["q3", "plan", "usage", "payroll"];
export type Result = "saved" | "damaged" | "refused";
export interface Ask { way: Way; target: Target; checked: Who; result: Result; why: string }

/** Ana wants her report written to target. Whose right does the system look at? */
export function ask(way: Way, target: Target): Ask {
  const checked: Who = way === "name" ? "render" : "ana";
  const file = NAME[target];
  if (!mayWrite(checked, target)) return {
    way, target, checked, result: "refused",
    why: way === "handle" ? `Ana may not write ${file}, so she cannot open it. Render never gets a handle to it.` : `Render may not write ${file} either, so its open fails.`,
  };
  if (!mayWrite("ana", target)) return {
    way, target, checked, result: "damaged",
    why: `Render opened ${file} with its own right, and the report went over ${target === "usage" ? "everyone's billing records" : "Raj's plan"}. Nobody asked what Ana may do.`,
  };
  return { way, target, checked, result: "saved", why: way === "handle" ? `Ana opened ${file} herself and gave render the open handle. Render only wrote into it.` : `Render opened ${file} with its own right. It happens to be Ana's file, so nothing went wrong.` };
}

// ------------------------------------------------------------------ part 2: two ways to store it

export type Store = "lists" | "keys";
export type Question = { kind: "who"; thing: Thing } | { kind: "what"; who: Who };
export interface Answer { store: Store; q: Question; found: (Who | Thing)[]; looked: number }

/** A list belongs to one file and a key ring to one holder. Count how many must be read. */
export function answer(store: Store, q: Question): Answer {
  if (q.kind === "who") return { store, q, found: WHO.filter((w) => MATRIX[w][q.thing] !== ""), looked: store === "lists" ? 1 : WHO.length };
  return { store, q, found: THINGS.filter((t) => MATRIX[q.who][t] !== ""), looked: store === "keys" ? 1 : THINGS.length };
}
/** Was this cell read to answer the question? With the matrix split by column or by row, whole columns or rows are read. */
export function wasRead(a: Answer, who: Who, thing: Thing): boolean {
  if (a.q.kind === "who") return a.store === "keys" || thing === a.q.thing;
  return a.store === "lists" || who === a.q.who;
}

export type Guess = "refused" | "saved" | "overwritten";
export interface State {
  way: Way; asks: Ask[]; guess: Guess | null;
  store: Store; last: Answer | null; costs: Partial<Record<`${Store}-${Question["kind"]}`, number>>;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "way"; way: Way }
  | { type: "ask"; target: Target }
  | { type: "store"; store: Store }
  | { type: "question"; q: Question }
  | { type: "reset" };

export const init = (): State => ({ way: "name", asks: [], guess: null, store: "lists", last: null, costs: {} });
export const damaged = (s: State, way: Way) => s.asks.filter((a) => a.way === way && a.result === "damaged").length;
export const sawTrick = (s: State) => s.asks.some((a) => a.way === "name" && a.target === "usage");

const put = (s: State, store: Store, q: Question): State => {
  const last = answer(store, q);
  return { ...s, store, last, costs: { ...s.costs, [`${store}-${q.kind}`]: last.looked } };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "way": return { ...s, way: a.way };
    case "ask": return { ...s, asks: [...s.asks, ask(s.way, a.target)] };
    // changing the storage asks the same question again, so the two costs can be compared
    case "store": return s.last ? put(s, a.store, s.last.q) : { ...s, store: a.store };
    case "question": return put(s, s.store, a.q);
    case "reset": return init();
  }
}
