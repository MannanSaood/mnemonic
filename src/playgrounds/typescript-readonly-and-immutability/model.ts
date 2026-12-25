// Purpose: after this, the reader can answer: "Who can still change an object that I marked
// readonly, and what do I have to do when nobody may?"
//
// One insight: readonly limits one reference on one level, and only while compiling. Another
// holder of the same object is not bound by it. Freezing limits the object for all holders. A copy
// gives one caller an object of its own.
//
// The tests build every combination as real source, let the TypeScript compiler judge the line
// and run the rest.

export type Typing = "none" | "fields" | "deep";
export type Handing = "shared" | "copy" | "outer" | "frozen";
export type LineId = "assign" | "push" | "helper" | "loader";
export type Outcome = "compile" | "throws" | "own" | "all";
export interface Setup { typing: Typing; handing: Handing }

export const TYPINGS: { id: Typing; label: string }[] = [
  { id: "none", label: "no readonly" }, { id: "fields", label: "on the fields" }, { id: "deep", label: "on the list too" },
];
export const HANDINGS: { id: Handing; label: string }[] = [
  { id: "shared", label: "the stored object" }, { id: "copy", label: "a copy per caller" }, { id: "outer", label: "frozen, outer level" }, { id: "frozen", label: "frozen, all levels" },
];
export const LINES: { id: LineId; title: string; code: string }[] = [
  { id: "assign", title: "A caller sets the seats", code: "plan.seats = 500" },
  { id: "push", title: "A caller adds a feature", code: 'plan.features.push("sso")' },
  { id: "helper", title: "A caller uses a helper that knows no readonly", code: "grow(plan)" },
  { id: "loader", title: "The loader changes the object it created", code: 'raw.features.push("sso")' },
];
const TOUCHES: Record<LineId, "seats" | "features"> = { assign: "seats", push: "features", helper: "seats", loader: "features" };

export function outcome(id: LineId, s: Setup): { result: Outcome; why: string } {
  if (id === "assign" && s.typing !== "none") return { result: "compile", why: "Cannot assign to 'seats' because it is a read-only property." };
  if (id === "push" && s.typing === "deep") return { result: "compile", why: "Property 'push' does not exist on type 'readonly string[]'." };
  const locked = s.handing === "frozen" || (s.handing === "outer" && TOUCHES[id] === "seats");
  if (locked) return { result: "throws", why: TOUCHES[id] === "seats"
    ? "The object itself refuses the write. It does not matter through which type it comes."
    : id === "loader" ? "The loader holds the same frozen object, so it is refused as well." : "The list is frozen too, so it takes nothing new." };
  if (id === "loader") return { result: "all", why: s.handing === "copy"
    ? "The copies went to the callers. The loader still holds the stored object, and the next copy is made from it."
    : s.handing === "outer" ? "Only the outer level is frozen. The list inside is open." : "The loader has a type without readonly. Your type is not asked." };
  if (s.handing === "copy") return { result: "own", why: "The caller changed its own copy. Nobody else has it." };
  if (id === "helper") return { result: "all", why: s.typing === "none" ? "The helper gets the shared object and writes to it."
    : "grow takes { seats: number }. TypeScript ignores readonly on properties when it compares object types, so the call compiles." };
  if (id === "push") return { result: "all", why: s.handing === "outer" ? "Only the outer level is frozen. The list inside is open."
    : s.typing === "fields" ? "readonly protects the property. The list behind it is an ordinary string[]." : "Nothing in the type or the object is against it." };
  return { result: "all", why: "Nothing in the type or the object is against it." };
}

export const typeText = (t: Typing): string => {
  const r = t === "none" ? "" : "readonly ";
  return `interface Plan {\n  ${r}seats: number;\n  ${r}features: ${t === "deep" ? "readonly " : ""}string[];\n}`;
};
export const handText = (h: Handing): string => ({
  shared: "const plan: Plan = raw;",
  copy: "const plan: Plan = structuredClone(raw);",
  outer: "Object.freeze(raw);\nconst plan: Plan = raw;",
  frozen: "Object.freeze(raw.features);\nObject.freeze(raw);\nconst plan: Plan = raw;",
})[h];

/** Real source for one line. `raw` is what the cache stores and what every other customer sees. */
export function program(id: LineId, s: Setup): string {
  return [
    ...typeText(s.typing).split("\n"),
    "declare function structuredClone<T>(value: T): T;",
    "function grow(p: { seats: number }): void { p.seats = 500; }",
    'const raw: { seats: number; features: string[] } = { seats: 10, features: ["export", "api"] };',
    ...handText(s.handing).split("\n"),
    `${LINES.find((l) => l.id === id)!.code};`,
  ].join("\n");
}

/** The plan that every other customer sees after the lines that were run. */
export function everyone(s: State): { seats: number; features: string[] } {
  const hit = s.tried.filter((id) => outcome(id, s).result === "all");
  return { seats: hit.some((id) => TOUCHES[id] === "seats") ? 500 : 10, features: ["export", "api", ...hit.filter((id) => TOUCHES[id] === "features").map(() => "sso")] };
}

/* ---------------- playground state ---------------- */

export type Predict = "compile" | "own" | "all";
export const PREDICT_ANSWER: Predict = "all";
export type ChallengeId = "leak" | "typed" | "closed" | "early";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "leak", text: "Change the plan of every customer although its fields are readonly." },
  { id: "typed", text: "Use the strictest type and find the lines that still get through." },
  { id: "closed", text: "Run all four and let none of them reach the other customers." },
  { id: "early", text: "Do that, and let the compiler report two of the four." },
];

export interface State extends Setup { tried: LineId[]; predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "set"; part: Partial<Setup> }
  | { type: "run"; id: LineId }
  | { type: "runAll" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ typing: "fields", handing: "shared", tried: [], predict: null, revealed: false, done: [] });
export const count = (s: State, r: Outcome): number => s.tried.filter((id) => outcome(id, s).result === r).length;

function reached(s: State): ChallengeId[] {
  const all = s.tried.length === LINES.length;
  const out: ChallengeId[] = [];
  if (s.typing === "fields" && count(s, "all") > 0) out.push("leak");
  if (s.typing === "deep" && count(s, "all") > 1) out.push("typed");
  if (all && count(s, "all") === 0) out.push("closed");
  if (all && count(s, "all") === 0 && count(s, "compile") === 2) out.push("early");
  return out;
}

export function step(s: State, a: Action): State {
  let n = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "set": n = { ...s, ...a.part }; break;
    case "run": n = s.tried.includes(a.id) ? s : { ...s, tried: [...s.tried, a.id] }; break;
    case "runAll": n = { ...s, tried: LINES.map((l) => l.id) }; break;
  }
  const revealed = n.revealed || (n.typing === "fields" && n.handing === "shared" && n.tried.includes("push"));
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
