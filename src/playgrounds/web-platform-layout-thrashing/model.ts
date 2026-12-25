// Purpose: after this, the reader can answer "how many layouts does this loop need, and how do I get to one?"
// Insight: a write only marks the layout as out of date. A read after a write has to lay out at once. So the
// same calls cost one layout when they are grouped and one for each row when they are mixed.
//
// The view runs these plans on a real table and measures the time. This model counts the layouts.

export type Plan = "mixed" | "reads" | "writes";
export type Prop = "height" | "color" | "transform";
export type Call = "read" | "write";
export const PLANS: Plan[] = ["mixed", "reads", "writes"];

/** The calls of a script, in order. */
export function calls(plan: Plan, rows: number): Call[] {
  if (plan === "mixed") return Array.from({ length: rows * 2 }, (_, i) => (i % 2 ? "write" : "read"));
  const [a, b]: Call[] = plan === "reads" ? ["read", "write"] : ["write", "read"];
  return [...Array<Call>(rows).fill(a), ...Array<Call>(rows).fill(b)];
}

/** Where a layout happens. The index calls.length stands for the end of the script. Only a height makes the layout out of date. */
export function layoutsAt(list: Call[], prop: Prop): number[] {
  const at: number[] = [];
  let dirty = false;
  list.forEach((c, i) => {
    if (c === "write") dirty = prop === "height";
    else if (dirty) { at.push(i); dirty = false; }
  });
  if (dirty) at.push(list.length);
  return at;
}

export interface Run { plan: Plan; prop: Prop; rows: number; layouts: number; ms: number }
export interface State { plan: Plan; prop: Prop; rows: number; runs: Run[]; prediction: "one" | "two" | "each" | null }
export type Action =
  | { type: "plan"; plan: Plan }
  | { type: "prop"; prop: Prop }
  | { type: "rows"; rows: number }
  | { type: "ran"; ms: number }
  | { type: "predict"; value: "one" | "two" | "each" }
  | { type: "reset" };

export const init = (): State => ({ plan: "mixed", prop: "height", rows: 200, runs: [], prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "plan": return { ...s, plan: a.plan };
    case "prop": return { ...s, prop: a.prop };
    case "rows": return { ...s, rows: a.rows };
    case "ran": {
      const run: Run = { plan: s.plan, prop: s.prop, rows: s.rows, layouts: layoutsAt(calls(s.plan, s.rows), s.prop).length, ms: a.ms };
      return { ...s, runs: [...s.runs.filter((r) => r.plan !== run.plan || r.prop !== run.prop || r.rows !== run.rows), run] };
    }
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
