// Method-dispatch playground: three classes, one object, and a rule for where super starts.
//
// Purpose. After this, the reader can answer: "Where does a super call start its search?" Above
// the class that contains the call. The class of the object cannot say it, because the object is
// the same in every method of the chain, and starting there loops as soon as there are three levels.
//
// The calls are really made: lookups walk the tables, and a frame limit stands in for a full stack.

export const CLASSES = ["Handler", "Retry", "Payment"] as const;
export type Cls = (typeof CLASSES)[number];
export const PARENT: Record<Cls, Cls | null> = { Handler: null, Retry: "Handler", Payment: "Retry" };
export const SAYS: Record<Cls, string> = { Handler: "sends the message", Retry: "allows 3 tries, calls super", Payment: "checks the amount, calls super" };
export type Rule = "object" | "owner";
export type Tables = "chain" | "copied";
export const LIMIT = 8;

export interface Defines { Retry: boolean; Payment: boolean }
export interface FrameRow { owner: Cls; via: "call" | "super"; start: Cls; looked: Cls[] }
export interface Run { frames: FrameRow[]; full: boolean; looks: number }

const has = (d: Defines, c: Cls) => c === "Handler" || d[c];

/** The class whose process is found when the search starts at `start`, and the tables looked into. */
export function find(d: Defines, start: Cls, tables: Tables): { owner: Cls; looked: Cls[] } {
  const looked: Cls[] = [];
  for (let k: Cls | null = start; k; k = PARENT[k]) {
    looked.push(k);
    if (has(d, k)) return { owner: k, looked: tables === "copied" ? [start] : looked };
  }
  throw new Error("Handler always has process");
}

export function call(d: Defines, object: Cls, rule: Rule, tables: Tables): Run {
  const frames: FrameRow[] = [];
  let start = object, via: FrameRow["via"] = "call";
  while (frames.length < LIMIT) {
    const { owner, looked } = find(d, start, tables);
    frames.push({ owner, via, start, looked });
    if (owner === "Handler") return { frames, full: false, looks: frames.reduce((n, f) => n + f.looked.length, 0) };
    start = PARENT[rule === "object" ? object : owner]!;
    via = "super";
  }
  return { frames, full: true, looks: frames.reduce((n, f) => n + f.looked.length, 0) };
}

export type GoalId = "loop" | "lucky" | "fixed" | "flat";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "loop", text: "Make the first rule fill the stack." },
  { id: "lucky", text: "Find an object for which the first rule runs two methods and is right." },
  { id: "fixed", text: "Get all three methods to run once each." },
  { id: "flat", text: "Make one lookup search three classes, and then the same call search one." },
];
export interface State { object: Cls; defines: Defines; rule: Rule; tables: Tables; run: Run | null; threeDeep: boolean; goals: Record<GoalId, boolean>; good: number; bad: boolean }
export type Action = { type: "object"; object: Cls } | { type: "define"; cls: "Retry" | "Payment" } | { type: "rule"; rule: Rule } | { type: "tables"; tables: Tables } | { type: "call" } | { type: "reset" };
export const init = (): State => ({ object: "Payment", defines: { Retry: true, Payment: true }, rule: "object", tables: "chain", run: null, threeDeep: false, goals: { loop: false, lucky: false, fixed: false, flat: false }, good: 0, bad: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "object": return { ...s, object: a.object, run: null };
    case "define": return { ...s, defines: { ...s.defines, [a.cls]: !s.defines[a.cls] }, run: null };
    case "rule": return { ...s, rule: a.rule, run: null };
    case "tables": return { ...s, tables: a.tables, run: null };
    case "reset": return init();
    case "call": {
      const run = call(s.defines, s.object, s.rule, s.tables), n = run.frames.length, goals = { ...s.goals };
      if (run.full) goals.loop = true;
      if (s.rule === "object" && !run.full && n === 2) goals.lucky = true;
      if (s.rule === "owner" && n === 3) goals.fixed = true;
      const deep = run.frames[0].looked.length === 3;
      if (s.threeDeep && s.object === "Payment" && s.tables === "copied" && n === 1) goals.flat = true;
      return { ...s, run, goals, threeDeep: s.threeDeep || deep, bad: s.bad || run.full, good: run.full ? s.good : Math.max(s.good, n) };
    }
  }
}
